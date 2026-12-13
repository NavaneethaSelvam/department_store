import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { extractFirstRow, fromPaise, toPaise } from '../common/money.util';

type CustomerQuery = { search?: string; customerType?: 'B2B' | 'B2C'; status?: 'ACTIVE' | 'INACTIVE'; page?: number; limit?: number };

@Injectable()
export class CustomersService {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async list(query: CustomerQuery) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 25)));
    const values: unknown[] = [];
    const where: string[] = [];
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      where.push(`(LOWER(name) LIKE $${values.length} OR mobile_normalized LIKE $${values.length} OR LOWER(COALESCE(email, '')) LIKE $${values.length} OR LOWER(COALESCE(gstin, '')) LIKE $${values.length})`);
    }
    if (query.customerType) { values.push(query.customerType); where.push(`customer_type = $${values.length}`); }
    if (query.status) { values.push(query.status); where.push(`status = $${values.length}`); }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const count = await this.dataSource.query(`SELECT COUNT(*)::int AS count FROM customers ${clause}`, values);
    values.push(limit, (page - 1) * limit);
    const rows = await this.dataSource.query(`SELECT id, name, mobile, customer_type, email, address, gstin, credit_enabled, credit_limit, outstanding_balance, status, created_at FROM customers ${clause} ORDER BY name ASC LIMIT $${values.length - 1} OFFSET $${values.length}`, values);
    return { items: rows.map(this.toCustomer), page, limit, total: Number(count[0]?.count ?? 0) };
  }

  async findOne(id: string) {
    const rows = await this.dataSource.query('SELECT id, name, mobile, customer_type, email, address, gstin, credit_enabled, credit_limit, outstanding_balance, status, created_at FROM customers WHERE id = $1', [id]);
    if (!rows[0]) throw new NotFoundException('Customer not found');
    return this.toCustomer(rows[0]);
  }

  async create(dto: CreateCustomerDto, actor?: JwtPayload, correlationId?: string) {
    this.validateCreditLimit(dto.creditLimit);
    const mobile = this.normalizeMobile(dto.mobile);
    await this.ensureMobileAvailable(mobile);
    const id = `CUS-${randomUUID()}`;
    try {
      const rows = await this.dataSource.query(`INSERT INTO customers (id, name, mobile, mobile_normalized, customer_type, email, address, gstin, credit_enabled, credit_limit) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, name, mobile, customer_type, email, address, gstin, credit_enabled, credit_limit, outstanding_balance, status, created_at`, [id, dto.name.trim(), dto.mobile, mobile, dto.customerType ?? 'B2C', dto.email?.trim() || null, dto.address?.trim() || null, dto.gstin?.trim() || null, dto.creditEnabled ?? false, dto.creditEnabled ? dto.creditLimit ?? 0 : 0]);
      const created = this.toCustomer(rows[0]);
      await this.audit?.log({
        user: actor,
        module: 'CUSTOMERS',
        action: 'CUSTOMER_CREATED',
        entityType: 'Customer',
        entityId: created.id,
        details: `Created ${created.customerType} customer ${created.name} (${created.mobile})`,
        afterData: created,
        correlationId,
      });
      return created;
    } catch (error) { this.handleConflict(error); throw error; }
  }

  async update(id: string, dto: UpdateCustomerDto, actor?: JwtPayload, correlationId?: string) {
    const current = await this.findOne(id);
    this.validateCreditLimit(dto.creditLimit);
    const mobile = dto.mobile ? this.normalizeMobile(dto.mobile) : current.mobile.replace(/\D/g, '');
    if (mobile !== current.mobile.replace(/\D/g, '')) await this.ensureMobileAvailable(mobile, id);
    const assignments = ['updated_at = now()'];
    const values: unknown[] = [id];
    const add = (column: string, value: unknown) => { values.push(value); assignments.push(`${column} = $${values.length}`); };
    if (dto.name !== undefined) add('name', dto.name.trim());
    if (dto.mobile !== undefined) { add('mobile', dto.mobile); add('mobile_normalized', mobile); }
    if (dto.customerType !== undefined) add('customer_type', dto.customerType);
    if (dto.email !== undefined) add('email', dto.email === null ? null : dto.email.trim());
    if (dto.address !== undefined) add('address', dto.address === null ? null : dto.address.trim());
    if (dto.gstin !== undefined) add('gstin', dto.gstin === null ? null : dto.gstin.trim());
    if (dto.creditEnabled !== undefined) {
      add('credit_enabled', dto.creditEnabled);
      if (!dto.creditEnabled) add('credit_limit', 0);
      else if (dto.creditLimit !== undefined) add('credit_limit', dto.creditLimit);
    }
    const rows = await this.dataSource.query(`UPDATE customers SET ${assignments.join(', ')} WHERE id = $1 RETURNING id, name, mobile, customer_type, email, address, gstin, credit_enabled, credit_limit, outstanding_balance, status, created_at`, values);
    const updatedRow = extractFirstRow(rows);
    if (!updatedRow) throw new NotFoundException('Customer not found');
    const updated = this.toCustomer(updatedRow);
    await this.audit?.log({
      user: actor,
      module: 'CUSTOMERS',
      action: 'CUSTOMER_UPDATED',
      entityType: 'Customer',
      entityId: updated.id,
      details: `Updated customer ${updated.name}`,
      beforeData: current,
      afterData: updated,
      correlationId,
    });
    return updated;
  }

  async setStatus(id: string, status: 'ACTIVE' | 'INACTIVE', actor?: JwtPayload, correlationId?: string) {
    if (status !== 'ACTIVE' && status !== 'INACTIVE') throw new BadRequestException('Status must be ACTIVE or INACTIVE');
    const current = await this.findOne(id);
    const rows = await this.dataSource.query(`UPDATE customers SET status = $2, updated_at = now() WHERE id = $1 RETURNING id, name, mobile, customer_type, email, address, gstin, credit_enabled, credit_limit, outstanding_balance, status, created_at`, [id, status]);
    const updatedRow = extractFirstRow(rows);
    if (!updatedRow) throw new NotFoundException('Customer not found');
    const updated = this.toCustomer(updatedRow);
    await this.audit?.log({
      user: actor,
      module: 'CUSTOMERS',
      action: status === 'ACTIVE' ? 'CUSTOMER_ACTIVATED' : 'CUSTOMER_DEACTIVATED',
      entityType: 'Customer',
      entityId: updated.id,
      details: `Customer ${updated.name} status changed from ${current.status} to ${status}`,
      beforeData: { status: current.status },
      afterData: { status },
      correlationId,
    });
    return updated;
  }

  async history(id: string) {
    const customer = await this.findOne(id);
    const [salesRows, paymentRows, returnRows] = await Promise.all([
      this.dataSource.query(
        `SELECT id, invoice_number, grand_total, paid_amount, credit_amount, payment_method, payment_status, status, created_at
         FROM sales WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [id],
      ),
      this.dataSource.query(
        `SELECT id, receipt_number, payment_type, sale_id, method, amount, reference_number, status, paid_at
         FROM payments WHERE customer_id = $1 ORDER BY paid_at DESC LIMIT 100`,
        [id],
      ),
      this.dataSource.query(
        `SELECT id, return_number, sale_id, invoice_number, total_refund_amount, status, return_date, created_at
         FROM returns WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [id],
      ),
    ]);

    return {
      customer,
      items: salesRows.map((row: Record<string, any>) => ({
        id: String(row.id),
        invoiceNumber: row.invoice_number,
        grandTotal: Number(row.grand_total),
        paidAmount: Number(row.paid_amount),
        creditAmount: Number(row.credit_amount),
        paymentMethod: row.payment_method,
        paymentStatus: row.payment_status,
        status: row.status,
        createdAt: new Date(row.created_at).toISOString(),
      })),
      payments: paymentRows.map((row: Record<string, any>) => ({
        id: String(row.id),
        receiptNumber: row.receipt_number,
        paymentType: row.payment_type,
        saleId: row.sale_id ?? undefined,
        method: row.method,
        amount: Number(row.amount),
        referenceNumber: row.reference_number ?? undefined,
        status: row.status,
        receivedAt: new Date(row.paid_at).toISOString(),
      })),
      returns: returnRows.map((row: Record<string, any>) => ({
        id: String(row.id),
        returnNumber: row.return_number,
        saleId: row.sale_id,
        invoiceNumber: row.invoice_number,
        totalRefundAmount: Number(row.total_refund_amount),
        status: row.status,
        returnDate: row.return_date,
        createdAt: new Date(row.created_at).toISOString(),
      })),
    };
  }

  async recalculateOutstandingBalance(customerId: string, manager: EntityManager): Promise<number> {
    const salesAgg = await manager.query(
      `SELECT COALESCE(SUM(grand_total), 0)::text AS total_billed
       FROM sales WHERE customer_id = $1 AND status <> 'CANCELLED'`,
      [customerId],
    );
    const payAgg = await manager.query(
      `SELECT COALESCE(SUM(amount), 0)::text AS total_paid
       FROM payments
       WHERE customer_id = $1 AND status <> 'REVERSED' AND payment_type IN ('SALE_PAYMENT', 'CUSTOMER_CREDIT')`,
      [customerId],
    );
    const creditRefundAgg = await manager.query(
      `SELECT COALESCE(SUM(rr.amount), 0)::text AS total_credit_refund
       FROM return_refunds rr
       INNER JOIN returns r ON r.id = rr.return_id
       WHERE r.customer_id = $1 AND rr.refund_method = 'CREDIT_ADJUSTMENT'`,
      [customerId],
    );

    const billedPaise = toPaise(String(salesAgg[0]?.total_billed ?? '0'));
    const paidPaise = toPaise(String(payAgg[0]?.total_paid ?? '0'));
    const creditRefundPaise = toPaise(String(creditRefundAgg[0]?.total_credit_refund ?? '0'));
    const outstandingPaise = Math.max(0, billedPaise - paidPaise - creditRefundPaise);
    const outstanding = fromPaise(outstandingPaise);

    await manager.query(
      `UPDATE customers SET outstanding_balance = $2, updated_at = now() WHERE id = $1`,
      [customerId, outstanding.toFixed(2)],
    );
    return outstanding;
  }

  private async ensureMobileAvailable(mobile: string, excludeId?: string) {
    const rows = await this.dataSource.query('SELECT id FROM customers WHERE mobile_normalized = $1 AND ($2::varchar IS NULL OR id <> $2) LIMIT 1', [mobile, excludeId ?? null]);
    if (rows[0]) throw new ConflictException('A customer with this mobile number already exists');
  }
  private normalizeMobile(value: string) { const normalized = value.replace(/\D/g, ''); if (!/^\d{10}$/.test(normalized)) throw new ConflictException('Mobile number must contain exactly 10 digits'); return normalized; }
  private validateCreditLimit(value: number | undefined) { if (value !== undefined && (!Number.isFinite(value) || value < 0)) throw new BadRequestException('Credit limit must be a non-negative number'); }
  private handleConflict(error: any): void { if (error?.code === '23505') throw new ConflictException('A customer with this mobile number already exists'); }
  private toCustomer(row: any) { return { id: String(row.id), name: row.name, mobile: row.mobile, customerType: row.customer_type, email: row.email ?? undefined, address: row.address ?? undefined, gstin: row.gstin ?? undefined, creditEnabled: Boolean(row.credit_enabled), creditLimit: Number(row.credit_limit), outstandingBalance: Number(row.outstanding_balance), status: row.status, createdAt: new Date(row.created_at).toISOString() }; }
}

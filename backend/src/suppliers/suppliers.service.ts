import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { extractFirstRow, formatMoney, fromPaise, toPaise } from '../common/money.util';
import { SupplierDto, UpdateSupplierDto } from './supplier.dto';

type Row = Record<string, any>;

@Injectable()
export class SuppliersService {
  constructor(
    private readonly db: DataSource,
    private readonly audit: AuditService,
  ) {}

  async list(q: Row = {}) {
    const values: unknown[] = [];
    const where: string[] = [];
    if (q.search?.trim()) {
      values.push(`%${String(q.search).trim().toLowerCase()}%`);
      where.push(
        `(LOWER(name) LIKE $${values.length} OR LOWER(mobile) LIKE $${values.length} OR LOWER(COALESCE(gstin, '')) LIKE $${values.length})`,
      );
    }
    if (q.status && q.status !== 'ALL') {
      values.push(q.status);
      where.push(`status = $${values.length}`);
    }
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.db.query(`SELECT * FROM suppliers ${clause} ORDER BY name ASC`, values);
    return rows.map((r: Row) => this.toSupplier(r));
  }

  async find(id: string) {
    const r = await this.db.query('SELECT * FROM suppliers WHERE id = $1 LIMIT 1', [id]);
    if (!r[0]) throw new NotFoundException('Supplier not found');
    return this.toSupplier(r[0]);
  }

  async create(b: SupplierDto, actor?: JwtPayload, correlationId?: string) {
    const mobile = this.normalizeMobile(b.mobile);
    const opening = Number(b.openingBalance ?? 0);
    try {
      const id = `SUP-${randomUUID()}`;
      const rows = await this.db.query(
        `INSERT INTO suppliers (
           id, name, contact_person, mobile, email, address, gstin,
           opening_balance, outstanding_balance, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8,$9) RETURNING *`,
        [
          id,
          b.name.trim(),
          b.contactPerson?.trim() ?? '',
          mobile,
          b.email?.trim() || null,
          b.address?.trim() || null,
          b.gstin?.trim() || null,
          opening,
          b.status ?? 'ACTIVE',
        ],
      );
      const created = this.toSupplier(rows[0]);
      await this.audit.log({
        user: actor,
        module: 'SUPPLIERS',
        action: 'SUPPLIER_CREATED',
        entityType: 'Supplier',
        entityId: created.id,
        details: `Registered supplier "${created.name}" (${created.mobile})`,
        afterData: created,
        correlationId,
      });
      return created;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Supplier mobile number already exists');
      throw e;
    }
  }

  async update(id: string, b: UpdateSupplierDto, actor?: JwtPayload, correlationId?: string) {
    const current = await this.find(id);
    const fields: string[] = [];
    const vals: unknown[] = [];

    const add = (col: string, val: unknown) => {
      vals.push(val);
      fields.push(`${col} = $${vals.length}`);
    };

    if (b.name !== undefined) add('name', b.name.trim());
    if (b.contactPerson !== undefined) add('contact_person', b.contactPerson.trim());
    if (b.mobile !== undefined) add('mobile', this.normalizeMobile(b.mobile));
    if (b.email !== undefined) add('email', b.email ? b.email.trim() : null);
    if (b.address !== undefined) add('address', b.address ? b.address.trim() : null);
    if (b.gstin !== undefined) add('gstin', b.gstin ? b.gstin.trim() : null);
    if (b.status !== undefined) add('status', b.status);

    if (!fields.length) return current;
    vals.push(id);

    try {
      const result = await this.db.query(
        `UPDATE suppliers SET ${fields.join(', ')}, updated_at = now() WHERE id = $${vals.length} RETURNING *`,
        vals,
      );
      const row = extractFirstRow(result);
      if (!row) throw new NotFoundException('Supplier not found');
      const updated = this.toSupplier(row);
      await this.audit.log({
        user: actor,
        module: 'SUPPLIERS',
        action: 'SUPPLIER_UPDATED',
        entityType: 'Supplier',
        entityId: id,
        details: `Updated supplier "${updated.name}"`,
        beforeData: current,
        afterData: updated,
        correlationId,
      });
      return updated;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Supplier mobile number already exists');
      throw e;
    }
  }

  async history(id: string) {
    const supplier = await this.find(id);
    const [purchases, payments] = await Promise.all([
      this.db.query(
        `SELECT * FROM purchases WHERE supplier_id = $1 ORDER BY purchase_date DESC, created_at DESC`,
        [id],
      ),
      this.db.query(
        `SELECT sp.*, p.purchase_number, u.name AS recorded_by_name
         FROM supplier_payments sp
         LEFT JOIN purchases p ON p.id = sp.purchase_id
         LEFT JOIN users u ON u.id = sp.recorded_by
         WHERE sp.supplier_id = $1
         ORDER BY sp.paid_at DESC`,
        [id],
      ),
    ]);

    return {
      supplier,
      purchases: purchases.map((p: Row) => ({
        id: String(p.id),
        purchaseNumber: p.purchase_number,
        supplierInvoiceNumber: p.supplier_invoice_number,
        purchaseDate:
          typeof p.purchase_date === 'string'
            ? p.purchase_date.slice(0, 10)
            : new Date(p.purchase_date).toISOString().slice(0, 10),
        subtotal: Number(p.subtotal),
        discountTotal: Number(p.discount_total),
        gstTotal: Number(p.gst_total),
        grandTotal: Number(p.grand_total),
        paidAmount: Number(p.paid_amount),
        paymentStatus: p.payment_status,
        status: p.status,
        createdAt: new Date(p.created_at).toISOString(),
      })),
      payments: payments.map((pay: Row) => ({
        id: String(pay.id),
        supplierId: String(pay.supplier_id),
        supplierName: supplier.name,
        purchaseId: pay.purchase_id ?? undefined,
        purchaseNumber: pay.purchase_number ?? undefined,
        amount: Number(pay.amount),
        paymentMethod: pay.method,
        referenceNumber: pay.reference_number ?? undefined,
        recordedBy: String(pay.recorded_by_name ?? pay.recorded_by),
        paidAt: new Date(pay.paid_at).toISOString(),
      })),
    };
  }

  async recalculateOutstandingBalance(supplierId: string, manager: EntityManager): Promise<number> {
    const supRows = await manager.query(
      'SELECT opening_balance FROM suppliers WHERE id = $1 FOR UPDATE',
      [supplierId],
    );
    if (!supRows[0]) throw new NotFoundException('Supplier not found');

    const purchaseAgg = await manager.query(
      `SELECT COALESCE(SUM(grand_total), 0)::text AS total_billed
       FROM purchases WHERE supplier_id = $1 AND status = 'RECEIVED'`,
      [supplierId],
    );
    const payAgg = await manager.query(
      `SELECT COALESCE(SUM(amount), 0)::text AS total_paid
       FROM supplier_payments WHERE supplier_id = $1`,
      [supplierId],
    );

    const openingPaise = toPaise(String(supRows[0].opening_balance ?? '0'));
    const billedPaise = toPaise(String(purchaseAgg[0]?.total_billed ?? '0'));
    const paidPaise = toPaise(String(payAgg[0]?.total_paid ?? '0'));
    const outstandingPaise = Math.max(0, openingPaise + billedPaise - paidPaise);
    const outstanding = fromPaise(outstandingPaise);

    await manager.query(
      'UPDATE suppliers SET outstanding_balance = $2, updated_at = now() WHERE id = $1',
      [supplierId, formatMoney(outstandingPaise)],
    );
    return outstanding;
  }

  private normalizeMobile(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (!/^\d{10}$/.test(digits)) {
      throw new BadRequestException('Supplier mobile number must contain 10 digits');
    }
    return digits;
  }

  private toSupplier(r: Row) {
    return {
      id: String(r.id),
      name: String(r.name),
      contactPerson: String(r.contact_person ?? ''),
      mobile: String(r.mobile),
      email: r.email ?? undefined,
      address: String(r.address ?? ''),
      gstin: r.gstin ?? undefined,
      openingBalance: Number(r.opening_balance ?? 0),
      outstandingBalance: Number(r.outstanding_balance ?? 0),
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }
}

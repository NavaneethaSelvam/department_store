import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { IdempotencyService } from '../common/idempotency.service';
import { formatMoney, fromPaise, toPaise } from '../common/money.util';
import { normalizePaymentMethodInput } from '../common/permissions.guard';
import { CustomersService } from '../customers/customers.service';
import { CreatePaymentDto, PaymentQueryDto } from './dto/create-payment.dto';

export type SinglePaymentMethod = 'CASH' | 'UPI' | 'GOOGLE_PAY' | 'PHONEPE' | 'CARD';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly idempotency: IdempotencyService,
    private readonly customers: CustomersService,
    private readonly audit: AuditService,
  ) {}

  private toSingleMethod(raw: string): SinglePaymentMethod {
    const normalized = normalizePaymentMethodInput(raw);
    if (normalized === 'SPLIT' || normalized === 'CREDIT') {
      throw new BadRequestException(`Payment record method must be a concrete tender, not ${normalized}`);
    }
    return normalized;
  }

  private buildVerificationMeta(method: SinglePaymentMethod) {
    if (method === 'UPI' || method === 'GOOGLE_PAY' || method === 'PHONEPE') {
      return {
        gatewayVerified: false,
        verificationNote:
          'Manual digital payment recorded; external UPI payment gateway verification is not integrated.',
      };
    }
    if (method === 'CARD') {
      return {
        gatewayVerified: false,
        verificationNote: 'Manual card terminal slip recorded without gateway settlement API.',
      };
    }
    return {
      gatewayVerified: true,
      verificationNote: 'Cash counter tender recorded.',
    };
  }

  async createPaymentEntry(
    manager: EntityManager,
    params: {
      paymentType: 'SALE_PAYMENT' | 'CUSTOMER_CREDIT' | 'REFUND';
      saleId?: string | null;
      customerId?: string | null;
      method: SinglePaymentMethod;
      amountPaise: number;
      referenceNumber?: string | null;
      notes?: string | null;
      actor: JwtPayload;
      actorName: string;
      idempotencyKey?: string | null;
      allocations?: Array<{ saleId: string; amountPaise: number }>;
    },
  ) {
    if (params.amountPaise <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }

    const id = `PAY-${randomUUID()}`;
    const receiptNumber = `RCPT-${Date.now().toString(36).toUpperCase()}-${id.slice(4, 9).toUpperCase()}`;
    const meta = this.buildVerificationMeta(params.method);

    const rows = await manager.query(
      `INSERT INTO payments (
         id, receipt_number, payment_type, sale_id, customer_id, method, amount,
         reference_number, status, gateway_verified, verification_note, notes,
         recorded_by, recorded_by_name, idempotency_key, paid_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'RECORDED',$9,$10,$11,$12,$13,$14,now())
       RETURNING *`,
      [
        id,
        receiptNumber,
        params.paymentType,
        params.saleId ?? null,
        params.customerId ?? null,
        params.method,
        formatMoney(params.amountPaise),
        params.referenceNumber?.trim() || null,
        meta.gatewayVerified,
        meta.verificationNote,
        params.notes?.trim() || null,
        params.actor.sub,
        params.actorName,
        params.idempotencyKey ?? null,
      ],
    );

    if (params.allocations && params.allocations.length > 0) {
      for (const alloc of params.allocations) {
        if (alloc.amountPaise <= 0) continue;
        await manager.query(
          `INSERT INTO payment_allocations (id, payment_id, sale_id, allocated_amount)
           VALUES ($1, $2, $3, $4)`,
          [`PAL-${randomUUID()}`, id, alloc.saleId, formatMoney(alloc.amountPaise)],
        );
      }
    }

    return this.toPayment(rows[0]);
  }

  async recordPayment(dto: CreatePaymentDto, actor: JwtPayload, correlationId?: string) {
    const method = this.toSingleMethod(dto.method);
    const amountPaise = toPaise(dto.amount);
    if (amountPaise <= 0) {
      throw new BadRequestException('Payment amount must be positive');
    }

    const paymentType = dto.paymentType ?? (dto.saleId ? 'SALE_PAYMENT' : 'CUSTOMER_CREDIT');
    if (paymentType === 'SALE_PAYMENT' && !dto.saleId) {
      throw new BadRequestException('saleId is required for SALE_PAYMENT');
    }
    if (paymentType === 'CUSTOMER_CREDIT' && !dto.customerId) {
      throw new BadRequestException('customerId is required for CUSTOMER_CREDIT');
    }

    const payloadHash = this.idempotency.hashPayload({
      paymentType,
      saleId: dto.saleId ?? null,
      customerId: dto.customerId ?? null,
      method,
      amount: formatMoney(amountPaise),
      referenceNumber: dto.referenceNumber ?? null,
    });

    return this.dataSource.transaction(async (manager) => {
      const existing = await this.idempotency.findExisting(
        manager,
        'PAYMENT_CREATE',
        dto.idempotencyKey,
        payloadHash,
      );
      if (existing) return existing;

      const userRows = await manager.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
      const actorName = String(userRows[0]?.name ?? actor.email);

      let result: Record<string, unknown>;

      if (paymentType === 'SALE_PAYMENT') {
        const saleRows = await manager.query(
          `SELECT id, invoice_number, customer_id, grand_total, paid_amount, credit_amount, status
           FROM sales WHERE id = $1 FOR UPDATE`,
          [dto.saleId],
        );
        const sale = saleRows[0];
        if (!sale) throw new NotFoundException('Sale invoice not found');
        if (sale.status === 'CANCELLED') {
          throw new BadRequestException('Cannot record payment for a cancelled invoice');
        }

        const grandTotalPaise = toPaise(sale.grand_total);
        const paidPaise = toPaise(sale.paid_amount);
        const outstandingPaise = Math.max(0, grandTotalPaise - paidPaise);
        if (outstandingPaise <= 0) {
          throw new BadRequestException('Invoice is already fully paid');
        }
        if (amountPaise > outstandingPaise) {
          throw new BadRequestException(
            `Payment amount (${formatMoney(amountPaise)}) exceeds outstanding invoice balance (${formatMoney(outstandingPaise)})`,
          );
        }

        const newPaidPaise = paidPaise + amountPaise;
        const newCreditPaise = Math.max(0, grandTotalPaise - newPaidPaise);
        const newPaymentStatus = newCreditPaise === 0 ? 'PAID' : 'PARTIAL';

        const payment = await this.createPaymentEntry(manager, {
          paymentType: 'SALE_PAYMENT',
          saleId: sale.id,
          customerId: sale.customer_id ?? null,
          method,
          amountPaise,
          referenceNumber: dto.referenceNumber,
          notes: dto.notes,
          actor,
          actorName,
          allocations: [{ saleId: sale.id, amountPaise }],
        });

        await manager.query(
          `UPDATE sales SET paid_amount = $2, credit_amount = $3, payment_status = $4, updated_at = now() WHERE id = $1`,
          [sale.id, formatMoney(newPaidPaise), formatMoney(newCreditPaise), newPaymentStatus],
        );

        let updatedBalance: number | undefined;
        if (sale.customer_id) {
          updatedBalance = await this.customers.recalculateOutstandingBalance(sale.customer_id, manager);
        }

        await this.audit.log(
          {
            user: actor,
            userName: actorName,
            module: 'PAYMENTS',
            action: 'SALE_PAYMENT_RECORDED',
            entityType: 'Payment',
            entityId: payment.id,
            details: `Recorded ${method} payment of ₹${formatMoney(amountPaise)} for invoice ${sale.invoice_number}`,
            afterData: { payment, updatedBalance },
            correlationId,
          },
          manager,
        );

        result = { payment, updatedBalance };
      } else {
        const custRows = await manager.query(
          `SELECT id, name, outstanding_balance FROM customers WHERE id = $1 FOR UPDATE`,
          [dto.customerId],
        );
        const customer = custRows[0];
        if (!customer) throw new NotFoundException('Customer not found');

        const outstandingPaise = toPaise(customer.outstanding_balance);
        if (outstandingPaise <= 0) {
          throw new BadRequestException('Customer has no outstanding balance');
        }
        if (amountPaise > outstandingPaise) {
          throw new BadRequestException(
            `Payment amount (${formatMoney(amountPaise)}) exceeds customer outstanding balance (${formatMoney(outstandingPaise)})`,
          );
        }

        // Allocate across open credit sales FIFO
        const openSales = await manager.query(
          `SELECT id, grand_total, paid_amount, credit_amount
           FROM sales
           WHERE customer_id = $1 AND status <> 'CANCELLED' AND credit_amount > 0
           ORDER BY created_at ASC FOR UPDATE`,
          [customer.id],
        );

        let remainingPaise = amountPaise;
        const allocations: Array<{ saleId: string; amountPaise: number }> = [];

        for (const s of openSales) {
          if (remainingPaise <= 0) break;
          const saleCreditPaise = toPaise(s.credit_amount);
          const allocPaise = Math.min(remainingPaise, saleCreditPaise);
          if (allocPaise > 0) {
            allocations.push({ saleId: s.id, amountPaise: allocPaise });
            const nextPaidPaise = toPaise(s.paid_amount) + allocPaise;
            const nextCreditPaise = Math.max(0, toPaise(s.grand_total) - nextPaidPaise);
            await manager.query(
              `UPDATE sales SET paid_amount = $2, credit_amount = $3, payment_status = $4, updated_at = now() WHERE id = $1`,
              [s.id, formatMoney(nextPaidPaise), formatMoney(nextCreditPaise), nextCreditPaise === 0 ? 'PAID' : 'PARTIAL'],
            );
            remainingPaise -= allocPaise;
          }
        }

        const payment = await this.createPaymentEntry(manager, {
          paymentType: 'CUSTOMER_CREDIT',
          saleId: allocations.length === 1 ? allocations[0].saleId : null,
          customerId: customer.id,
          method,
          amountPaise,
          referenceNumber: dto.referenceNumber,
          notes: dto.notes,
          actor,
          actorName,
          allocations,
        });

        const updatedBalance = await this.customers.recalculateOutstandingBalance(customer.id, manager);

        await this.audit.log(
          {
            user: actor,
            userName: actorName,
            module: 'PAYMENTS',
            action: 'CUSTOMER_CREDIT_COLLECTED',
            entityType: 'Payment',
            entityId: payment.id,
            details: `Collected ₹${formatMoney(amountPaise)} via ${method} from ${customer.name}`,
            afterData: { payment, updatedBalance },
            correlationId,
          },
          manager,
        );

        result = { payment, updatedBalance };
      }

      await this.idempotency.record(manager, 'PAYMENT_CREATE', dto.idempotencyKey, payloadHash, result);
      return result;
    });
  }

  async list(query: PaymentQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 25)));
    const values: unknown[] = [];
    const where: string[] = [];

    if (query.paymentType) {
      values.push(query.paymentType);
      where.push(`p.payment_type = $${values.length}`);
    }
    if (query.method && query.method !== 'ALL') {
      values.push(this.toSingleMethod(query.method));
      where.push(`p.method = $${values.length}`);
    }
    if (query.customerId) {
      values.push(query.customerId);
      where.push(`p.customer_id = $${values.length}`);
    }
    if (query.saleId) {
      values.push(query.saleId);
      where.push(`p.sale_id = $${values.length}`);
    }
    if (query.fromDate) {
      values.push(query.fromDate);
      where.push(`p.paid_at::date >= $${values.length}::date`);
    }
    if (query.toDate) {
      values.push(query.toDate);
      where.push(`p.paid_at::date <= $${values.length}::date`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(p.receipt_number) LIKE $${values.length} OR LOWER(COALESCE(p.reference_number, '')) LIKE $${values.length} OR LOWER(COALESCE(c.name, '')) LIKE $${values.length} OR LOWER(COALESCE(s.invoice_number, '')) LIKE $${values.length})`,
      );
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count
       FROM payments p
       LEFT JOIN customers c ON c.id = p.customer_id
       LEFT JOIN sales s ON s.id = p.sale_id
       ${clause}`,
      values,
    );

    values.push(limit, (page - 1) * limit);
    const rows = await this.dataSource.query(
      `SELECT p.*, c.name AS customer_name, s.invoice_number
       FROM payments p
       LEFT JOIN customers c ON c.id = p.customer_id
       LEFT JOIN sales s ON s.id = p.sale_id
       ${clause}
       ORDER BY p.paid_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );

    return {
      items: rows.map((row: Record<string, any>) => this.toPayment(row)),
      page,
      limit,
      total: Number(countRows[0]?.count ?? 0),
    };
  }

  async findOne(id: string) {
    const rows = await this.dataSource.query(
      `SELECT p.*, c.name AS customer_name, s.invoice_number
       FROM payments p
       LEFT JOIN customers c ON c.id = p.customer_id
       LEFT JOIN sales s ON s.id = p.sale_id
       WHERE p.id = $1 LIMIT 1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Payment record not found');

    const allocations = await this.dataSource.query(
      `SELECT pa.id, pa.sale_id, s.invoice_number, pa.allocated_amount, pa.created_at
       FROM payment_allocations pa
       INNER JOIN sales s ON s.id = pa.sale_id
       WHERE pa.payment_id = $1
       ORDER BY pa.created_at ASC`,
      [id],
    );

    return {
      ...this.toPayment(rows[0]),
      allocations: allocations.map((a: Record<string, any>) => ({
        id: String(a.id),
        saleId: String(a.sale_id),
        invoiceNumber: a.invoice_number,
        allocatedAmount: fromPaise(toPaise(a.allocated_amount)),
        createdAt: new Date(a.created_at).toISOString(),
      })),
    };
  }

  async findBySale(saleId: string) {
    const rows = await this.dataSource.query(
      `SELECT DISTINCT p.*, c.name AS customer_name, s.invoice_number
       FROM payments p
       LEFT JOIN payment_allocations pa ON pa.payment_id = p.id
       LEFT JOIN customers c ON c.id = p.customer_id
       LEFT JOIN sales s ON s.id = COALESCE(p.sale_id, pa.sale_id)
       WHERE p.sale_id = $1 OR pa.sale_id = $1
       ORDER BY p.paid_at ASC`,
      [saleId],
    );
    return rows.map((row: Record<string, any>) => this.toPayment(row));
  }

  toPayment(row: Record<string, any>) {
    return {
      id: String(row.id),
      receiptNumber: row.receipt_number,
      paymentType: row.payment_type,
      saleId: row.sale_id ?? undefined,
      invoiceNumber: row.invoice_number ?? undefined,
      customerId: row.customer_id ?? undefined,
      customerName: row.customer_name ?? undefined,
      method: row.method,
      amount: Number(row.amount),
      referenceNumber: row.reference_number ?? undefined,
      status: row.status,
      gatewayVerified: Boolean(row.gateway_verified),
      verificationNote: row.verification_note ?? undefined,
      notes: row.notes ?? undefined,
      recordedBy: row.recorded_by,
      recordedByName: row.recorded_by_name,
      paidAt: new Date(row.paid_at).toISOString(),
      createdAt: new Date(row.created_at).toISOString(),
    };
  }
}

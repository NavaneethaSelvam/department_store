import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { IdempotencyService } from '../common/idempotency.service';
import { formatMoney, fromPaise, toPaise } from '../common/money.util';
import { normalizePaymentMethodInput } from '../common/permissions.guard';
import { SupplierPaymentDto } from './supplier.dto';
import { SuppliersService } from './suppliers.service';

@Injectable()
export class SupplierPaymentsService {
  constructor(
    private readonly db: DataSource,
    private readonly idempotency: IdempotencyService,
    private readonly suppliers: SuppliersService,
    private readonly audit: AuditService,
  ) {}

  async listAll() {
    const rows = await this.db.query(
      `SELECT sp.*, s.name AS supplier_name, p.purchase_number, u.name AS recorded_by_name
       FROM supplier_payments sp
       INNER JOIN suppliers s ON s.id = sp.supplier_id
       LEFT JOIN purchases p ON p.id = sp.purchase_id
       LEFT JOIN users u ON u.id = sp.recorded_by
       ORDER BY sp.paid_at DESC LIMIT 200`,
    );
    return rows.map((r: Record<string, any>) => this.toPayment(r));
  }

  async list(supplierId: string) {
    const rows = await this.db.query(
      `SELECT sp.*, s.name AS supplier_name, p.purchase_number, u.name AS recorded_by_name
       FROM supplier_payments sp
       INNER JOIN suppliers s ON s.id = sp.supplier_id
       LEFT JOIN purchases p ON p.id = sp.purchase_id
       LEFT JOIN users u ON u.id = sp.recorded_by
       WHERE sp.supplier_id = $1
       ORDER BY sp.paid_at DESC`,
      [supplierId],
    );
    return rows.map((r: Record<string, any>) => this.toPayment(r));
  }

  async create(dto: SupplierPaymentDto, actor: JwtPayload, correlationId?: string) {
    const method = normalizePaymentMethodInput(dto.method);
    if (method === 'SPLIT' || method === 'CREDIT') {
      throw new BadRequestException(`Supplier payment method must be a concrete tender, not ${method}`);
    }
    const amountPaise = toPaise(dto.amount);
    if (amountPaise <= 0) {
      throw new BadRequestException('Payment amount must be positive');
    }

    const payloadHash = this.idempotency.hashPayload({
      supplierId: dto.supplierId,
      purchaseId: dto.purchaseId ?? null,
      amount: formatMoney(amountPaise),
      method,
      referenceNumber: dto.referenceNumber ?? null,
    });

    try {
      return await this.db.transaction(async (manager) => {
        const existing = await this.idempotency.findExisting(
          manager,
          'SUPPLIER_PAYMENT',
          dto.idempotencyKey,
          payloadHash,
        );
        if (existing) return existing;

        const supRows = await manager.query(
          'SELECT id, name, outstanding_balance FROM suppliers WHERE id = $1 FOR UPDATE',
          [dto.supplierId],
        );
        const sup = supRows[0];
        if (!sup) throw new NotFoundException('Supplier not found');

        const outstandingPaise = toPaise(String(sup.outstanding_balance ?? '0'));
        if (outstandingPaise <= 0) {
          throw new BadRequestException(`${sup.name} has no outstanding balance`);
        }
        if (amountPaise > outstandingPaise) {
          throw new BadRequestException(
            `Payment amount (₹${formatMoney(amountPaise)}) exceeds supplier outstanding balance (₹${formatMoney(outstandingPaise)})`,
          );
        }

        let purchaseNumber: string | undefined;
        if (dto.purchaseId) {
          const purRows = await manager.query(
            'SELECT * FROM purchases WHERE id = $1 AND supplier_id = $2 FOR UPDATE',
            [dto.purchaseId, dto.supplierId],
          );
          const pur = purRows[0];
          if (!pur) throw new NotFoundException('Linked purchase order not found for supplier');
          if (pur.status === 'CANCELLED') {
            throw new BadRequestException('Cannot record payment against a cancelled purchase');
          }
          const purTotalPaise = toPaise(String(pur.grand_total));
          const purPaidPaise = toPaise(String(pur.paid_amount));
          const purDuePaise = Math.max(0, purTotalPaise - purPaidPaise);
          if (amountPaise > purDuePaise) {
            throw new BadRequestException(
              `Payment amount exceeds remaining due (₹${formatMoney(purDuePaise)}) on purchase ${pur.purchase_number}`,
            );
          }
          const nextPaid = purPaidPaise + amountPaise;
          const nextPayStatus = nextPaid >= purTotalPaise ? 'PAID' : 'PARTIAL';
          await manager.query(
            'UPDATE purchases SET paid_amount = $2, payment_status = $3, updated_at = now() WHERE id = $1',
            [pur.id, formatMoney(nextPaid), nextPayStatus],
          );
          purchaseNumber = pur.purchase_number;
        }

        const userRows = await manager.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
        const actorName = String(userRows[0]?.name ?? actor.email);

        const paymentId = `SPAY-${randomUUID()}`;
        const payRows = await manager.query(
          `INSERT INTO supplier_payments (
             id, supplier_id, purchase_id, amount, method, reference_number, recorded_by, idempotency_key
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
          [
            paymentId,
            dto.supplierId,
            dto.purchaseId ?? null,
            formatMoney(amountPaise),
            method,
            dto.referenceNumber?.trim() || null,
            actor.sub,
            dto.idempotencyKey,
          ],
        );

        const updatedBalance = await this.suppliers.recalculateOutstandingBalance(dto.supplierId, manager);
        const mapped = this.toPayment({
          ...payRows[0],
          supplier_name: sup.name,
          purchase_number: purchaseNumber,
          recorded_by_name: actorName,
        });

        await this.audit.log(
          {
            user: actor,
            userName: actorName,
            module: 'SUPPLIERS',
            action: 'SUPPLIER_PAYMENT_RECORDED',
            entityType: 'SupplierPayment',
            entityId: paymentId,
            details: `Paid ₹${formatMoney(amountPaise)} to ${sup.name} via ${method}`,
            afterData: { paymentId, amount: fromPaise(amountPaise), updatedBalance },
            correlationId,
          },
          manager,
        );

        const response = { ...mapped, updatedBalance };
        await this.idempotency.record(
          manager,
          'SUPPLIER_PAYMENT',
          dto.idempotencyKey,
          payloadHash,
          response,
        );
        return response;
      });
    } catch (error: any) {
      if (error?.code === '23505') throw new ConflictException('Idempotency key already used');
      throw error;
    }
  }

  private toPayment(r: Record<string, any>) {
    return {
      id: String(r.id),
      supplierId: String(r.supplier_id),
      supplierName: String(r.supplier_name ?? ''),
      purchaseId: r.purchase_id ?? undefined,
      purchaseNumber: r.purchase_number ?? undefined,
      amount: Number(r.amount),
      paymentMethod: r.method,
      referenceNumber: r.reference_number ?? undefined,
      recordedBy: String(r.recorded_by_name ?? r.recorded_by),
      paidAt: new Date(r.paid_at).toISOString(),
    };
  }
}

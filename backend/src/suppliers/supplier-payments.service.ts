import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class SupplierPaymentsService {
  constructor(private readonly db: DataSource, private readonly audit: AuditService) {}
  async list(supplierId: string) { return this.db.query('SELECT * FROM supplier_payments WHERE supplier_id=$1 ORDER BY paid_at DESC', [supplierId]); }
  async create(body: any, user: any) { const amount = Number(body.amount); if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('Payment amount must be positive'); if (!body.idempotencyKey) throw new BadRequestException('Idempotency key is required'); try { return await this.db.transaction(async manager => { const existing = await manager.query('SELECT * FROM supplier_payments WHERE idempotency_key=$1', [body.idempotencyKey]); if (existing[0]) return existing[0]; const supplier = await manager.query('SELECT * FROM suppliers WHERE id=$1 FOR UPDATE', [body.supplierId]); if (!supplier[0]) throw new NotFoundException('Supplier not found'); const paymentId = `SPAY-${randomUUID()}`; const payment = await manager.query(`INSERT INTO supplier_payments(id,supplier_id,purchase_id,amount,method,reference_number,recorded_by,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`, [paymentId, body.supplierId, body.purchaseId ?? null, amount, body.method, body.referenceNumber ?? null, user.sub, body.idempotencyKey]); await manager.query('UPDATE suppliers SET outstanding_balance=GREATEST(0,outstanding_balance-$1),updated_at=now() WHERE id=$2', [amount, body.supplierId]); await this.audit.log({ user, module: 'SUPPLIERS', action: 'PAYMENT', entityType: 'SUPPLIER_PAYMENT', entityId: paymentId, details: 'Recorded supplier payment', afterData: payment[0] }, manager); return payment[0]; }); } catch (error: any) { if (error?.code === '23505') throw new ConflictException('Idempotency key already used'); throw error; } }
}

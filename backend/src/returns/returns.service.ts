import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { GstCalculatorService } from '../common/gst-calculator.service';
import { IdempotencyService } from '../common/idempotency.service';
import { formatMoney, fromPaise, toPaise } from '../common/money.util';
import { normalizePaymentMethodInput } from '../common/permissions.guard';
import { CustomersService } from '../customers/customers.service';
import { INVENTORY_PORT } from '../integration/member1/member1.ports';
import type { InventoryPort } from '../integration/member1/member1.ports';
import { PaymentsService } from '../payments/payments.service';
import { CreateReturnDto, RefundReturnDto, ReturnQueryDto } from './dto/return.dto';

@Injectable()
export class ReturnsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gstCalculator: GstCalculatorService,
    private readonly idempotency: IdempotencyService,
    private readonly paymentsService: PaymentsService,
    private readonly customersService: CustomersService,
    private readonly audit: AuditService,
    @Inject(INVENTORY_PORT) private readonly inventory: InventoryPort,
  ) {}

  async createReturn(dto: CreateReturnDto, actor: JwtPayload, correlationId?: string) {
    const returnDate = dto.returnDate ?? new Date().toISOString().slice(0, 10);
    const payloadHash = this.idempotency.hashPayload({
      saleId: dto.saleId,
      items: dto.items,
      reason: dto.reason.trim(),
      returnDate,
    });

    return this.dataSource.transaction(async (manager) => {
      const existing = await this.idempotency.findExisting(
        manager,
        'RETURN_CREATE',
        dto.idempotencyKey,
        payloadHash,
      );
      if (existing) return existing;

      const saleRows = await manager.query('SELECT * FROM sales WHERE id = $1 FOR UPDATE', [dto.saleId]);
      const sale = saleRows[0];
      if (!sale) throw new NotFoundException('Original sale invoice not found');
      if (sale.status === 'CANCELLED') {
        throw new BadRequestException('Cannot process a return for a cancelled invoice');
      }
      if (sale.status === 'RETURNED') {
        throw new BadRequestException('All items on this invoice have already been returned');
      }

      const saleItems: Array<Record<string, any>> = await manager.query(
        'SELECT * FROM sales_items WHERE sale_id = $1 FOR UPDATE',
        [sale.id],
      );

      // Sum pending (not yet approved) return quantities so duplicate/concurrent requests cannot exceed sold qty
      const pendingRows: Array<Record<string, any>> = await manager.query(
        `SELECT sri.sale_item_id, COALESCE(SUM(sri.quantity), 0)::text AS pending_qty
         FROM sales_return_items sri
         INNER JOIN returns r ON r.id = sri.return_id
         WHERE r.sale_id = $1 AND r.status = 'PENDING_APPROVAL'
         GROUP BY sri.sale_item_id`,
        [sale.id],
      );
      const pendingByItemId = new Map<string, number>();
      for (const p of pendingRows) {
        pendingByItemId.set(String(p.sale_item_id), Number(p.pending_qty));
      }

      const userRows = await manager.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
      const actorName = String(userRows[0]?.name ?? actor.email);

      let totalRefundPaise = 0;
      let totalTaxableRefundPaise = 0;
      let totalCgstRefundPaise = 0;
      let totalSgstRefundPaise = 0;
      let totalIgstRefundPaise = 0;

      const requestedQtyPerSaleItem = new Map<string, number>();

      const computedLines = dto.items.map((reqItem) => {
        const saleItem = saleItems.find((si) =>
          reqItem.saleItemId
            ? si.id === reqItem.saleItemId
            : si.sellable_key === reqItem.sellableKey,
        );
        if (!saleItem) {
          throw new NotFoundException(
            `Item "${reqItem.saleItemId ?? reqItem.sellableKey}" does not exist on invoice ${sale.invoice_number}`,
          );
        }

        const soldQty = Number(saleItem.quantity);
        const alreadyReturned = Number(saleItem.returned_qty);
        const pendingQty = pendingByItemId.get(saleItem.id) ?? 0;
        const alreadyRequestedInPayload = requestedQtyPerSaleItem.get(saleItem.id) ?? 0;
        const eligibleQty = soldQty - alreadyReturned - pendingQty - alreadyRequestedInPayload;

        if (reqItem.quantity > eligibleQty + 1e-6) {
          throw new BadRequestException(
            `Return quantity (${reqItem.quantity}) exceeds eligible quantity (${Math.max(0, eligibleQty)}) for ${saleItem.product_name}`,
          );
        }
        requestedQtyPerSaleItem.set(saleItem.id, alreadyRequestedInPayload + reqItem.quantity);

        const calc = this.gstCalculator.calculateLineRefund({
          soldQty,
          returnQty: reqItem.quantity,
          unitPrice: saleItem.unit_price,
          itemDiscountAmount: saleItem.item_discount_amount,
          billDiscountShare: saleItem.bill_discount_share,
          taxableAmount: saleItem.taxable_amount,
          cgstAmount: saleItem.cgst_amount,
          sgstAmount: saleItem.sgst_amount,
          igstAmount: saleItem.igst_amount,
          lineTotal: saleItem.line_total,
        });

        totalRefundPaise += calc.refundPaise;
        totalTaxableRefundPaise += calc.taxableRefundPaise;
        totalCgstRefundPaise += calc.cgstRefundPaise;
        totalSgstRefundPaise += calc.sgstRefundPaise;
        totalIgstRefundPaise += calc.igstRefundPaise;

        return {
          saleItem,
          reqItem,
          calc,
        };
      });

      if (totalRefundPaise <= 0) {
        throw new BadRequestException('Calculated return refund amount must be positive');
      }

      const returnId = `RET-${randomUUID()}`;
      const returnNumber = `RET-${Date.now().toString(36).toUpperCase()}-${returnId.slice(4, 8).toUpperCase()}`;

      await manager.query(
        `INSERT INTO returns (
           id, return_number, sale_id, invoice_number, customer_id, customer_name,
           reason, return_date, taxable_refund_total, cgst_refund_total, sgst_refund_total,
           igst_refund_total, total_refund_amount, status, inventory_sync_status,
           processed_by, processed_by_name, idempotency_key
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'PENDING_APPROVAL','PENDING_INTEGRATION',$14,$15,$16
         )`,
        [
          returnId,
          returnNumber,
          sale.id,
          sale.invoice_number,
          sale.customer_id ?? null,
          sale.customer_name,
          dto.reason.trim(),
          returnDate,
          formatMoney(totalTaxableRefundPaise),
          formatMoney(totalCgstRefundPaise),
          formatMoney(totalSgstRefundPaise),
          formatMoney(totalIgstRefundPaise),
          formatMoney(totalRefundPaise),
          actor.sub,
          actorName,
          dto.idempotencyKey,
        ],
      );

      for (const entry of computedLines) {
        await manager.query(
          `INSERT INTO sales_return_items (
             id, return_id, sale_item_id, sellable_key, product_id, variant_id,
             product_name, sku, quantity, unit_price, discount_adjusted,
             taxable_refund, gst_rate, cgst_refund, sgst_refund, igst_refund,
             refund_amount, condition
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
          [
            `RTI-${randomUUID()}`,
            returnId,
            entry.saleItem.id,
            entry.saleItem.sellable_key,
            entry.saleItem.product_id,
            entry.saleItem.variant_id,
            entry.saleItem.product_name,
            entry.saleItem.sku,
            entry.reqItem.quantity,
            entry.saleItem.unit_price,
            entry.calc.discountAdjusted.toFixed(2),
            entry.calc.taxableRefund.toFixed(2),
            entry.saleItem.gst_rate,
            entry.calc.cgstRefund.toFixed(2),
            entry.calc.sgstRefund.toFixed(2),
            entry.calc.igstRefund.toFixed(2),
            entry.calc.refundAmountStr,
            entry.reqItem.condition,
          ],
        );
      }

      const fullReturn = await this.loadReturnById(returnId, manager);

      await this.audit.log(
        {
          user: actor,
          userName: actorName,
          module: 'RETURNS',
          action: 'RETURN_CREATED',
          entityType: 'SalesReturn',
          entityId: returnId,
          details: `Created return ${returnNumber} for invoice ${sale.invoice_number} (₹${formatMoney(totalRefundPaise)})`,
          afterData: { returnNumber, totalRefundAmount: fromPaise(totalRefundPaise), status: 'PENDING_APPROVAL' },
          correlationId,
        },
        manager,
      );

      await this.idempotency.record(manager, 'RETURN_CREATE', dto.idempotencyKey, payloadHash, fullReturn);
      return fullReturn;
    });
  }

  async approveReturn(id: string, actor: JwtPayload, correlationId?: string) {
    return this.dataSource.transaction(async (manager) => {
      const retRows = await manager.query('SELECT * FROM returns WHERE id = $1 FOR UPDATE', [id]);
      const ret = retRows[0];
      if (!ret) throw new NotFoundException('Return record not found');
      if (ret.status !== 'PENDING_APPROVAL') {
        throw new BadRequestException(`Return ${ret.return_number} is already ${ret.status}`);
      }

      const saleRows = await manager.query('SELECT * FROM sales WHERE id = $1 FOR UPDATE', [ret.sale_id]);
      const sale = saleRows[0];
      if (!sale || sale.status === 'CANCELLED') {
        throw new BadRequestException('Original sale is cancelled or unavailable');
      }

      const returnItems: Array<Record<string, any>> = await manager.query(
        'SELECT * FROM sales_return_items WHERE return_id = $1',
        [id],
      );

      for (const item of returnItems) {
        const saleItemRows = await manager.query(
          'SELECT id, quantity, returned_qty, product_name FROM sales_items WHERE id = $1 FOR UPDATE',
          [item.sale_item_id],
        );
        const si = saleItemRows[0];
        if (!si) throw new NotFoundException('Original sale line item not found');
        const nextReturned = Number(si.returned_qty) + Number(item.quantity);
        if (nextReturned > Number(si.quantity) + 1e-6) {
          throw new BadRequestException(`Return quantity exceeds sold quantity for ${si.product_name}`);
        }
        await manager.query('UPDATE sales_items SET returned_qty = $2 WHERE id = $1', [si.id, nextReturned]);
      }

      const allSaleItems = await manager.query('SELECT quantity, returned_qty FROM sales_items WHERE sale_id = $1', [sale.id]);
      const fullyReturned = allSaleItems.every(
        (si: Record<string, any>) => Number(si.returned_qty) >= Number(si.quantity) - 1e-6,
      );
      await manager.query(
        `UPDATE sales SET status = $2, updated_at = now() WHERE id = $1`,
        [sale.id, fullyReturned ? 'RETURNED' : 'PARTIALLY_RETURNED'],
      );

      const userRows = await manager.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
      const approverName = String(userRows[0]?.name ?? actor.email);

      const invResult = await this.inventory.processReturnStock({
        returnId: id,
        returnNumber: ret.return_number,
        items: returnItems.map((it) => ({
          sellableKey: it.sellable_key,
          productId: it.product_id,
          variantId: it.variant_id,
          quantity: Number(it.quantity),
          condition: it.condition,
        })),
        userId: actor.sub,
        manager,
      });

      await manager.query(
        `UPDATE returns SET
           status = 'APPROVED',
           inventory_sync_status = $2,
           inventory_sync_note = $3,
           approved_by = $4,
           approved_by_name = $5,
           approved_at = now(),
           updated_at = now()
         WHERE id = $1`,
        [id, invResult.status, invResult.reason ?? null, actor.sub, approverName],
      );

      const updated = await this.loadReturnById(id, manager);
      await this.audit.log(
        {
          user: actor,
          userName: approverName,
          module: 'RETURNS',
          action: 'RETURN_APPROVED',
          entityType: 'SalesReturn',
          entityId: id,
          details: `Approved return ${ret.return_number} for invoice ${ret.invoice_number}`,
          beforeData: { status: 'PENDING_APPROVAL' },
          afterData: { status: 'APPROVED', inventorySyncStatus: invResult.status },
          correlationId,
        },
        manager,
      );

      return updated;
    });
  }

  async refundReturn(id: string, dto: RefundReturnDto, actor: JwtPayload, correlationId?: string) {
    const rawMethod = dto.refundMethod.trim().toUpperCase();
    const refundMethod =
      rawMethod === 'CREDIT_ADJUSTMENT'
        ? ('CREDIT_ADJUSTMENT' as const)
        : normalizePaymentMethodInput(rawMethod);
    if (refundMethod === 'SPLIT' || refundMethod === 'CREDIT') {
      throw new BadRequestException(`Unsupported refund method: ${dto.refundMethod}`);
    }

    const payloadHash = this.idempotency.hashPayload({
      returnId: id,
      refundMethod,
      referenceNumber: dto.referenceNumber ?? null,
    });

    return this.dataSource.transaction(async (manager) => {
      const existing = await this.idempotency.findExisting(
        manager,
        'RETURN_REFUND',
        dto.idempotencyKey,
        payloadHash,
      );
      if (existing) return existing;

      const retRows = await manager.query('SELECT * FROM returns WHERE id = $1 FOR UPDATE', [id]);
      const ret = retRows[0];
      if (!ret) throw new NotFoundException('Return record not found');
      if (ret.status === 'REFUNDED') {
        throw new BadRequestException(`Return ${ret.return_number} has already been refunded`);
      }
      if (ret.status !== 'APPROVED') {
        throw new BadRequestException('Return must be approved before issuing a refund');
      }

      if (refundMethod === 'CREDIT_ADJUSTMENT' && !ret.customer_id) {
        throw new BadRequestException('Credit adjustment refund requires a registered customer on the original sale');
      }

      const userRows = await manager.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
      const actorName = String(userRows[0]?.name ?? actor.email);
      const amountPaise = toPaise(ret.total_refund_amount);

      let paymentId: string | null = null;
      if (refundMethod !== 'CREDIT_ADJUSTMENT') {
        const payment = await this.paymentsService.createPaymentEntry(manager, {
          paymentType: 'REFUND',
          saleId: ret.sale_id,
          customerId: ret.customer_id ?? null,
          method: refundMethod,
          amountPaise,
          referenceNumber: dto.referenceNumber,
          notes: `Refund for return ${ret.return_number}`,
          actor,
          actorName,
        });
        paymentId = payment.id;
      }

      await manager.query(
        `INSERT INTO return_refunds (
           id, return_id, payment_id, refund_method, amount, reference_number,
           refunded_by, refunded_by_name, idempotency_key, refunded_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now())`,
        [
          `RRF-${randomUUID()}`,
          id,
          paymentId,
          refundMethod,
          formatMoney(amountPaise),
          dto.referenceNumber?.trim() || null,
          actor.sub,
          actorName,
          dto.idempotencyKey,
        ],
      );

      await manager.query(
        `UPDATE returns SET status = 'REFUNDED', updated_at = now() WHERE id = $1`,
        [id],
      );

      if (ret.customer_id && refundMethod === 'CREDIT_ADJUSTMENT') {
        await this.customersService.recalculateOutstandingBalance(ret.customer_id, manager);
      }

      const full = await this.loadReturnById(id, manager);
      await this.audit.log(
        {
          user: actor,
          userName: actorName,
          module: 'RETURNS',
          action: 'RETURN_REFUNDED',
          entityType: 'SalesReturn',
          entityId: id,
          details: `Issued ${refundMethod} refund of ₹${formatMoney(amountPaise)} for return ${ret.return_number}`,
          afterData: { status: 'REFUNDED', refundMethod, amount: fromPaise(amountPaise) },
          correlationId,
        },
        manager,
      );

      await this.idempotency.record(manager, 'RETURN_REFUND', dto.idempotencyKey, payloadHash, full);
      return full;
    });
  }

  async list(query: ReturnQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 25)));
    const values: unknown[] = [];
    const where: string[] = [];

    if (query.status) {
      values.push(query.status);
      where.push(`r.status = $${values.length}`);
    }
    if (query.saleId) {
      values.push(query.saleId);
      where.push(`r.sale_id = $${values.length}`);
    }
    if (query.fromDate) {
      values.push(query.fromDate);
      where.push(`r.return_date >= $${values.length}::date`);
    }
    if (query.toDate) {
      values.push(query.toDate);
      where.push(`r.return_date <= $${values.length}::date`);
    }
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(r.return_number) LIKE $${values.length} OR LOWER(r.invoice_number) LIKE $${values.length} OR LOWER(r.customer_name) LIKE $${values.length})`,
      );
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM returns r ${clause}`,
      values,
    );

    values.push(limit, (page - 1) * limit);
    const rows = await this.dataSource.query(
      `SELECT r.* FROM returns r ${clause} ORDER BY r.created_at DESC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );

    const items = await Promise.all(rows.map((r: Record<string, any>) => this.hydrateReturn(r, this.dataSource)));
    return { items, page, limit, total: Number(countRows[0]?.count ?? 0) };
  }

  async findOne(id: string) {
    return this.loadReturnById(id, this.dataSource);
  }

  private async loadReturnById(id: string, exec: DataSource | EntityManager) {
    const rows = await exec.query('SELECT * FROM returns WHERE id = $1 LIMIT 1', [id]);
    if (!rows[0]) throw new NotFoundException('Return record not found');
    return this.hydrateReturn(rows[0], exec);
  }

  private async hydrateReturn(row: Record<string, any>, exec: DataSource | EntityManager) {
    const [items, refunds] = await Promise.all([
      exec.query('SELECT * FROM sales_return_items WHERE return_id = $1', [row.id]),
      exec.query('SELECT * FROM return_refunds WHERE return_id = $1 LIMIT 1', [row.id]),
    ]);
    const refund = refunds[0];

    return {
      id: String(row.id),
      returnNumber: row.return_number,
      saleId: row.sale_id,
      invoiceNumber: row.invoice_number,
      customerId: row.customer_id ?? undefined,
      customerName: row.customer_name,
      reason: row.reason,
      returnDate: typeof row.return_date === 'string' ? row.return_date.slice(0, 10) : new Date(row.return_date).toISOString().slice(0, 10),
      taxableRefundTotal: Number(row.taxable_refund_total),
      cgstRefundTotal: Number(row.cgst_refund_total),
      sgstRefundTotal: Number(row.sgst_refund_total),
      igstRefundTotal: Number(row.igst_refund_total),
      totalRefundAmount: Number(row.total_refund_amount),
      status: row.status,
      inventorySyncStatus: row.inventory_sync_status,
      inventorySyncNote: row.inventory_sync_note ?? undefined,
      processedBy: row.processed_by_name,
      approvedBy: row.approved_by_name ?? undefined,
      approvedAt: row.approved_at ? new Date(row.approved_at).toISOString() : undefined,
      refundMethod: refund?.refund_method ?? undefined,
      refund: refund
        ? {
            id: String(refund.id),
            paymentId: refund.payment_id ?? undefined,
            refundMethod: refund.refund_method,
            amount: Number(refund.amount),
            referenceNumber: refund.reference_number ?? undefined,
            refundedBy: refund.refunded_by_name,
            refundedAt: new Date(refund.refunded_at).toISOString(),
          }
        : undefined,
      items: items.map((it: Record<string, any>) => ({
        id: String(it.id),
        saleItemId: it.sale_item_id,
        sellableKey: it.sellable_key,
        productId: it.product_id,
        variantId: it.variant_id ?? undefined,
        name: it.product_name,
        sku: it.sku,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unit_price),
        discountAdjusted: Number(it.discount_adjusted),
        taxableRefund: Number(it.taxable_refund),
        gstRate: Number(it.gst_rate),
        cgstRefund: Number(it.cgst_refund),
        sgstRefund: Number(it.sgst_refund),
        igstRefund: Number(it.igst_refund),
        refundAmount: Number(it.refund_amount),
        condition: it.condition,
      })),
      createdAt: new Date(row.created_at).toISOString(),
    };
  }
}

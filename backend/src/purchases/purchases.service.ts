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
import { IdempotencyService } from '../common/idempotency.service';
import {
  extractFirstRow,
  formatMoney,
  fromPaise,
  multiplyPriceByQty,
  resolveCanonicalSellableKey,
  scalePaise,
  toPaise,
} from '../common/money.util';
import { normalizePaymentMethodInput } from '../common/permissions.guard';
import { InventoryService } from '../inventory/inventory.service';
import { SuppliersService } from '../suppliers/suppliers.service';
import { CreatePurchaseDto, PurchaseQueryDto } from './dto/create-purchase.dto';

type Row = Record<string, any>;

function getFinancialYear(purchaseDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(purchaseDate);
  if (!match) throw new BadRequestException('Purchase date must use YYYY-MM-DD format');

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    month < 1 ||
    month > 12 ||
    parsedDate.getUTCFullYear() !== year ||
    parsedDate.getUTCMonth() !== month - 1 ||
    parsedDate.getUTCDate() !== day
  ) {
    throw new BadRequestException('Purchase date is invalid');
  }

  const financialYearStart = month >= 4 ? year : year - 1;
  return `${String(financialYearStart).slice(-2)}-${String(financialYearStart + 1).slice(-2)}`;
}

@Injectable()
export class PurchasesService {
  constructor(
    private readonly db: DataSource,
    private readonly inventory: InventoryService,
    private readonly suppliers: SuppliersService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
  ) {}

  async list(q: PurchaseQueryDto = {}) {
    const page = Math.max(1, Number(q.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(q.limit ?? 50)));
    const values: unknown[] = [];
    const where: string[] = [];

    if (q.supplierId && q.supplierId !== 'ALL') {
      values.push(q.supplierId);
      where.push(`p.supplier_id = $${values.length}`);
    }
    if (q.status && q.status !== 'ALL') {
      values.push(q.status);
      where.push(`p.status = $${values.length}`);
    }
    if (q.fromDate) {
      values.push(q.fromDate);
      where.push(`p.purchase_date >= $${values.length}::date`);
    }
    if (q.toDate) {
      values.push(q.toDate);
      where.push(`p.purchase_date <= $${values.length}::date`);
    }
    if (q.productId && q.productId !== 'ALL') {
      values.push(q.productId);
      where.push(`EXISTS (SELECT 1 FROM purchase_items pi WHERE pi.purchase_id = p.id AND pi.product_id = $${values.length})`);
    }
    if (q.search?.trim()) {
      values.push(`%${q.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(p.purchase_number) LIKE $${values.length} OR LOWER(p.supplier_invoice_number) LIKE $${values.length} OR LOWER(s.name) LIKE $${values.length})`,
      );
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRows = await this.db.query(
      `SELECT COUNT(*)::int AS count
       FROM purchases p
       INNER JOIN suppliers s ON s.id = p.supplier_id
       ${clause}`,
      values,
    );

    values.push(limit, (page - 1) * limit);
    const rows = await this.db.query(
      `SELECT p.*, s.name AS supplier_name, u.name AS created_by_name
       FROM purchases p
       INNER JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN users u ON u.id = p.created_by
       ${clause}
       ORDER BY p.purchase_date DESC, p.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );

    const hydrated = await Promise.all(rows.map((r: Row) => this.hydratePurchase(r, this.db)));
    return {
      items: hydrated,
      page,
      limit,
      total: Number(countRows[0]?.count ?? 0),
    };
  }

  async find(id: string, exec: DataSource | EntityManager = this.db) {
    const rows = await exec.query(
      `SELECT p.*, s.name AS supplier_name, u.name AS created_by_name
       FROM purchases p
       INNER JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN users u ON u.id = p.created_by
       WHERE p.id = $1 LIMIT 1`,
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Purchase not found');
    return this.hydratePurchase(rows[0], exec);
  }

  async getNextSupplierInvoiceNumber(purchaseDate?: string): Promise<string> {
    const date = purchaseDate ?? new Date().toISOString().slice(0, 10);
    const financialYear = getFinancialYear(date);
    const pattern = `^SIN/${financialYear}/[0-9]+$`;
    const rows = await this.db.query(
      `SELECT COALESCE(MAX(SPLIT_PART(supplier_invoice_number, '/', 3)::bigint), 0) AS last_number
       FROM purchases
       WHERE UPPER(supplier_invoice_number) ~ $1`,
      [pattern],
    );
    const nextSequence = Number(rows[0]?.last_number ?? 0) + 1;
    return `SIN/${financialYear}/${String(nextSequence).padStart(4, '0')}`;
  }

  async create(dto: CreatePurchaseDto, actor: JwtPayload, correlationId?: string) {
    const targetStatus = dto.status ?? 'DRAFT';
    const payloadHash = this.idempotency.hashPayload({
      supplierId: dto.supplierId,
      supplierInvoiceNumber: dto.supplierInvoiceNumber?.trim() ?? '',
      generateSupplierInvoiceNumber: dto.generateSupplierInvoiceNumber ?? false,
      purchaseDate: dto.purchaseDate,
      status: targetStatus,
      items: dto.items,
      paidAmount: dto.paidAmount ?? 0,
    });

    try {
      return await this.db.transaction(async (m) => {
        const existing = await this.idempotency.findExisting(
          m,
          'PURCHASE_CREATE',
          dto.idempotencyKey,
          payloadHash,
        );
        if (existing) return existing;

        await m.query(`SELECT pg_advisory_xact_lock(hashtext('purchase_supplier_invoice_number'))`);

        const supRows = await m.query(
          'SELECT id, name, status FROM suppliers WHERE id = $1 FOR UPDATE',
          [dto.supplierId],
        );
        const sup = supRows[0];
        if (!sup) throw new NotFoundException('Supplier not found');
        if (sup.status !== 'ACTIVE') {
          throw new BadRequestException(`Supplier "${sup.name}" is inactive`);
        }

        const supplierInvoiceNumber = dto.generateSupplierInvoiceNumber
          ? await this.allocateNextSupplierInvoiceNumber(m, dto.purchaseDate)
          : dto.supplierInvoiceNumber?.trim() ?? '';
        if (!supplierInvoiceNumber) {
          throw new BadRequestException('Enter supplier invoice number');
        }
        const isGeneratedFormat = /^SIN\/\d{2}-\d{2}\/\d+$/i.test(supplierInvoiceNumber);
        const duplicateRows = isGeneratedFormat
          ? await m.query(
              `SELECT id FROM purchases
               WHERE LOWER(supplier_invoice_number) = LOWER($1)
               LIMIT 1`,
              [supplierInvoiceNumber],
            )
          : await m.query(
              `SELECT id FROM purchases
               WHERE supplier_id = $1 AND LOWER(supplier_invoice_number) = LOWER($2)
               LIMIT 1`,
              [dto.supplierId, supplierInvoiceNumber],
            );
        if (duplicateRows.length > 0) {
          throw new ConflictException(
            `Supplier invoice "${supplierInvoiceNumber}" is already recorded`,
          );
        }

        let subtotalPaise = 0;
        let discountTotalPaise = 0;
        let gstTotalPaise = 0;

        const computedItems: Array<{
          sellableKey: string;
          productId: string;
          variantId: string | null;
          quantity: number;
          purchasePricePaise: number;
          gstRate: number;
          discountPaise: number;
          lineTotalPaise: number;
        }> = [];

        for (const rawItem of dto.items) {
          const resolved = await this.resolveSellableTarget(m, rawItem.sellableKey, rawItem.productId, rawItem.variantId);
          const qty = Number(rawItem.quantity);
          const pricePaise = toPaise(rawItem.purchasePrice);
          const grossPaise = multiplyPriceByQty(pricePaise, qty);
          const discPaise = Math.min(grossPaise, toPaise(rawItem.discountAmount ?? 0));
          const taxablePaise = Math.max(0, grossPaise - discPaise);
          const gstRate = Number(rawItem.gstRate ?? resolved.gstRate ?? 0);
          const gstPaise = gstRate > 0 ? scalePaise(taxablePaise, gstRate, 100) : 0;
          const lineTotalPaise = taxablePaise + gstPaise;

          subtotalPaise += grossPaise;
          discountTotalPaise += discPaise;
          gstTotalPaise += gstPaise;

          computedItems.push({
            sellableKey: resolved.sellableKey,
            productId: resolved.productId,
            variantId: resolved.variantId,
            quantity: qty,
            purchasePricePaise: pricePaise,
            gstRate,
            discountPaise: discPaise,
            lineTotalPaise,
          });
        }

        const grandTotalPaise = subtotalPaise - discountTotalPaise + gstTotalPaise;
        const paidPaise = toPaise(dto.paidAmount ?? 0);
        if (paidPaise > grandTotalPaise) {
          throw new BadRequestException(
            `Paid amount (₹${formatMoney(paidPaise)}) cannot exceed purchase grand total (₹${formatMoney(grandTotalPaise)})`,
          );
        }

        const paymentStatus =
          paidPaise >= grandTotalPaise && grandTotalPaise > 0
            ? 'PAID'
            : paidPaise > 0
              ? 'PARTIAL'
              : 'PENDING';

        const purchaseId = `PUR-${randomUUID()}`;
        const purchaseNumber = `PO-${Date.now().toString(36).toUpperCase()}-${purchaseId.slice(4, 8).toUpperCase()}`;

        await m.query(
          `INSERT INTO purchases (
             id, purchase_number, supplier_id, supplier_invoice_number, purchase_date,
             subtotal, discount_total, gst_total, grand_total, paid_amount, payment_status,
             status, notes, created_by, idempotency_key
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
          [
            purchaseId,
            purchaseNumber,
            dto.supplierId,
            supplierInvoiceNumber,
            dto.purchaseDate,
            formatMoney(subtotalPaise),
            formatMoney(discountTotalPaise),
            formatMoney(gstTotalPaise),
            formatMoney(grandTotalPaise),
            formatMoney(paidPaise),
            paymentStatus,
            targetStatus,
            dto.notes?.trim() || null,
            actor.sub,
            dto.idempotencyKey,
          ],
        );

        for (const ci of computedItems) {
          await this.inventory.ensureStockRecord(m, {
            productId: ci.productId,
            variantId: ci.variantId,
            openingStock: 0,
          });
          await m.query(
            `INSERT INTO purchase_items (
               id, purchase_id, sellable_key, product_id, variant_id,
               quantity, purchase_price, gst_rate, discount_amount, line_total
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [
              `PI-${randomUUID()}`,
              purchaseId,
              ci.sellableKey,
              ci.productId,
              ci.variantId,
              ci.quantity,
              formatMoney(ci.purchasePricePaise),
              ci.gstRate,
              formatMoney(ci.discountPaise),
              formatMoney(ci.lineTotalPaise),
            ],
          );
        }

        if (targetStatus === 'RECEIVED') {
          await this.applyReceiveEffects(m, {
            purchaseId,
            purchaseNumber,
            supplierId: dto.supplierId,
            paidPaise,
            paymentMethod: dto.paymentMethod,
            items: computedItems,
            actor,
          });
        }

        const full = await this.find(purchaseId, m);
        await this.audit.log(
          {
            user: actor,
            module: 'PURCHASES',
            action: targetStatus === 'RECEIVED' ? 'PURCHASE_RECEIVED' : 'PURCHASE_DRAFT_CREATED',
            entityType: 'Purchase',
            entityId: purchaseId,
            details: `${targetStatus === 'RECEIVED' ? 'Created & received' : 'Saved draft'} PO ${purchaseNumber} from ${sup.name} (₹${formatMoney(grandTotalPaise)})`,
            afterData: { purchaseNumber, status: targetStatus, grandTotal: fromPaise(grandTotalPaise) },
            correlationId,
          },
          m,
        );

        await this.idempotency.record(
          m,
          'PURCHASE_CREATE',
          dto.idempotencyKey,
          payloadHash,
          full,
        );
        return full;
      });
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Duplicate purchase submission detected');
      throw e;
    }
  }

  async receive(id: string, actor: JwtPayload, correlationId?: string) {
    return this.db.transaction(async (m) => {
      const pRows = await m.query('SELECT * FROM purchases WHERE id = $1 FOR UPDATE', [id]);
      const p = pRows[0];
      if (!p) throw new NotFoundException('Purchase not found');
      if (p.status === 'RECEIVED') {
        return this.find(id, m);
      }
      if (p.status === 'CANCELLED') {
        throw new BadRequestException('Cancelled purchase cannot be received');
      }

      const items = await m.query('SELECT * FROM purchase_items WHERE purchase_id = $1', [id]);
      await this.applyReceiveEffects(m, {
        purchaseId: id,
        purchaseNumber: p.purchase_number,
        supplierId: p.supplier_id,
        paidPaise: toPaise(String(p.paid_amount ?? '0')),
        items: items.map((i: Row) => ({
          sellableKey: String(i.sellable_key),
          productId: String(i.product_id),
          variantId: i.variant_id ? String(i.variant_id) : null,
          quantity: Number(i.quantity),
        })),
        actor,
      });

      const upd = await m.query(
        `UPDATE purchases SET status = 'RECEIVED', updated_at = now() WHERE id = $1 RETURNING id`,
        [id],
      );
      if (!extractFirstRow(upd)) throw new NotFoundException('Purchase not found');

      const full = await this.find(id, m);
      await this.audit.log(
        {
          user: actor,
          module: 'PURCHASES',
          action: 'PURCHASE_RECEIVED',
          entityType: 'Purchase',
          entityId: id,
          details: `Received PO ${p.purchase_number} & updated inventory stock`,
          beforeData: { status: 'DRAFT' },
          afterData: { status: 'RECEIVED' },
          correlationId,
        },
        m,
      );
      return full;
    });
  }

  async cancel(id: string, actor?: JwtPayload, correlationId?: string) {
    return this.db.transaction(async (m) => {
      const pRows = await m.query('SELECT * FROM purchases WHERE id = $1 FOR UPDATE', [id]);
      const p = pRows[0];
      if (!p) throw new NotFoundException('Purchase not found');
      if (p.status === 'CANCELLED') return this.find(id, m);
      if (p.status === 'RECEIVED') {
        throw new BadRequestException('Received purchase cannot be cancelled directly');
      }

      const upd = await m.query(
        `UPDATE purchases SET status = 'CANCELLED', updated_at = now() WHERE id = $1 RETURNING id`,
        [id],
      );
      if (!extractFirstRow(upd)) throw new NotFoundException('Purchase not found');

      const full = await this.find(id, m);
      await this.audit.log(
        {
          user: actor,
          module: 'PURCHASES',
          action: 'PURCHASE_CANCELLED',
          entityType: 'Purchase',
          entityId: id,
          details: `Cancelled draft PO ${p.purchase_number}`,
          beforeData: { status: p.status },
          afterData: { status: 'CANCELLED' },
          correlationId,
        },
        m,
      );
      return full;
    });
  }

  private async allocateNextSupplierInvoiceNumber(
    manager: EntityManager,
    purchaseDate: string,
  ): Promise<string> {
    const financialYear = getFinancialYear(purchaseDate);
    const pattern = `^SIN/${financialYear}/[0-9]+$`;
    const rows = await manager.query(
      `SELECT COALESCE(MAX(SPLIT_PART(supplier_invoice_number, '/', 3)::bigint), 0) AS last_number
       FROM purchases
       WHERE UPPER(supplier_invoice_number) ~ $1`,
      [pattern],
    );
    const nextSequence = Number(rows[0]?.last_number ?? 0) + 1;
    return `SIN/${financialYear}/${String(nextSequence).padStart(4, '0')}`;
  }

  private async applyReceiveEffects(
    m: EntityManager,
    params: {
      purchaseId: string;
      purchaseNumber: string;
      supplierId: string;
      paidPaise: number;
      paymentMethod?: string;
      items: Array<{ sellableKey: string; productId: string; variantId?: string | null; quantity: number }>;
      actor: JwtPayload;
    },
  ) {
    await this.inventory.receivePurchaseStock({
      purchaseId: params.purchaseId,
      purchaseNumber: params.purchaseNumber,
      items: params.items,
      userId: params.actor.sub,
      manager: m,
    });

    if (params.paidPaise > 0) {
      const payIdem = `PUR-INIT-PAY:${params.purchaseId}`;
      const existingPay = await m.query(
        'SELECT id FROM supplier_payments WHERE idempotency_key = $1 LIMIT 1',
        [payIdem],
      );
      if (!existingPay[0]) {
        const rawMethod = params.paymentMethod
          ? normalizePaymentMethodInput(params.paymentMethod)
          : 'CASH';
        const method = rawMethod === 'SPLIT' || rawMethod === 'CREDIT' ? 'CASH' : rawMethod;
        await m.query(
          `INSERT INTO supplier_payments (
             id, supplier_id, purchase_id, amount, method, reference_number, recorded_by, idempotency_key
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            `SPAY-${randomUUID()}`,
            params.supplierId,
            params.purchaseId,
            formatMoney(params.paidPaise),
            method,
            `PO-ADVANCE-${params.purchaseNumber}`,
            params.actor.sub,
            payIdem,
          ],
        );
      }
    }

    await this.suppliers.recalculateOutstandingBalance(params.supplierId, m);
  }

  private async resolveSellableTarget(
    exec: EntityManager,
    rawKey: string,
    explicitProductId?: string,
    explicitVariantId?: string,
  ): Promise<{ sellableKey: string; productId: string; variantId: string | null; gstRate: number }> {
    const canonical = resolveCanonicalSellableKey(rawKey, explicitProductId, explicitVariantId);
    const isVariant = canonical.startsWith('VARIANT:');
    const targetId = canonical.replace(/^VARIANT:/, '').replace(/^PRODUCT:/, '');

    if (isVariant) {
      const vRows = await exec.query(
        `SELECT v.id AS variant_id, v.product_id, p.gst_rate
         FROM product_variants v
         INNER JOIN products p ON p.id = v.product_id
         WHERE v.id = $1 LIMIT 1`,
        [targetId],
      );
      if (!vRows[0]) throw new NotFoundException(`Product variant "${rawKey}" not found`);
      return {
        sellableKey: `VARIANT:${vRows[0].variant_id}`,
        productId: String(vRows[0].product_id),
        variantId: String(vRows[0].variant_id),
        gstRate: Number(vRows[0].gst_rate ?? 0),
      };
    }

    const pRows = await exec.query('SELECT id, gst_rate FROM products WHERE id = $1 LIMIT 1', [targetId]);
    if (!pRows[0]) throw new NotFoundException(`Product "${rawKey}" not found`);
    return {
      sellableKey: `PRODUCT:${pRows[0].id}`,
      productId: String(pRows[0].id),
      variantId: null,
      gstRate: Number(pRows[0].gst_rate ?? 0),
    };
  }

  private async hydratePurchase(row: Row, exec: DataSource | EntityManager) {
    const itemRows = await exec.query(
      `SELECT pi.*, p.name AS product_name, COALESCE(v.sku, p.sku) AS sku
       FROM purchase_items pi
       INNER JOIN products p ON p.id = pi.product_id
       LEFT JOIN product_variants v ON v.id = pi.variant_id
       WHERE pi.purchase_id = $1
       ORDER BY pi.created_at ASC`,
      [row.id],
    );

    return {
      id: String(row.id),
      purchaseNumber: String(row.purchase_number),
      supplierId: String(row.supplier_id),
      supplierName: String(row.supplier_name ?? ''),
      supplierInvoiceNumber: String(row.supplier_invoice_number),
      purchaseDate:
        typeof row.purchase_date === 'string'
          ? row.purchase_date.slice(0, 10)
          : new Date(row.purchase_date).toISOString().slice(0, 10),
      subtotal: Number(row.subtotal),
      discountTotal: Number(row.discount_total),
      gstTotal: Number(row.gst_total),
      grandTotal: Number(row.grand_total),
      paidAmount: Number(row.paid_amount),
      paymentStatus: row.payment_status,
      status: row.status,
      notes: row.notes ?? undefined,
      createdBy: String(row.created_by_name ?? row.created_by),
      createdAt: new Date(row.created_at).toISOString(),
      items: itemRows.map((it: Row) => {
        const qty = Number(it.quantity);
        const price = Number(it.purchase_price);
        const disc = Number(it.discount_amount ?? 0);
        const gstRate = Number(it.gst_rate ?? 0);
        const taxable = Math.max(0, qty * price - disc);
        const gstAmount = Math.round(((taxable * gstRate) / 100) * 100) / 100;
        return {
          id: String(it.id),
          sellableKey: String(it.sellable_key),
          productId: String(it.product_id),
          variantId: it.variant_id ? String(it.variant_id) : undefined,
          name: String(it.product_name ?? ''),
          sku: String(it.sku ?? ''),
          quantity: qty,
          purchasePrice: price,
          gstRate,
          gstAmount,
          discountAmount: disc,
          lineTotal: Number(it.line_total),
        };
      }),
    };
  }
}

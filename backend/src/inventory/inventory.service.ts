import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { resolveCanonicalSellableKey } from '../common/money.util';
import {
  DashboardInventorySummary,
  InventoryMutationResult,
  InventoryPort,
} from '../integration/member1/member1.ports';
import { InventoryQueryDto, MovementQueryDto, StockAdjustmentDto } from './inventory.dto';

type Row = Record<string, any>;

export interface StockChangeItem {
  sellableKey: string;
  productId: string;
  variantId?: string | null;
  quantity: number;
  condition?: 'SELLABLE' | 'DAMAGED';
}

@Injectable()
export class InventoryService implements InventoryPort {
  constructor(
    private readonly db: DataSource,
    private readonly audit: AuditService,
  ) {}

  isAvailable(): boolean {
    return true;
  }

  private async runWithManager<T>(
    manager: EntityManager | undefined,
    fn: (exec: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (manager) {
      return fn(manager);
    }
    return this.db.transaction(fn);
  }

  async ensureStockRecord(
    manager: EntityManager,
    params: {
      productId: string;
      variantId?: string | null;
      openingStock?: number;
      actor?: JwtPayload;
      actorName?: string;
      reference?: string;
    },
  ): Promise<string> {
    const sellableKey = params.variantId
      ? `VARIANT:${params.variantId}`
      : `PRODUCT:${params.productId}`;
    const openingQty = Number(params.openingStock ?? 0);
    if (!Number.isFinite(openingQty) || openingQty < 0) {
      throw new BadRequestException('Opening stock cannot be negative');
    }

    const inserted = await manager.query(
      `INSERT INTO inventory_stock (sellable_key, product_id, variant_id, current_stock, damaged_stock, expired_stock)
       VALUES ($1, $2, $3, $4, 0, 0)
       ON CONFLICT (sellable_key) DO NOTHING
       RETURNING sellable_key`,
      [sellableKey, params.productId, params.variantId ?? null, openingQty],
    );

    if (inserted[0] && openingQty > 0) {
      const userName =
        params.actorName ??
        (params.actor?.sub ? await this.lookupUserName(manager, params.actor.sub) : 'System');
      await manager.query(
        `INSERT INTO stock_movements (
           id, sellable_key, product_id, variant_id, movement_type, previous_stock,
           added_qty, reduced_qty, current_stock, reference, reason, user_id, user_name, idempotency_key
         ) VALUES ($1,$2,$3,$4,'OPENING_STOCK',0,$5,0,$5,$6,'Opening inventory balance',$7,$8,$9)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [
          `MOV-${randomUUID()}`,
          sellableKey,
          params.productId,
          params.variantId ?? null,
          openingQty,
          params.reference ?? sellableKey,
          params.actor?.sub ?? null,
          userName,
          `OPENING:${sellableKey}`,
        ],
      );
    }

    return sellableKey;
  }

  async setSellableStock(
    manager: EntityManager,
    params: {
      productId: string;
      variantId?: string | null;
      quantity: number;
      actor?: JwtPayload;
      reference?: string;
      correlationId?: string;
    },
  ): Promise<void> {
    const quantity = Number(params.quantity);
    if (!Number.isFinite(quantity) || quantity < 0) {
      throw new BadRequestException('Opening stock cannot be negative');
    }

    const sellableKey = await this.ensureStockRecord(manager, {
      productId: params.productId,
      variantId: params.variantId,
      openingStock: 0,
      actor: params.actor,
      reference: params.reference,
    });
    const rows = await manager.query(
      'SELECT * FROM inventory_stock WHERE sellable_key = $1 FOR UPDATE',
      [sellableKey],
    );
    const stockRow = rows[0];
    if (!stockRow) {
      throw new NotFoundException(`Stock record not found for ${sellableKey}`);
    }

    const previousStock = Number(stockRow.current_stock);
    if (previousStock === quantity) return;

    const addedQty = Math.max(quantity - previousStock, 0);
    const reducedQty = Math.max(previousStock - quantity, 0);
    const reason = 'Opening stock updated from product editor';
    const actorName = params.actor?.sub
      ? await this.lookupUserName(manager, params.actor.sub)
      : 'System';

    await manager.query(
      `UPDATE inventory_stock SET current_stock = $1, updated_at = now()
       WHERE sellable_key = $2`,
      [quantity, sellableKey],
    );
    await manager.query(
      `INSERT INTO stock_movements (
         id, sellable_key, product_id, variant_id, movement_type, previous_stock,
         added_qty, reduced_qty, current_stock, reference, reason, user_id, user_name
       ) VALUES ($1,$2,$3,$4,'MANUAL_ADJUSTMENT',$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        `MOV-${randomUUID()}`,
        sellableKey,
        params.productId,
        params.variantId ?? null,
        previousStock,
        addedQty,
        reducedQty,
        quantity,
        params.reference ?? sellableKey,
        reason,
        params.actor?.sub ?? null,
        actorName,
      ],
    );
    await this.audit.log(
      {
        user: params.actor,
        userName: actorName,
        module: 'INVENTORY',
        action: 'STOCK_OPENING_UPDATED',
        entityType: 'InventoryStock',
        entityId: sellableKey,
        details: `Opening stock updated (${previousStock} -> ${quantity})`,
        beforeData: { currentStock: previousStock },
        afterData: { currentStock: quantity },
        correlationId: params.correlationId,
      },
      manager,
    );
  }

  async getDashboardInventorySummary(): Promise<DashboardInventorySummary> {
    const rows = await this.db.query(
      `SELECT
         CASE
           WHEN p.has_variants THEN 'VARIANT:' || v.id
           ELSE 'PRODUCT:' || p.id
         END AS sellable_key,
         p.name,
         v.size,
         v.weight,
         v.color,
         v.packaging_qty,
         COALESCE(v.sku, p.sku) AS sku,
         COALESCE(i.current_stock, 0) AS current_stock,
         p.min_stock AS min_stock,
         p.unit
       FROM products p
       LEFT JOIN product_variants v
         ON v.product_id = p.id AND p.has_variants = true AND v.status = 'ACTIVE'
       LEFT JOIN inventory_stock i
         ON i.sellable_key = CASE
           WHEN p.has_variants THEN 'VARIANT:' || v.id
           ELSE 'PRODUCT:' || p.id
         END
       WHERE p.status = 'ACTIVE'
         AND (p.has_variants = false OR v.id IS NOT NULL)
       ORDER BY p.name ASC`,
    );

    const items = rows.map((r: Row) => {
      const variantLabel = [r.size, r.weight, r.color, r.packaging_qty].filter(Boolean).join(' / ');
      return {
        sellableKey: String(r.sellable_key),
        name: variantLabel ? `${r.name} (${variantLabel})` : String(r.name),
        sku: String(r.sku),
        availableStock: Number(r.current_stock),
        minStock: Number(r.min_stock),
        unit: String(r.unit),
      };
    });

    type SummaryItem = (typeof items)[number];

    return {
      available: true,
      totalProducts: items.length,
      totalStockQty: Number(items.reduce((sum: number, item: SummaryItem) => sum + item.availableStock, 0).toFixed(3)),
      lowStockCount: items.filter((item: SummaryItem) => item.availableStock > 0 && item.availableStock <= item.minStock).length,
      outOfStockCount: items.filter((item: SummaryItem) => item.availableStock === 0).length,
      lowStockItems: items.filter((item: SummaryItem) => item.availableStock <= item.minStock).slice(0, 20),
    };
  }

  async list(q: InventoryQueryDto = {}) {
    const page = Math.max(1, Number(q.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(q.limit ?? 50)));
    const values: unknown[] = [];
    const where: string[] = [`(p.has_variants = false OR i.variant_id IS NOT NULL)`];

    if (q.sellableKey) {
      values.push(resolveCanonicalSellableKey(q.sellableKey));
      where.push(`i.sellable_key = $${values.length}`);
    }
    if (q.lowStock === 'true' || q.mode === 'LOW') {
      where.push(`p.status = 'ACTIVE' AND i.current_stock > 0 AND i.current_stock <= p.min_stock`);
    }
    if (q.outOfStock === 'true' || q.mode === 'OUT') {
      where.push(`p.status = 'ACTIVE' AND i.current_stock = 0`);
    }
    if (q.mode === 'DAMAGED') {
      where.push(`i.damaged_stock > 0`);
    }
    if (q.mode === 'EXPIRED') {
      const settingsRows = await this.db.query(`SELECT expiry_alert_days FROM store_settings WHERE id = 'DEFAULT' LIMIT 1`);
      const alertDays = Number(settingsRows[0]?.expiry_alert_days ?? 15);
      values.push(alertDays);
      where.push(
        `(i.expired_stock > 0 OR (p.expiry_tracking = true AND p.expiry_date IS NOT NULL AND p.expiry_date <= (CURRENT_DATE + ($${values.length}::int * INTERVAL '1 day'))::date))`,
      );
    }
    if (q.search?.trim()) {
      values.push(`%${q.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(p.name) LIKE $${values.length} OR LOWER(COALESCE(v.sku, p.sku)) LIKE $${values.length} OR LOWER(COALESCE(v.barcode, p.barcode)) LIKE $${values.length})`,
      );
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRows = await this.db.query(
      `SELECT COUNT(*)::int AS count
       FROM inventory_stock i
       INNER JOIN products p ON p.id = i.product_id
       LEFT JOIN product_variants v ON v.id = i.variant_id
       ${clause}`,
      values,
    );

    values.push(limit, (page - 1) * limit);
    const rows = await this.db.query(
      `SELECT
         i.sellable_key, i.product_id, i.variant_id, i.current_stock, i.damaged_stock, i.expired_stock, i.updated_at,
         p.name, p.category_id, p.brand_id, p.hsn_code, p.gst_rate, p.unit, p.image_url,
         p.expiry_tracking, p.expiry_date, p.status AS p_status,
         p.sku AS p_sku, p.barcode AS p_barcode, p.barcode_type AS p_barcode_type,
         p.purchase_price AS p_purchase_price, p.selling_price AS p_selling_price, p.mrp AS p_mrp, p.min_stock AS p_min_stock,
         v.sku AS v_sku, v.barcode AS v_barcode, v.barcode_type AS v_barcode_type,
         v.size, v.weight, v.individual_weight, v.color, v.packaging_qty, v.status AS v_status,
         v.gst_rate AS v_gst_rate, v.purchase_price AS v_purchase_price,
         v.selling_price AS v_selling_price, v.mrp AS v_mrp, v.min_stock AS v_min_stock,
         c.name AS category_name, b.name AS brand_name
       FROM inventory_stock i
       INNER JOIN products p ON p.id = i.product_id
       INNER JOIN categories c ON c.id = p.category_id
       INNER JOIN brands b ON b.id = p.brand_id
       LEFT JOIN product_variants v ON v.id = i.variant_id
       ${clause}
       ORDER BY p.name ASC, v.sku ASC NULLS FIRST
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );

    const items = rows.map((r: Row) => {
      const hasVar = Boolean(r.variant_id);
      const variantLabel = hasVar
        ? [r.size, r.weight, r.color, r.packaging_qty].filter(Boolean).join(' / ') || String(r.v_sku)
        : undefined;
      return {
        key: String(r.sellable_key),
        sellableKey: String(r.sellable_key),
        productId: String(r.product_id),
        variantId: r.variant_id ? String(r.variant_id) : undefined,
        name: String(r.name),
        variantLabel,
        categoryId: String(r.category_id),
        categoryName: String(r.category_name),
        brandId: String(r.brand_id),
        brandName: String(r.brand_name),
        hsnCode: String(r.hsn_code),
        sku: String(hasVar ? r.v_sku : r.p_sku),
        barcode: String(hasVar ? r.v_barcode : r.p_barcode),
        barcodeType: String(hasVar ? r.v_barcode_type : r.p_barcode_type),
        purchasePrice: Number(hasVar ? r.v_purchase_price : r.p_purchase_price),
        sellingPrice: Number(hasVar ? r.v_selling_price : r.p_selling_price),
        mrp: Number(hasVar ? r.v_mrp : r.p_mrp),
        gstRate: Number(r.gst_rate),
        unit: String(r.unit),
        currentStock: Number(r.current_stock),
        damagedStock: Number(r.damaged_stock),
        expiredStock: Number(r.expired_stock),
        minStock: Number(r.p_min_stock),
        imageUrl: r.image_url ?? undefined,
        status: r.p_status === 'INACTIVE' ? 'INACTIVE' : hasVar ? r.v_status : r.p_status,
        expiryTracking: Boolean(r.expiry_tracking),
        expiryDate: r.expiry_date ? String(r.expiry_date).slice(0, 10) : undefined,
      };
    });

    return {
      items,
      page,
      limit,
      total: Number(countRows[0]?.count ?? 0),
    };
  }

  async movements(q: MovementQueryDto = {}) {
    const page = Math.max(1, Number(q.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(q.limit ?? 100)));
    const values: unknown[] = [];
    const where: string[] = [];

    if (q.sellableKey) {
      values.push(resolveCanonicalSellableKey(q.sellableKey));
      where.push(`sm.sellable_key = $${values.length}`);
    }
    if (q.movementType && q.movementType !== 'ALL') {
      values.push(q.movementType);
      where.push(`sm.movement_type = $${values.length}`);
    }
    if (q.fromDate) {
      values.push(q.fromDate);
      where.push(`sm.created_at::date >= $${values.length}::date`);
    }
    if (q.toDate) {
      values.push(q.toDate);
      where.push(`sm.created_at::date <= $${values.length}::date`);
    }
    if (q.search?.trim()) {
      values.push(`%${q.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(p.name) LIKE $${values.length} OR LOWER(COALESCE(v.sku, p.sku)) LIKE $${values.length} OR LOWER(sm.reference) LIKE $${values.length})`,
      );
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const countRows = await this.db.query(
      `SELECT COUNT(*)::int AS count
       FROM stock_movements sm
       INNER JOIN products p ON p.id = sm.product_id
       LEFT JOIN product_variants v ON v.id = sm.variant_id
       ${clause}`,
      values,
    );

    values.push(limit, (page - 1) * limit);
    const rows = await this.db.query(
      `SELECT sm.*, p.name AS product_name, COALESCE(v.sku, p.sku) AS sku
       FROM stock_movements sm
       INNER JOIN products p ON p.id = sm.product_id
       LEFT JOIN product_variants v ON v.id = sm.variant_id
       ${clause}
       ORDER BY sm.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );

    return {
      items: rows.map((m: Row) => ({
        id: String(m.id),
        sellableKey: String(m.sellable_key),
        productId: String(m.product_id),
        variantId: m.variant_id ? String(m.variant_id) : undefined,
        productName: String(m.product_name ?? ''),
        sku: String(m.sku ?? ''),
        movementType: String(m.movement_type),
        previousStock: Number(m.previous_stock),
        addedQty: Number(m.added_qty),
        reducedQty: Number(m.reduced_qty),
        currentStock: Number(m.current_stock),
        reference: String(m.reference),
        reason: m.reason ?? undefined,
        userId: m.user_id ? String(m.user_id) : '',
        userName: String(m.user_name || 'System'),
        createdAt: new Date(m.created_at).toISOString(),
      })),
      page,
      limit,
      total: Number(countRows[0]?.count ?? 0),
    };
  }

  async adjust(dto: StockAdjustmentDto, actor: JwtPayload, correlationId?: string) {
    const qty = Number(dto.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new BadRequestException('Adjustment quantity must be positive');
    }

    const canonicalKey = resolveCanonicalSellableKey(dto.sellableKey);

    return this.db.transaction(async (m) => {
      const rows = await m.query(
        'SELECT * FROM inventory_stock WHERE sellable_key = $1 FOR UPDATE',
        [canonicalKey],
      );
      const stockRow = rows[0];
      if (!stockRow) {
        throw new NotFoundException(`Stock record not found for ${dto.sellableKey}`);
      }

      const prev = Number(stockRow.current_stock);
      let next = prev;
      let addedQty = 0;
      let reducedQty = 0;
      let damagedDelta = 0;
      let expiredDelta = 0;
      let movementType = 'MANUAL_ADJUSTMENT';

      if (dto.adjustmentType === 'ADD') {
        next = prev + qty;
        addedQty = qty;
        movementType = 'MANUAL_ADJUSTMENT';
      } else if (dto.adjustmentType === 'REDUCE') {
        next = prev - qty;
        reducedQty = qty;
        movementType = 'MANUAL_ADJUSTMENT';
      } else if (dto.adjustmentType === 'DAMAGED') {
        next = prev - qty;
        reducedQty = qty;
        damagedDelta = qty;
        movementType = 'DAMAGED_ENTRY';
      } else if (dto.adjustmentType === 'EXPIRED') {
        next = prev - qty;
        reducedQty = qty;
        expiredDelta = qty;
        movementType = 'EXPIRED_ENTRY';
      }

      if (next < 0) {
        throw new BadRequestException(
          `Insufficient sellable stock (available: ${prev}, requested deduction: ${qty})`,
        );
      }

      const actorName = await this.lookupUserName(m, actor.sub);
      const id = `MOV-${randomUUID()}`;
      const reference = dto.reference?.trim() || `ADJ-${Date.now().toString(36).toUpperCase()}`;

      await m.query(
        `UPDATE inventory_stock
         SET current_stock = $1,
             damaged_stock = damaged_stock + $2,
             expired_stock = expired_stock + $3,
             updated_at = now()
         WHERE sellable_key = $4`,
        [next, damagedDelta, expiredDelta, canonicalKey],
      );

      const movRows = await m.query(
        `INSERT INTO stock_movements (
           id, sellable_key, product_id, variant_id, movement_type, previous_stock,
           added_qty, reduced_qty, current_stock, reference, reason, user_id, user_name
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [
          id,
          canonicalKey,
          stockRow.product_id,
          stockRow.variant_id,
          movementType,
          prev,
          addedQty,
          reducedQty,
          next,
          reference,
          dto.reason.trim(),
          actor.sub,
          actorName,
        ],
      );

      await this.audit.log(
        {
          user: actor,
          userName: actorName,
          module: 'INVENTORY',
          action: `STOCK_${dto.adjustmentType}`,
          entityType: 'InventoryStock',
          entityId: canonicalKey,
          details: `Stock adjustment (${dto.adjustmentType}) qty=${qty} (${prev} -> ${next}): ${dto.reason.trim()}`,
          beforeData: {
            currentStock: prev,
            damagedStock: Number(stockRow.damaged_stock),
            expiredStock: Number(stockRow.expired_stock),
          },
          afterData: {
            currentStock: next,
            damagedDelta,
            expiredDelta,
          },
          correlationId,
        },
        m,
      );

      return {
        id,
        sellableKey: canonicalKey,
        movementType,
        previousStock: prev,
        addedQty,
        reducedQty,
        currentStock: next,
        reference,
        reason: dto.reason.trim(),
        createdAt: new Date(movRows[0].created_at).toISOString(),
      };
    });
  }

  async deductSaleStock(params: {
    saleId: string;
    invoiceNumber: string;
    items: Array<{ sellableKey: string; productId: string; variantId?: string | null; quantity: number }>;
    userId: string;
    manager?: unknown;
  }): Promise<InventoryMutationResult> {
    return this.applyStockChanges({
      items: params.items,
      movementType: 'SALE',
      referenceId: params.saleId,
      referenceLabel: params.invoiceNumber,
      reason: `POS Sale ${params.invoiceNumber}`,
      userId: params.userId,
      direction: 'DEDUCT',
      manager: params.manager as EntityManager | undefined,
    });
  }

  async restoreCancelledSaleStock(params: {
    saleId: string;
    invoiceNumber: string;
    items: Array<{ sellableKey: string; productId: string; variantId?: string | null; quantity: number }>;
    userId: string;
    reason: string;
    manager?: unknown;
  }): Promise<InventoryMutationResult> {
    return this.applyStockChanges({
      items: params.items,
      movementType: 'SALE_CANCEL',
      referenceId: params.saleId,
      referenceLabel: params.invoiceNumber,
      reason: params.reason,
      userId: params.userId,
      direction: 'ADD',
      manager: params.manager as EntityManager | undefined,
    });
  }

  async processReturnStock(params: {
    returnId: string;
    returnNumber: string;
    items: Array<{
      sellableKey: string;
      productId: string;
      variantId?: string | null;
      quantity: number;
      condition: 'SELLABLE' | 'DAMAGED';
    }>;
    userId: string;
    manager?: unknown;
  }): Promise<InventoryMutationResult> {
    return this.runWithManager(params.manager as EntityManager | undefined, async (m) => {
      const userName = await this.lookupUserName(m, params.userId);
      const sorted = [...params.items].sort((a, b) =>
        a.sellableKey.localeCompare(b.sellableKey),
      );

      for (const item of sorted) {
        const canonicalKey = resolveCanonicalSellableKey(
          item.sellableKey,
          item.productId,
          item.variantId,
        );
        const condition = item.condition === 'DAMAGED' ? 'DAMAGED' : 'SELLABLE';
        const movType = condition === 'DAMAGED' ? 'RETURN_DAMAGED' : 'RETURN';
        const idemKey = `${movType}:${params.returnId}:${canonicalKey}`;

        const existingMov = await m.query(
          'SELECT id FROM stock_movements WHERE idempotency_key = $1 LIMIT 1',
          [idemKey],
        );
        if (existingMov[0]) continue;

        const rows = await m.query(
          'SELECT * FROM inventory_stock WHERE sellable_key = $1 FOR UPDATE',
          [canonicalKey],
        );
        if (!rows[0]) {
          throw new BadRequestException(`Stock record missing for ${canonicalKey}`);
        }

        const prev = Number(rows[0].current_stock);
        const qty = Number(item.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new BadRequestException('Return stock quantity must be positive');
        }

        if (condition === 'SELLABLE') {
          const next = prev + qty;
          await m.query(
            'UPDATE inventory_stock SET current_stock = $1, updated_at = now() WHERE sellable_key = $2',
            [next, canonicalKey],
          );
          await m.query(
            `INSERT INTO stock_movements (
               id, sellable_key, product_id, variant_id, movement_type, previous_stock,
               added_qty, reduced_qty, current_stock, reference, reason, user_id, user_name, idempotency_key
             ) VALUES ($1,$2,$3,$4,'RETURN',$5,$6,0,$7,$8,'Sellable customer return',$9,$10,$11)`,
            [
              `MOV-${randomUUID()}`,
              canonicalKey,
              item.productId,
              item.variantId ?? null,
              prev,
              qty,
              next,
              params.returnNumber,
              params.userId,
              userName,
              idemKey,
            ],
          );
        } else {
          await m.query(
            'UPDATE inventory_stock SET damaged_stock = damaged_stock + $1, updated_at = now() WHERE sellable_key = $2',
            [qty, canonicalKey],
          );
          await m.query(
            `INSERT INTO stock_movements (
               id, sellable_key, product_id, variant_id, movement_type, previous_stock,
               added_qty, reduced_qty, current_stock, reference, reason, user_id, user_name, idempotency_key
             ) VALUES ($1,$2,$3,$4,'RETURN_DAMAGED',$5,0,0,$5,$6,'Damaged customer return (isolated from sellable stock)',$7,$8,$9)`,
            [
              `MOV-${randomUUID()}`,
              canonicalKey,
              item.productId,
              item.variantId ?? null,
              prev,
              params.returnNumber,
              params.userId,
              userName,
              idemKey,
            ],
          );
        }
      }

      return { applied: true, status: 'APPLIED' };
    });
  }

  async receivePurchaseStock(params: {
    purchaseId: string;
    purchaseNumber: string;
    items: Array<{ sellableKey: string; productId: string; variantId?: string | null; quantity: number }>;
    userId: string;
    manager?: EntityManager;
  }): Promise<InventoryMutationResult> {
    return this.applyStockChanges({
      items: params.items,
      movementType: 'PURCHASE',
      referenceId: params.purchaseId,
      referenceLabel: params.purchaseNumber,
      reason: `Purchase receipt ${params.purchaseNumber}`,
      userId: params.userId,
      direction: 'ADD',
      manager: params.manager,
    });
  }

  private async applyStockChanges(params: {
    items: StockChangeItem[];
    movementType: string;
    referenceId: string;
    referenceLabel: string;
    reason?: string;
    userId: string;
    direction: 'ADD' | 'DEDUCT';
    manager?: EntityManager;
  }): Promise<InventoryMutationResult> {
    return this.runWithManager(params.manager, async (m) => {
      const userName = await this.lookupUserName(m, params.userId);
      const aggregated = new Map<string, StockChangeItem>();
      for (const item of params.items) {
        const canonicalKey = resolveCanonicalSellableKey(
          item.sellableKey,
          item.productId,
          item.variantId,
        );
        const existing = aggregated.get(canonicalKey);
        if (existing) {
          existing.quantity += Number(item.quantity);
        } else {
          aggregated.set(canonicalKey, {
            ...item,
            sellableKey: canonicalKey,
            quantity: Number(item.quantity),
          });
        }
      }

      const sorted = Array.from(aggregated.values()).sort((a, b) =>
        a.sellableKey.localeCompare(b.sellableKey),
      );

      for (const item of sorted) {
        const idemKey = `${params.movementType}:${params.referenceId}:${item.sellableKey}`;
        const existingMov = await m.query(
          'SELECT id FROM stock_movements WHERE idempotency_key = $1 LIMIT 1',
          [idemKey],
        );
        if (existingMov[0]) continue;

        const stockRows = await m.query(
          'SELECT * FROM inventory_stock WHERE sellable_key = $1 FOR UPDATE',
          [item.sellableKey],
        );
        if (!stockRows[0]) {
          throw new BadRequestException(`Stock record missing for ${item.sellableKey}`);
        }

        const prev = Number(stockRows[0].current_stock);
        const qty = Number(item.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new BadRequestException(`Invalid stock quantity for ${item.sellableKey}`);
        }

        const next = params.direction === 'ADD' ? prev + qty : prev - qty;
        if (next < 0) {
          throw new BadRequestException(
            `Insufficient stock for ${item.sellableKey} (available: ${prev}, requested: ${qty})`,
          );
        }

        await m.query(
          'UPDATE inventory_stock SET current_stock = $1, updated_at = now() WHERE sellable_key = $2',
          [next, item.sellableKey],
        );

        await m.query(
          `INSERT INTO stock_movements (
             id, sellable_key, product_id, variant_id, movement_type, previous_stock,
             added_qty, reduced_qty, current_stock, reference, reason, user_id, user_name, idempotency_key
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [
            `MOV-${randomUUID()}`,
            item.sellableKey,
            item.productId,
            item.variantId ?? null,
            params.movementType,
            prev,
            params.direction === 'ADD' ? qty : 0,
            params.direction === 'DEDUCT' ? qty : 0,
            next,
            params.referenceLabel,
            params.reason ?? null,
            params.userId,
            userName,
            idemKey,
          ],
        );
      }

      return { applied: true, status: 'APPLIED' };
    });
  }

  private async lookupUserName(exec: EntityManager, userId: string): Promise<string> {
    if (!userId) return 'System';
    const rows = await exec.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [userId]);
    return String(rows[0]?.name ?? 'Staff');
  }
}

import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { JwtPayload } from '../auth/auth.types';
import { GstCalculatorService } from '../common/gst-calculator.service';
import { extractFirstRow, fromPaise } from '../common/money.util';
import {
  INVENTORY_PORT,
  PRODUCT_CATALOG_PORT,
} from '../integration/member1/member1.ports';
import type {
  InventoryPort,
  ProductCatalogPort,
} from '../integration/member1/member1.ports';
import { SettingsService } from '../settings/settings.service';
import { CreateHeldBillDto, PosCalculateDto } from './dto/pos.dto';

@Injectable()
export class PosService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly gstCalculator: GstCalculatorService,
    private readonly settingsService: SettingsService,
    private readonly audit: AuditService,
    @Inject(PRODUCT_CATALOG_PORT) private readonly productCatalog: ProductCatalogPort,
    @Inject(INVENTORY_PORT) private readonly inventory: InventoryPort,
  ) {}

  getIntegrationStatus() {
    return {
      productCatalogAvailable: this.productCatalog.isAvailable(),
      inventoryAvailable: this.inventory.isAvailable(),
      pendingDependencies: [
        ...(!this.productCatalog.isAvailable()
          ? ['Member 1 Product & Barcode Catalog (ProductCatalogPort)']
          : []),
        ...(!this.inventory.isAvailable()
          ? ['Member 1 Inventory & Stock Deduction (InventoryPort)']
          : []),
      ],
    };
  }

  async searchCatalog(query: { search?: string; categoryId?: string; limit?: number }) {
    return this.productCatalog.searchProducts(query);
  }

  async resolveBarcode(barcode: string) {
    const clean = barcode.trim();
    if (!clean) throw new BadRequestException('Barcode value is required');
    const product = await this.productCatalog.resolveBarcode(clean);
    if (!product) {
      throw new NotFoundException(`No product found for barcode "${clean}"`);
    }
    if (!product.isActive) {
      throw new BadRequestException(`Product "${product.name}" is inactive`);
    }
    return product;
  }

  async calculateCart(dto: PosCalculateDto, actor: JwtPayload) {
    const keys = Array.from(new Set(dto.items.map((i) => i.sellableKey)));
    const catalogMap = await this.productCatalog.getSellableItems(keys);
    const settings = await this.settingsService.getSettings();

    let isInterState = Boolean(dto.isInterState);
    if (dto.customerId) {
      const rows = await this.dataSource.query(
        'SELECT gstin FROM customers WHERE id = $1 LIMIT 1',
        [dto.customerId],
      );
      if (rows[0]?.gstin) {
        isInterState = String(rows[0].gstin).slice(0, 2) !== settings.storeStateCode;
      }
    }

    const lineInputs = dto.items.map((item) => {
      const product = catalogMap.get(item.sellableKey);
      if (!product) throw new NotFoundException(`Product "${item.sellableKey}" not found`);
      if (!product.isActive) throw new BadRequestException(`Product "${product.name}" is inactive`);
      return {
        sellableKey: product.sellableKey,
        productId: product.productId,
        variantId: product.variantId ?? null,
        productName: product.name,
        variantLabel: product.variantLabel ?? null,
        sku: product.sku,
        barcode: product.barcode,
        hsnCode: product.hsnCode,
        unit: product.unit,
        quantity: item.quantity,
        unitPrice: product.sellingPrice,
        purchasePrice: product.purchasePrice,
        gstRate: product.gstRate,
        discountType: item.discountType ?? 'FLAT',
        discountValue: item.discountValue ?? 0,
      };
    });

    const totals = this.gstCalculator.calculateSale({
      items: lineInputs,
      billDiscountType: dto.billDiscountType ?? 'FLAT',
      billDiscountValue: dto.billDiscountValue ?? 0,
      isInterState,
      maxBillDiscountPercent: settings.cashierMaxDiscountPercent,
      allowRestrictedDiscounts: actor.permissions.includes('pos.discount_restricted'),
    });

    return {
      isInterState,
      grossSubtotal: fromPaise(totals.grossSubtotalPaise),
      itemDiscountsTotal: fromPaise(totals.itemDiscountsTotalPaise),
      billDiscountAmount: fromPaise(totals.billDiscountAmountPaise),
      totalDiscount: fromPaise(totals.totalDiscountPaise),
      taxableTotal: fromPaise(totals.taxableTotalPaise),
      cgstTotal: fromPaise(totals.cgstTotalPaise),
      sgstTotal: fromPaise(totals.sgstTotalPaise),
      igstTotal: fromPaise(totals.igstTotalPaise),
      gstTotal: fromPaise(totals.gstTotalPaise),
      roundOff: fromPaise(totals.roundOffPaise),
      grandTotal: fromPaise(totals.grandTotalPaise),
      lines: totals.lines.map((l) => ({
        sellableKey: l.sellableKey,
        productId: l.productId,
        variantId: l.variantId ?? undefined,
        name: l.productName,
        variantLabel: l.variantLabel ?? undefined,
        sku: l.sku,
        hsnCode: l.hsnCode,
        unit: l.unit,
        quantity: l.quantity,
        unitPrice: fromPaise(l.unitPricePaise),
        itemDiscountAmount: fromPaise(l.itemDiscountPaise),
        billDiscountShare: fromPaise(l.billDiscountSharePaise),
        taxableAmount: fromPaise(l.taxablePaise),
        gstRate: l.gstRate,
        cgstAmount: fromPaise(l.cgstPaise),
        sgstAmount: fromPaise(l.sgstPaise),
        igstAmount: fromPaise(l.igstPaise),
        lineTotal: fromPaise(l.lineTotalPaise),
      })),
    };
  }

  async listHeldBills() {
    const rows = await this.dataSource.query(
      `SELECT * FROM held_bills WHERE status = 'HELD' ORDER BY held_at DESC`,
    );
    return rows.map((r: Record<string, any>) => this.toHeldBill(r));
  }

  async createHeldBill(dto: CreateHeldBillDto, actor: JwtPayload, correlationId?: string) {
    const id = `HLD-${randomUUID()}`;
    const userRows = await this.dataSource.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
    const heldByName = String(userRows[0]?.name ?? actor.email);

    let customerName = 'Walk-in Customer';
    if (dto.customerId) {
      const custRows = await this.dataSource.query('SELECT name FROM customers WHERE id = $1 LIMIT 1', [dto.customerId]);
      if (!custRows[0]) throw new NotFoundException('Customer not found');
      customerName = custRows[0].name;
    }

    const label = dto.label?.trim() || `Hold ${new Date().toISOString().slice(11, 16)} (${customerName})`;
    const rows = await this.dataSource.query(
      `INSERT INTO held_bills (
         id, label, customer_id, customer_name, items, bill_discount_type,
         bill_discount_value, is_inter_state, notes, held_by, held_by_name, status
       ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,'HELD') RETURNING *`,
      [
        id,
        label,
        dto.customerId ?? null,
        customerName,
        JSON.stringify(dto.items),
        dto.billDiscountType ?? 'FLAT',
        dto.billDiscountValue ?? 0,
        Boolean(dto.isInterState),
        dto.notes?.trim() || null,
        actor.sub,
        heldByName,
      ],
    );

    const created = this.toHeldBill(rows[0]);
    await this.audit.log({
      user: actor,
      userName: heldByName,
      module: 'POS',
      action: 'BILL_HELD',
      entityType: 'HeldBill',
      entityId: id,
      details: `Held POS bill "${label}" with ${dto.items.length} line(s)`,
      correlationId,
    });
    return created;
  }

  async resumeHeldBill(id: string, actor: JwtPayload, correlationId?: string) {
    const rows = await this.dataSource.query(
      `UPDATE held_bills SET status = 'RESUMED', updated_at = now()
       WHERE id = $1 AND status = 'HELD' RETURNING *`,
      [id],
    );
    const row = extractFirstRow(rows);
    if (!row) throw new NotFoundException('Held bill not found or already resumed/discarded');
    const resumed = this.toHeldBill(row);
    await this.audit.log({
      user: actor,
      module: 'POS',
      action: 'BILL_RESUMED',
      entityType: 'HeldBill',
      entityId: id,
      details: `Resumed held bill "${resumed.label}"`,
      correlationId,
    });
    return resumed;
  }

  async discardHeldBill(id: string, actor: JwtPayload, correlationId?: string) {
    const rows = await this.dataSource.query(
      `UPDATE held_bills SET status = 'DISCARDED', updated_at = now()
       WHERE id = $1 AND status = 'HELD' RETURNING *`,
      [id],
    );
    const row = extractFirstRow(rows);
    if (!row) throw new NotFoundException('Held bill not found');
    await this.audit.log({
      user: actor,
      module: 'POS',
      action: 'BILL_DISCARDED',
      entityType: 'HeldBill',
      entityId: id,
      details: `Discarded held bill "${row.label}"`,
      correlationId,
    });
    return { id, status: 'DISCARDED' };
  }

  private toHeldBill(row: Record<string, any>) {
    return {
      id: String(row.id),
      label: row.label,
      customerId: row.customer_id ?? undefined,
      customerName: row.customer_name,
      items: Array.isArray(row.items) ? row.items : [],
      billDiscountType: row.bill_discount_type,
      billDiscountValue: Number(row.bill_discount_value),
      isInterState: Boolean(row.is_inter_state),
      notes: row.notes ?? undefined,
      heldBy: row.held_by_name,
      heldById: row.held_by,
      status: row.status,
      heldAt: new Date(row.held_at).toISOString(),
    };
  }
}

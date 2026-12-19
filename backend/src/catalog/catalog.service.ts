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
import { formatDateOnly } from '../common/date.util';
import {
  extractFirstRow,
  resolveCanonicalSellableKey,
} from '../common/money.util';
import {
  CatalogProductItem,
  ProductCatalogPort,
} from '../integration/member1/member1.ports';
import { InventoryService } from '../inventory/inventory.service';
import {
  AssignBarcodeDto,
  BulkPriceUpdateDto,
  CreateBarcodePrintJobDto,
  ImportProductsDto,
  ProductDto,
  UpdateProductDto,
  VariantDto,
} from './catalog.dto';

type Row = Record<string, any>;
const id = (prefix: string) => `${prefix}-${randomUUID()}`;
const text = (value: unknown, fallback = '') => String(value ?? fallback).trim();

function money(value: unknown): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n < 0) {
    throw new BadRequestException('Numeric value must be non-negative');
  }
  return Math.round(n * 100) / 100;
}

@Injectable()
export class CatalogService implements ProductCatalogPort {
  constructor(
    private readonly db: DataSource,
    private readonly inventory: InventoryService,
    private readonly audit: AuditService,
  ) {}

  isAvailable() {
    return true;
  }

  private generateInternalBarcode(): string {
    const suffix = String(Math.floor(10000000 + Math.random() * 89999999));
    return `DZ${suffix}`;
  }

  private generateProductSku(brandName: string, productName: string): string {
    const prefix = (value: string) =>
      value.normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 3)
        .toUpperCase() || 'PRD';
    return `${prefix(brandName)}-${prefix(productName)}-001`;
  }

  private normalizeProductUnit(unit: unknown): string {
    const value = String(unit ?? '').trim().toLowerCase();
    if (value === 'kg' || value.includes('kilogram')) return 'kg';
    if (value === 'g' || value === 'gram' || value.includes('gram')) return 'g';
    if (value === 'bundle') return 'Bundle';
    return String(unit ?? '').trim();
  }

  private storedWeightUnit(unit: unknown): string | null {
    const normalized = this.normalizeProductUnit(unit);
    return normalized || null;
  }

  private validateVariantInput(variant: {
    sku?: string;
    individualWeight?: number;
    gstRate?: number;
    minStock?: number;
    sellingPrice: number;
    mrp: number;
  }): void {
    if (!Number.isFinite(Number(variant.individualWeight)) || Number(variant.individualWeight) <= 0) {
      throw new BadRequestException(`Individual weight or quantity must be greater than zero for variant ${variant.sku ?? ''}`);
    }
    if (variant.gstRate !== undefined &&
      (!Number.isFinite(Number(variant.gstRate)) || Number(variant.gstRate) < 0 || Number(variant.gstRate) > 100)) {
      throw new BadRequestException(`GST rate is invalid for variant ${variant.sku ?? ''}`);
    }
    if (variant.minStock !== undefined &&
      (!Number.isFinite(Number(variant.minStock)) || Number(variant.minStock) < 0)) {
      throw new BadRequestException(`Minimum stock cannot be negative for variant ${variant.sku ?? ''}`);
    }
    if (variant.mrp < variant.sellingPrice) {
      throw new BadRequestException(`MRP cannot be less than Selling Price for variant ${variant.sku ?? ''}`);
    }
  }

  private formatVariantWeight(value: unknown, unit: unknown): string | undefined {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return undefined;
    const weightUnit = this.normalizeProductUnit(unit);
    if (weightUnit === 'kg') return `${amount}kg`;
    if (weightUnit === 'g') return `${amount}g`;
    if (weightUnit === 'Bundle') return `${amount} per bundle`;
    return `${amount}${weightUnit}`;
  }

  private formatVariantName(variant: {
    sku: string;
    size?: string;
    weight?: string;
    individualWeight?: number;
    unit?: string;
    weightUnit?: string;
    color?: string;
    packagingQty?: string;
  }): string {
    const weight =
      variant.weight?.trim() ||
      this.formatVariantWeight(variant.individualWeight, variant.weightUnit ?? variant.unit);
    return (
      [
        variant.size?.trim(),
        weight,
        variant.color?.trim(),
        variant.packagingQty?.trim(),
      ]
        .filter(Boolean)
        .join(' / ') || variant.sku
    );
  }

  private async ensureUniqueSkuAndBarcode(
    exec: DataSource | EntityManager,
    sku: string,
    barcode: string,
    excludeProductId?: string,
    excludeVariantId?: string,
  ) {
    await exec.query('SELECT pg_advisory_xact_lock($1, $2)', [782341, 51001]);
    const prodDup = await exec.query(
      `SELECT id, sku, barcode FROM products
       WHERE (LOWER(sku) = LOWER($1) OR LOWER(barcode) = LOWER($2))
         AND ($3::varchar IS NULL OR id <> $3)
       LIMIT 1`,
      [sku, barcode, excludeProductId ?? null],
    );
    if (prodDup[0]) {
      if (String(prodDup[0].sku).toLowerCase() === sku.toLowerCase()) {
        throw new ConflictException(`SKU "${sku}" is already in use`);
      }
      throw new ConflictException(`Barcode "${barcode}" is already assigned`);
    }

    const varDup = await exec.query(
      `SELECT id, sku, barcode FROM product_variants
       WHERE (LOWER(sku) = LOWER($1) OR LOWER(barcode) = LOWER($2))
         AND ($3::varchar IS NULL OR id <> $3)
       LIMIT 1`,
      [sku, barcode, excludeVariantId ?? null],
    );
    if (varDup[0]) {
      if (String(varDup[0].sku).toLowerCase() === sku.toLowerCase()) {
        throw new ConflictException(`Variant SKU "${sku}" is already in use`);
      }
      throw new ConflictException(`Barcode "${barcode}" is already assigned`);
    }
  }

  async searchProducts(query: {
    search?: string;
    categoryId?: string;
    limit?: number;
  }): Promise<CatalogProductItem[]> {
    const values: unknown[] = [];
    const where = [
      `p.status = 'ACTIVE'`,
      `(v.id IS NULL OR v.status = 'ACTIVE')`,
      `(p.has_variants = false OR v.id IS NOT NULL)`,
    ];
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(p.name) LIKE $${values.length} OR LOWER(p.sku) LIKE $${values.length} OR LOWER(p.barcode) LIKE $${values.length} OR LOWER(COALESCE(v.sku,'')) LIKE $${values.length} OR LOWER(COALESCE(v.barcode,'')) LIKE $${values.length})`,
      );
    }
    if (query.categoryId) {
      values.push(query.categoryId);
      where.push(`p.category_id = $${values.length}`);
    }
    values.push(Math.min(200, Math.max(1, Number(query.limit ?? 50))));

    const rows = await this.db.query(
      `SELECT
         p.id AS product_id, v.id AS variant_id, p.name, p.hsn_code, p.unit,
         p.individual_weight AS p_individual_weight, p.weight_unit AS p_weight_unit, p.gst_rate,
         p.selling_price AS p_selling, p.purchase_price AS p_purchase, p.mrp AS p_mrp,
         p.sku AS p_sku, p.barcode AS p_barcode, p.status AS p_status,
         c.id AS category_id, c.name AS category_name,
         v.sku AS v_sku, v.barcode AS v_barcode, v.size AS v_size, v.weight AS v_weight,
         v.unit AS v_unit,
         v.individual_weight AS v_individual_weight, v.weight_unit AS v_weight_unit,
         v.gst_rate AS v_gst_rate, v.pack_quantity AS v_pack_quantity,
         v.color AS v_color, v.packaging_qty AS v_packaging_qty,
         v.selling_price AS v_selling, v.purchase_price AS v_purchase, v.mrp AS v_mrp,
         v.status AS v_status, COALESCE(i.current_stock, 0) AS stock
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN product_variants v ON v.product_id = p.id AND v.status = 'ACTIVE'
       LEFT JOIN inventory_stock i ON i.sellable_key = CASE WHEN v.id IS NULL THEN 'PRODUCT:'||p.id ELSE 'VARIANT:'||v.id END
       WHERE ${where.join(' AND ')}
       ORDER BY p.name ASC, v.sku ASC NULLS FIRST
       LIMIT $${values.length}`,
      values,
    );
    return rows.map((r: Row) => this.mapCatalog(r));
  }

  async resolveBarcode(barcode: string): Promise<CatalogProductItem | null> {
    const clean = barcode.trim();
    if (!clean) return null;

    const varRows = await this.db.query(
      `SELECT
         p.id AS product_id, v.id AS variant_id, p.name, p.hsn_code, p.unit,
         p.individual_weight AS p_individual_weight, p.weight_unit AS p_weight_unit, p.gst_rate,
         p.selling_price AS p_selling, p.purchase_price AS p_purchase, p.mrp AS p_mrp,
         p.sku AS p_sku, p.barcode AS p_barcode, p.status AS p_status,
         c.id AS category_id, c.name AS category_name,
         v.sku AS v_sku, v.barcode AS v_barcode, v.size AS v_size, v.weight AS v_weight,
         v.unit AS v_unit,
         v.individual_weight AS v_individual_weight, v.weight_unit AS v_weight_unit,
         v.gst_rate AS v_gst_rate, v.pack_quantity AS v_pack_quantity,
         v.color AS v_color, v.packaging_qty AS v_packaging_qty,
         v.selling_price AS v_selling, v.purchase_price AS v_purchase, v.mrp AS v_mrp,
         v.status AS v_status, COALESCE(i.current_stock, 0) AS stock
       FROM product_variants v
       INNER JOIN products p ON p.id = v.product_id
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory_stock i ON i.sellable_key = 'VARIANT:'||v.id
       WHERE LOWER(v.barcode) = LOWER($1) AND p.has_variants = true
       LIMIT 1`,
      [clean],
    );
    if (varRows[0]) return this.mapCatalog(varRows[0]);

    const prodRows = await this.db.query(
      `SELECT
         p.id AS product_id, NULL::varchar AS variant_id, p.name, p.hsn_code, p.unit,
         p.individual_weight AS p_individual_weight, p.weight_unit AS p_weight_unit, p.gst_rate,
         p.selling_price AS p_selling, p.purchase_price AS p_purchase, p.mrp AS p_mrp,
         p.sku AS p_sku, p.barcode AS p_barcode, p.status AS p_status,
         c.id AS category_id, c.name AS category_name,
         COALESCE(i.current_stock, 0) AS stock
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory_stock i ON i.sellable_key = 'PRODUCT:'||p.id
       WHERE LOWER(p.barcode) = LOWER($1) AND p.has_variants = false
       LIMIT 1`,
      [clean],
    );
    return prodRows[0] ? this.mapCatalog(prodRows[0]) : null;
  }

  async getSellableItem(sellableKey: string): Promise<CatalogProductItem | null> {
    const canonical = resolveCanonicalSellableKey(sellableKey);
    const isVariant = canonical.startsWith('VARIANT:');
    const rawId = canonical.replace(/^VARIANT:/, '').replace(/^PRODUCT:/, '');

    if (isVariant) {
      const rows = await this.db.query(
        `SELECT
           p.id AS product_id, v.id AS variant_id, p.name, p.hsn_code, p.unit,
           p.individual_weight AS p_individual_weight, p.weight_unit AS p_weight_unit, p.gst_rate,
           p.selling_price AS p_selling, p.purchase_price AS p_purchase, p.mrp AS p_mrp,
           p.sku AS p_sku, p.barcode AS p_barcode, p.status AS p_status,
           c.id AS category_id, c.name AS category_name,
           v.sku AS v_sku, v.barcode AS v_barcode, v.size AS v_size, v.weight AS v_weight,
           v.unit AS v_unit,
           v.individual_weight AS v_individual_weight, v.weight_unit AS v_weight_unit,
           v.gst_rate AS v_gst_rate, v.pack_quantity AS v_pack_quantity,
           v.color AS v_color, v.packaging_qty AS v_packaging_qty,
           v.selling_price AS v_selling, v.purchase_price AS v_purchase, v.mrp AS v_mrp,
           v.status AS v_status, COALESCE(i.current_stock, 0) AS stock
         FROM product_variants v
         INNER JOIN products p ON p.id = v.product_id
         INNER JOIN categories c ON c.id = p.category_id
         LEFT JOIN inventory_stock i ON i.sellable_key = 'VARIANT:'||v.id
         WHERE v.id = $1
         LIMIT 1`,
        [rawId],
      );
      return rows[0] ? this.mapCatalog(rows[0]) : null;
    }

    const rows = await this.db.query(
      `SELECT
         p.id AS product_id, NULL::varchar AS variant_id, p.name, p.hsn_code, p.unit,
         p.individual_weight AS p_individual_weight, p.weight_unit AS p_weight_unit, p.gst_rate,
         p.selling_price AS p_selling, p.purchase_price AS p_purchase, p.mrp AS p_mrp,
         p.sku AS p_sku, p.barcode AS p_barcode, p.status AS p_status,
         c.id AS category_id, c.name AS category_name,
         COALESCE(i.current_stock, 0) AS stock
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory_stock i ON i.sellable_key = 'PRODUCT:'||p.id
       WHERE p.id = $1
       LIMIT 1`,
      [rawId],
    );
    return rows[0] ? this.mapCatalog(rows[0]) : null;
  }

  async getSellableItems(keys: string[]): Promise<Map<string, CatalogProductItem>> {
    const map = new Map<string, CatalogProductItem>();
    for (const key of keys) {
      const item = await this.getSellableItem(key);
      if (item) {
        map.set(key, item);
        map.set(item.sellableKey, item);
      }
    }
    return map;
  }

  async listCategories(query: Row = {}) {
    const values: unknown[] = [];
    let clause = '';
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      clause = 'WHERE LOWER(name) LIKE $1';
    }
    const rows = await this.db.query(`SELECT * FROM categories ${clause} ORDER BY name ASC`, values);
    return rows.map((r: Row) => this.toCategory(r));
  }

  async listBrands(query: Row = {}) {
    const values: unknown[] = [];
    let clause = '';
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      clause = 'WHERE LOWER(name) LIKE $1';
    }
    const rows = await this.db.query(`SELECT * FROM brands ${clause} ORDER BY name ASC`, values);
    return rows.map((r: Row) => this.toBrand(r));
  }

  async listProducts(query: Row = {}) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(query.limit ?? 100)));
    const values: unknown[] = [];
    const where = ['1=1'];
    if (query.search?.trim()) {
      values.push(`%${query.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(p.name) LIKE $${values.length} OR LOWER(p.sku) LIKE $${values.length} OR LOWER(p.barcode) LIKE $${values.length})`,
      );
    }
    if (query.categoryId && query.categoryId !== 'ALL') {
      values.push(query.categoryId);
      where.push(`p.category_id = $${values.length}`);
    }
    if (query.brandId && query.brandId !== 'ALL') {
      values.push(query.brandId);
      where.push(`p.brand_id = $${values.length}`);
    }
    if (query.status && query.status !== 'ALL') {
      values.push(query.status);
      where.push(`p.status = $${values.length}`);
    }

    const countRows = await this.db.query(
      `SELECT COUNT(*)::int AS count FROM products p WHERE ${where.join(' AND ')}`,
      values,
    );
    values.push(limit, (page - 1) * limit);
    const rows = await this.db.query(
      `SELECT
         p.*,
         COALESCE(i.current_stock, 0) AS current_stock,
         COALESCE(i.damaged_stock, 0) AS damaged_stock,
         COALESCE(i.expired_stock, 0) AS expired_stock
       FROM products p
       LEFT JOIN inventory_stock i ON i.sellable_key = 'PRODUCT:'||p.id
       WHERE ${where.join(' AND ')}
       ORDER BY p.name ASC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );

    const productIds = rows.map((r: Row) => String(r.id));
    const variantsByProduct = new Map<string, any[]>();
    const unitByProduct = new Map<string, string>(
      rows.map((row: Row) => [String(row.id), String(row.unit)] as [string, string]),
    );
    if (productIds.length > 0) {
      const varRows = await this.db.query(
        `SELECT v.*, COALESCE(i.current_stock, 0) AS current_stock,
                COALESCE(i.damaged_stock, 0) AS damaged_stock,
                COALESCE(i.expired_stock, 0) AS expired_stock
         FROM product_variants v
         LEFT JOIN inventory_stock i ON i.sellable_key = 'VARIANT:'||v.id
         WHERE v.product_id = ANY($1::varchar[])
         ORDER BY v.sku ASC`,
        [productIds],
      );
      for (const vr of varRows) {
        const list = variantsByProduct.get(String(vr.product_id)) ?? [];
        list.push(this.toVariant(vr, unitByProduct.get(String(vr.product_id))));
        variantsByProduct.set(String(vr.product_id), list);
      }
    }

    return {
      items: rows.map((r: Row) => this.toProduct(r, variantsByProduct.get(String(r.id)) ?? [])),
      page,
      limit,
      total: Number(countRows[0]?.count ?? 0),
    };
  }

  async createCategory(body: Row, actor?: JwtPayload, correlationId?: string) {
    try {
      const entityId = id('CAT');
      const rows = await this.db.query(
        `INSERT INTO categories (id, name, description, subcategories, status)
         VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING *`,
        [
          entityId,
          text(body.name),
          body.description?.trim() || null,
          JSON.stringify(body.subcategories ?? []),
          body.status ?? 'ACTIVE',
        ],
      );
      const created = this.toCategory(rows[0]);
      await this.audit.log({
        user: actor,
        module: 'CATALOG',
        action: 'CATEGORY_CREATED',
        entityType: 'Category',
        entityId,
        details: `Created category "${created.name}"`,
        afterData: created,
        correlationId,
      });
      return created;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Category name already exists');
      throw e;
    }
  }

  async updateCategory(entityId: string, body: Row, actor?: JwtPayload, correlationId?: string) {
    const pairs: string[] = [];
    const values: unknown[] = [];
    if (body.name !== undefined) {
      values.push(text(body.name));
      pairs.push(`name = $${values.length}`);
    }
    if (body.description !== undefined) {
      values.push(body.description?.trim() || null);
      pairs.push(`description = $${values.length}`);
    }
    if (body.status !== undefined) {
      values.push(body.status);
      pairs.push(`status = $${values.length}`);
    }
    if (body.subcategories !== undefined) {
      values.push(JSON.stringify(body.subcategories));
      pairs.push(`subcategories = $${values.length}::jsonb`);
    }
    if (!pairs.length) throw new BadRequestException('No fields to update');
    values.push(entityId);
    try {
      const result = await this.db.query(
        `UPDATE categories SET ${pairs.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`,
        values,
      );
      const row = extractFirstRow(result);
      if (!row) throw new NotFoundException('Category not found');
      const updated = this.toCategory(row);
      await this.audit.log({
        user: actor,
        module: 'CATALOG',
        action: 'CATEGORY_UPDATED',
        entityType: 'Category',
        entityId,
        details: `Updated category "${updated.name}"`,
        afterData: updated,
        correlationId,
      });
      return updated;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Category name already exists');
      throw e;
    }
  }

  async createBrand(body: Row, actor?: JwtPayload, correlationId?: string) {
    try {
      const entityId = id('BRD');
      const rows = await this.db.query(
        `INSERT INTO brands (id, name, description, status) VALUES ($1, $2, $3, $4) RETURNING *`,
        [entityId, text(body.name), body.description?.trim() || null, body.status ?? 'ACTIVE'],
      );
      const created = this.toBrand(rows[0]);
      await this.audit.log({
        user: actor,
        module: 'CATALOG',
        action: 'BRAND_CREATED',
        entityType: 'Brand',
        entityId,
        details: `Created brand "${created.name}"`,
        afterData: created,
        correlationId,
      });
      return created;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Brand name already exists');
      throw e;
    }
  }

  async updateBrand(entityId: string, body: Row, actor?: JwtPayload, correlationId?: string) {
    const pairs: string[] = [];
    const values: unknown[] = [];
    if (body.name !== undefined) {
      values.push(text(body.name));
      pairs.push(`name = $${values.length}`);
    }
    if (body.description !== undefined) {
      values.push(body.description?.trim() || null);
      pairs.push(`description = $${values.length}`);
    }
    if (body.status !== undefined) {
      values.push(body.status);
      pairs.push(`status = $${values.length}`);
    }
    if (!pairs.length) throw new BadRequestException('No fields to update');
    values.push(entityId);
    try {
      const result = await this.db.query(
        `UPDATE brands SET ${pairs.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`,
        values,
      );
      const row = extractFirstRow(result);
      if (!row) throw new NotFoundException('Brand not found');
      const updated = this.toBrand(row);
      await this.audit.log({
        user: actor,
        module: 'CATALOG',
        action: 'BRAND_UPDATED',
        entityType: 'Brand',
        entityId,
        details: `Updated brand "${updated.name}"`,
        afterData: updated,
        correlationId,
      });
      return updated;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Brand name already exists');
      throw e;
    }
  }

  async createProduct(dto: ProductDto, actor?: JwtPayload, correlationId?: string) {
    if (dto.hasVariants && (!dto.variants || dto.variants.length === 0)) {
      throw new BadRequestException('At least one variant is required when Has Variants is enabled');
    }
    if (dto.mrp < dto.sellingPrice) {
      throw new BadRequestException('MRP cannot be less than Selling Price');
    }

    const requestedSku = text(dto.sku);
    const barcode = text(dto.barcode) || this.generateInternalBarcode();
    const productId = id('PRD');

    return this.db.transaction(async (m) => {
      const [catRows, brandRows] = await Promise.all([
        m.query('SELECT id, status FROM categories WHERE id = $1 LIMIT 1', [dto.categoryId]),
        m.query('SELECT id, name, status FROM brands WHERE id = $1 LIMIT 1', [dto.brandId]),
      ]);
      if (!catRows[0]) throw new NotFoundException('Category not found');
      if (catRows[0].status !== 'ACTIVE') throw new BadRequestException('Selected category is inactive');
      if (!brandRows[0]) throw new NotFoundException('Brand not found');
      if (brandRows[0].status !== 'ACTIVE') throw new BadRequestException('Selected brand is inactive');

      const sku = requestedSku || this.generateProductSku(String(brandRows[0].name), text(dto.name));
      await this.ensureUniqueSkuAndBarcode(m, sku, barcode);

      const hasVariants = Boolean(dto.hasVariants && dto.variants && dto.variants.length > 0);
      await m.query(
        `INSERT INTO products (
           id, name, category_id, subcategory_id, brand_id, hsn_code, sku, barcode, barcode_type,
           purchase_price, selling_price, mrp, gst_rate, unit, min_stock, image_url, status,
           expiry_tracking, expiry_date, has_variants, individual_weight, weight_unit
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
        [
          productId,
          text(dto.name),
          dto.categoryId,
          dto.subcategoryId?.trim() || null,
          dto.brandId,
          text(dto.hsnCode),
          sku,
          barcode,
          dto.barcodeType ?? 'CODE128',
          money(dto.purchasePrice),
          money(dto.sellingPrice),
          money(dto.mrp),
          money(dto.gstRate ?? 0),
          text(dto.unit, 'Piece'),
          Number(dto.minStock ?? 0),
          dto.imageUrl?.trim() || null,
          dto.status ?? 'ACTIVE',
          Boolean(dto.expiryTracking),
          dto.expiryTracking && dto.expiryDate ? dto.expiryDate : null,
          hasVariants,
          dto.individualWeight ?? null,
          text(dto.weightUnit) || null,
        ],
      );

      if (hasVariants && dto.variants) {
        for (const v of dto.variants) {
          this.validateVariantInput(v);
          const variantUnit = text(dto.unit) || text(v.unit);
          const weightUnit = text(v.weightUnit) || text(v.unit) || variantUnit;
          const varId = id('VAR');
          const vSku = text(v.sku);
          const vBarcode = text(v.barcode) || this.generateInternalBarcode();
          await this.ensureUniqueSkuAndBarcode(m, vSku, vBarcode);
          await m.query(
            `INSERT INTO product_variants (
               id, product_id, sku, barcode, barcode_type, size, weight, color, packaging_qty,
               purchase_price, selling_price, mrp, min_stock, status,
               individual_weight, weight_unit, unit, gst_rate, pack_quantity, variant_name
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
            [
              varId,
              productId,
              vSku,
              vBarcode,
              v.barcodeType ?? 'CODE128',
              v.size?.trim() || null,
              v.weight?.trim() || this.formatVariantWeight(v.individualWeight, weightUnit) || null,
              v.color?.trim() || null,
              v.packagingQty?.trim() || null,
              money(v.purchasePrice),
              money(v.sellingPrice),
              money(v.mrp),
              Number(dto.minStock ?? v.minStock ?? 0),
              v.status ?? 'ACTIVE',
              v.individualWeight ?? null,
              this.storedWeightUnit(weightUnit),
              variantUnit,
              money(dto.gstRate ?? v.gstRate ?? 0),
              v.packQuantity ?? null,
              this.formatVariantName({ ...v, sku: vSku, unit: variantUnit, weightUnit }),
            ],
          );
          await this.inventory.ensureStockRecord(m, {
            productId,
            variantId: varId,
            openingStock: Number(v.currentStock ?? 0),
            actor,
            reference: sku,
          });
        }
      } else {
        await this.inventory.ensureStockRecord(m, {
          productId,
          variantId: null,
          openingStock: Number(dto.openingStock ?? 0),
          actor,
          reference: sku,
        });
      }

      const full = await this.findProductById(productId, m);
      await this.audit.log(
        {
          user: actor,
          module: 'CATALOG',
          action: 'PRODUCT_CREATED',
          entityType: 'Product',
          entityId: productId,
          details: `Created product "${full.name}" (SKU: ${full.sku})`,
          afterData: { id: productId, sku: full.sku, barcode: full.barcode, hasVariants },
          correlationId,
        },
        m,
      );
      return full;
    });
  }

  async updateProduct(
    entityId: string,
    dto: UpdateProductDto,
    actor?: JwtPayload,
    correlationId?: string,
  ) {
    return this.db.transaction(async (m) => {
      if (dto.hasVariants === true && (!dto.variants || dto.variants.length === 0)) {
        const variantCount = await m.query(
          'SELECT COUNT(*)::int AS count FROM product_variants WHERE product_id = $1',
          [entityId],
        );
        if (Number(variantCount[0]?.count ?? 0) === 0) {
          throw new BadRequestException('At least one variant is required when Has Variants is enabled');
        }
      }
      const existing = await m.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [entityId]);
      if (!existing[0]) throw new NotFoundException('Product not found');
      const cur = existing[0];

      const nextSelling = dto.sellingPrice ?? Number(cur.selling_price);
      const nextMrp = dto.mrp ?? Number(cur.mrp);
      const nextHasVariants = Boolean(dto.hasVariants ?? cur.has_variants);
      if (nextMrp < nextSelling) {
        throw new BadRequestException('MRP cannot be less than Selling Price');
      }

      if (dto.sku !== undefined || dto.barcode !== undefined) {
        await this.ensureUniqueSkuAndBarcode(
          m,
          dto.sku?.trim() || cur.sku,
          dto.barcode?.trim() || cur.barcode,
          entityId,
        );
      }

      const pairs: string[] = [];
      const values: unknown[] = [];
      const pushField = (col: string, val: unknown) => {
        values.push(val);
        pairs.push(`${col} = $${values.length}`);
      };

      if (dto.name !== undefined) pushField('name', text(dto.name));
      if (dto.categoryId !== undefined) pushField('category_id', dto.categoryId);
      if (dto.subcategoryId !== undefined) pushField('subcategory_id', dto.subcategoryId || null);
      if (dto.brandId !== undefined) pushField('brand_id', dto.brandId);
      if (dto.hsnCode !== undefined) pushField('hsn_code', text(dto.hsnCode));
      if (dto.sku !== undefined) pushField('sku', text(dto.sku));
      if (dto.barcode !== undefined) pushField('barcode', text(dto.barcode));
      if (dto.barcodeType !== undefined) pushField('barcode_type', dto.barcodeType);
      if (dto.status !== undefined) pushField('status', dto.status);
      if (dto.purchasePrice !== undefined) pushField('purchase_price', money(dto.purchasePrice));
      if (dto.sellingPrice !== undefined) pushField('selling_price', money(dto.sellingPrice));
      if (dto.mrp !== undefined) pushField('mrp', money(dto.mrp));
      if (dto.gstRate !== undefined) pushField('gst_rate', money(dto.gstRate));
      if (dto.unit !== undefined) pushField('unit', text(dto.unit));
      if (dto.weightUnit !== undefined) pushField('weight_unit', text(dto.weightUnit));
      if (dto.individualWeight !== undefined) pushField('individual_weight', dto.individualWeight);
      if (dto.minStock !== undefined) pushField('min_stock', Number(dto.minStock));
      if (dto.imageUrl !== undefined) pushField('image_url', dto.imageUrl?.trim() || null);
      if (dto.expiryTracking !== undefined) pushField('expiry_tracking', Boolean(dto.expiryTracking));
      if (dto.expiryDate !== undefined) pushField('expiry_date', dto.expiryDate || null);
      if (dto.hasVariants !== undefined) pushField('has_variants', Boolean(dto.hasVariants));

      if (pairs.length > 0) {
        values.push(entityId);
        await m.query(
          `UPDATE products SET ${pairs.join(', ')}, updated_at = now() WHERE id = $${values.length}`,
          values,
        );
      }

      if (dto.openingStock !== undefined && !Boolean(dto.hasVariants ?? cur.has_variants)) {
        await this.inventory.setSellableStock(m, {
          productId: entityId,
          quantity: Number(dto.openingStock),
          actor,
          reference: text(dto.sku ?? cur.sku),
          correlationId,
        });
      }

      if (dto.variants) {
        const savedVariantIds: string[] = [];
        for (const v of dto.variants) {
          this.validateVariantInput(v);
          const existsVar =
            v.id && !v.id.startsWith('VAR-NEW-')
              ? await m.query('SELECT id FROM product_variants WHERE id = $1 AND product_id = $2 LIMIT 1', [v.id, entityId])
              : [];

          if (existsVar[0]) {
            savedVariantIds.push(v.id!);
            const variantUnit = text(dto.unit) || text(v.unit) || cur.unit;
            const weightUnit = text(v.weightUnit) || text(v.unit) || variantUnit;
            const vBarcode = text(v.barcode) || this.generateInternalBarcode();
            await this.ensureUniqueSkuAndBarcode(m, text(v.sku), vBarcode, undefined, v.id);
            await m.query(
              `UPDATE product_variants
               SET sku = $1, barcode = $2, barcode_type = $3, size = $4, weight = $5, color = $6,
                   packaging_qty = $7, purchase_price = $8, selling_price = $9, mrp = $10, min_stock = $11,
                   status = $12, individual_weight = $13, weight_unit = $14,
                   unit = $15, gst_rate = $16, pack_quantity = $17, variant_name = $18,
                   updated_at = now()
               WHERE id = $19`,
              [
                text(v.sku),
                vBarcode,
                v.barcodeType ?? 'CODE128',
                v.size?.trim() || null,
                v.weight?.trim() || this.formatVariantWeight(v.individualWeight, weightUnit) || null,
                v.color?.trim() || null,
                v.packagingQty?.trim() || null,
                money(v.purchasePrice),
                money(v.sellingPrice),
                money(v.mrp),
                Number(dto.minStock ?? v.minStock ?? 0),
                v.status ?? 'ACTIVE',
                v.individualWeight ?? null,
                this.storedWeightUnit(weightUnit),
                variantUnit,
                money(dto.gstRate ?? v.gstRate ?? 0),
                v.packQuantity ?? null,
                this.formatVariantName({ ...v, sku: text(v.sku), unit: variantUnit, weightUnit }),
                v.id,
              ],
            );
            if (v.currentStock !== undefined) {
              await this.inventory.setSellableStock(m, {
                productId: entityId,
                variantId: v.id,
                quantity: Number(v.currentStock),
                actor,
                reference: text(v.sku),
                correlationId,
              });
            }
          } else {
            const variantUnit = text(dto.unit) || text(v.unit) || cur.unit;
            const weightUnit = text(v.weightUnit) || text(v.unit) || variantUnit;
            const newVarId = id('VAR');
            savedVariantIds.push(newVarId);
            const vBarcode = text(v.barcode) || this.generateInternalBarcode();
            await this.ensureUniqueSkuAndBarcode(m, text(v.sku), vBarcode);
            await m.query(
              `INSERT INTO product_variants (
                 id, product_id, sku, barcode, barcode_type, size, weight, color, packaging_qty,
                 purchase_price, selling_price, mrp, min_stock, status,
                 individual_weight, weight_unit, unit, gst_rate, pack_quantity, variant_name
               ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
              [
                newVarId,
                entityId,
                text(v.sku),
                vBarcode,
                v.barcodeType ?? 'CODE128',
                v.size?.trim() || null,
                v.weight?.trim() || this.formatVariantWeight(v.individualWeight, weightUnit) || null,
                v.color?.trim() || null,
                v.packagingQty?.trim() || null,
                money(v.purchasePrice),
                money(v.sellingPrice),
                money(v.mrp),
                Number(dto.minStock ?? v.minStock ?? 0),
                v.status ?? 'ACTIVE',
                v.individualWeight ?? null,
                this.storedWeightUnit(weightUnit),
                variantUnit,
                money(dto.gstRate ?? v.gstRate ?? 0),
                v.packQuantity ?? null,
                this.formatVariantName({ ...v, sku: text(v.sku), unit: variantUnit, weightUnit }),
              ],
            );
            await this.inventory.ensureStockRecord(m, {
              productId: entityId,
              variantId: newVarId,
              openingStock: Number(v.currentStock ?? 0),
              actor,
              reference: text(v.sku),
            });
          }
        }
        if (nextHasVariants && (dto.gstRate !== undefined || dto.minStock !== undefined)) {
          const sharedFields: string[] = [];
          const sharedValues: unknown[] = [];
          if (dto.gstRate !== undefined) {
            sharedValues.push(money(dto.gstRate));
            sharedFields.push(`gst_rate = $${sharedValues.length}`);
          }
          if (dto.minStock !== undefined) {
            sharedValues.push(Number(dto.minStock));
            sharedFields.push(`min_stock = $${sharedValues.length}`);
          }
          sharedValues.push(entityId);
          await m.query(
            `UPDATE product_variants SET ${sharedFields.join(', ')}, updated_at = now()
             WHERE product_id = $${sharedValues.length}`,
            sharedValues,
          );
        }
        if (savedVariantIds.length > 0) {
          await m.query(
            `UPDATE product_variants SET status = 'INACTIVE', updated_at = now()
             WHERE product_id = $1 AND id <> ALL($2::varchar[])`,
            [entityId, savedVariantIds],
          );
        } else {
          await m.query(
            `UPDATE product_variants SET status = 'INACTIVE', updated_at = now()
             WHERE product_id = $1`,
            [entityId],
          );
        }
      }
      if (!dto.variants && nextHasVariants && (dto.gstRate !== undefined || dto.minStock !== undefined)) {
        const sharedFields: string[] = [];
        const sharedValues: unknown[] = [];
        if (dto.gstRate !== undefined) {
          sharedValues.push(money(dto.gstRate));
          sharedFields.push(`gst_rate = $${sharedValues.length}`);
        }
        if (dto.minStock !== undefined) {
          sharedValues.push(Number(dto.minStock));
          sharedFields.push(`min_stock = $${sharedValues.length}`);
        }
        sharedValues.push(entityId);
        await m.query(
          `UPDATE product_variants SET ${sharedFields.join(', ')}, updated_at = now()
           WHERE product_id = $${sharedValues.length}`,
          sharedValues,
        );
      }

      const full = await this.findProductById(entityId, m);
      await this.audit.log(
        {
          user: actor,
          module: 'CATALOG',
          action: 'PRODUCT_UPDATED',
          entityType: 'Product',
          entityId,
          details: `Updated product "${full.name}"`,
          afterData: { id: entityId, status: full.status, sellingPrice: full.sellingPrice },
          correlationId,
        },
        m,
      );
      return full;
    });
  }

  async bulkUpdatePrices(dto: BulkPriceUpdateDto, actor?: JwtPayload, correlationId?: string) {
    return this.db.transaction(async (m) => {
      let updatedCount = 0;
      for (const u of dto.updates) {
        if (u.mrp < u.sellingPrice) {
          throw new BadRequestException('MRP cannot be less than Selling Price');
        }
        if (u.variantId) {
          await m.query(
            `UPDATE product_variants
             SET purchase_price = $1, selling_price = $2, mrp = $3, updated_at = now()
             WHERE id = $4 AND product_id = $5`,
            [money(u.purchasePrice), money(u.sellingPrice), money(u.mrp), u.variantId, u.productId],
          );
        } else {
          await m.query(
            `UPDATE products
             SET purchase_price = $1, selling_price = $2, mrp = $3, updated_at = now()
             WHERE id = $4`,
            [money(u.purchasePrice), money(u.sellingPrice), money(u.mrp), u.productId],
          );
        }
        updatedCount += 1;
      }

      await this.audit.log(
        {
          user: actor,
          module: 'CATALOG',
          action: 'BULK_PRICE_UPDATE',
          entityType: 'Product',
          entityId: 'BULK',
          details: `Updated pricing across ${updatedCount} sellable item(s)`,
          correlationId,
        },
        m,
      );
      return { updatedCount };
    });
  }

  async importProducts(dto: ImportProductsDto, actor?: JwtPayload, correlationId?: string) {
    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (let idx = 0; idx < dto.rows.length; idx += 1) {
      const r = dto.rows[idx];
      try {
        await this.db.transaction(async (m) => {
          if (r.hasVariants && (!r.variants || r.variants.length === 0)) {
            throw new BadRequestException('At least one variant is required when Has Variants is enabled');
          }
          if (!r.hasVariants && r.variants?.length) {
            throw new BadRequestException('Variant rows require Has Variants to be enabled');
          }
          if (r.mrp < r.sellingPrice) {
            throw new BadRequestException('MRP cannot be less than Selling Price');
          }

          const catName = text(r.categoryName, 'General');
          let catRows = await m.query(
            'SELECT id, subcategories FROM categories WHERE LOWER(name) = LOWER($1) LIMIT 1',
            [catName],
          );
          if (!catRows[0]) {
            catRows = await m.query(
              `INSERT INTO categories (id, name, status) VALUES ($1, $2, 'ACTIVE') RETURNING id, subcategories`,
              [id('CAT'), catName],
            );
          }

          let subcategoryId: string | null = null;
          const subcategoryName = text(r.subcategoryName);
          if (subcategoryName) {
            const subcategories = Array.isArray(catRows[0].subcategories)
              ? catRows[0].subcategories
              : [];
            const subcategory = subcategories.find(
              (item: Row) => text(item.name).toLowerCase() === subcategoryName.toLowerCase(),
            );
            if (!subcategory) {
              throw new BadRequestException(
                `Subcategory "${subcategoryName}" was not found in category "${catName}"`,
              );
            }
            subcategoryId = String(subcategory.id);
          }

          const brandName = text(r.brandName, 'Generic');
          let brandRows = await m.query(
            'SELECT id FROM brands WHERE LOWER(name) = LOWER($1) LIMIT 1',
            [brandName],
          );
          if (!brandRows[0]) {
            brandRows = await m.query(
              `INSERT INTO brands (id, name, status) VALUES ($1, $2, 'ACTIVE') RETURNING id`,
              [id('BRD'), brandName],
            );
          }

          const sku = text(r.sku);
          const barcode = text(r.barcode) || this.generateInternalBarcode();
          await this.ensureUniqueSkuAndBarcode(m, sku, barcode);

          const prodId = id('PRD');
          const hasVariants = Boolean(r.hasVariants);
          await m.query(
            `INSERT INTO products (
               id, name, category_id, subcategory_id, brand_id, hsn_code, sku, barcode, barcode_type,
               purchase_price, selling_price, mrp, gst_rate, unit, min_stock, image_url, status,
               expiry_tracking, expiry_date, has_variants, individual_weight, weight_unit
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
            [
              prodId,
              text(r.name),
              catRows[0].id,
              subcategoryId,
              brandRows[0].id,
              text(r.hsnCode, '21069099'),
              sku,
              barcode,
              r.barcodeType ?? 'CODE128',
              money(r.purchasePrice),
              money(r.sellingPrice),
              money(r.mrp),
              money(r.gstRate),
              text(r.unit, 'Piece'),
              Number(r.minStock ?? 10),
              text(r.imageUrl) || null,
              r.status ?? 'ACTIVE',
              Boolean(r.expiryTracking),
              r.expiryTracking && r.expiryDate ? r.expiryDate : null,
              hasVariants,
              r.individualWeight ?? null,
              text(r.weightUnit) || null,
            ],
          );

          if (hasVariants && r.variants) {
            for (const v of r.variants) {
              this.validateVariantInput(v);
              const variantUnit = text(r.unit) || text(v.unit);
              const weightUnit = text(v.weightUnit) || text(v.unit) || variantUnit;
              const varId = id('VAR');
              const variantSku = text(v.sku);
              const variantBarcode = text(v.barcode) || this.generateInternalBarcode();
              await this.ensureUniqueSkuAndBarcode(m, variantSku, variantBarcode);
              await m.query(
                `INSERT INTO product_variants (
                   id, product_id, sku, barcode, barcode_type, size, weight, color, packaging_qty,
                   purchase_price, selling_price, mrp, min_stock, status,
                   individual_weight, weight_unit, unit, gst_rate, pack_quantity, variant_name
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
                [
                  varId,
                  prodId,
                  variantSku,
                  variantBarcode,
                  v.barcodeType ?? 'CODE128',
                  v.size?.trim() || null,
                  v.weight?.trim() || this.formatVariantWeight(v.individualWeight, weightUnit) || null,
                  v.color?.trim() || null,
                  v.packagingQty?.trim() || null,
                  money(v.purchasePrice),
                  money(v.sellingPrice),
                  money(v.mrp),
                  Number(v.minStock ?? r.minStock ?? 0),
                  v.status ?? 'ACTIVE',
                  v.individualWeight ?? null,
                  this.storedWeightUnit(weightUnit),
                  variantUnit,
                  money(v.gstRate ?? r.gstRate),
                  v.packQuantity ?? null,
                  this.formatVariantName({ ...v, sku: variantSku, unit: variantUnit, weightUnit }),
                ],
              );
              await this.inventory.ensureStockRecord(m, {
                productId: prodId,
                variantId: varId,
                openingStock: Number(v.currentStock ?? 0),
                actor,
                reference: sku,
              });
            }
          } else {
            await this.inventory.ensureStockRecord(m, {
              productId: prodId,
              variantId: null,
              openingStock: Number(r.openingStock ?? 0),
              actor,
              reference: sku,
            });
          }
        });
        imported += 1;
      } catch (err) {
        skipped += 1;
        errors.push(`Row ${idx + 1} (${r.sku}): ${err instanceof Error ? err.message : 'Skipped'}`);
      }
    }

    await this.audit.log({
      user: actor,
      module: 'CATALOG',
      action: 'PRODUCTS_IMPORTED',
      entityType: 'Product',
      entityId: 'IMPORT',
      details: `Imported ${imported} product(s), skipped ${skipped}`,
      correlationId,
    });

    return { imported, skipped, errors };
  }

  async assignBarcode(dto: AssignBarcodeDto, actor?: JwtPayload, correlationId?: string) {
    const newCode = text(dto.barcode) || this.generateInternalBarcode();
    return this.db.transaction(async (m) => {
      await this.ensureUniqueSkuAndBarcode(
        m,
        `__NO_SKU_MATCH_${randomUUID()}__`,
        newCode,
        dto.variantId ? undefined : dto.productId,
        dto.variantId,
      );

      if (dto.variantId) {
        const rows = await m.query(
          `UPDATE product_variants SET barcode = $1, barcode_type = $2, updated_at = now()
           WHERE id = $3 AND product_id = $4 RETURNING *`,
          [newCode, dto.barcodeType, dto.variantId, dto.productId],
        );
        const updated = extractFirstRow(rows);
        if (!updated) throw new NotFoundException('Product variant not found');
      } else {
        const rows = await m.query(
          `UPDATE products SET barcode = $1, barcode_type = $2, updated_at = now()
           WHERE id = $3 RETURNING *`,
          [newCode, dto.barcodeType, dto.productId],
        );
        const updated = extractFirstRow(rows);
        if (!updated) throw new NotFoundException('Product not found');
      }

      await this.audit.log(
        {
          user: actor,
          module: 'BARCODE',
          action: dto.isRegeneration ? 'BARCODE_REGENERATED' : 'BARCODE_ASSIGNED',
          entityType: dto.variantId ? 'ProductVariant' : 'Product',
          entityId: dto.variantId ?? dto.productId,
          details: `${dto.isRegeneration ? 'Regenerated' : 'Assigned'} ${dto.barcodeType} barcode: ${newCode}`,
          afterData: { barcode: newCode, barcodeType: dto.barcodeType },
          correlationId,
        },
        m,
      );

      return {
        productId: dto.productId,
        variantId: dto.variantId,
        barcode: newCode,
        barcodeType: dto.barcodeType,
      };
    });
  }

  async bulkGenerateBarcodes(sellableKeys: string[], actor?: JwtPayload, correlationId?: string) {
    let updated = 0;
    const assigned: Array<{ sellableKey: string; barcode: string }> = [];

    await this.db.transaction(async (m) => {
      for (const rawKey of sellableKeys) {
        const canonical = resolveCanonicalSellableKey(rawKey);
        const isVar = canonical.startsWith('VARIANT:');
        const targetId = canonical.replace(/^VARIANT:/, '').replace(/^PRODUCT:/, '');
        const code = this.generateInternalBarcode();
        if (isVar) {
          await m.query(
            `UPDATE product_variants SET barcode = $1, barcode_type = 'CODE128', updated_at = now()
             WHERE id = $2 AND (barcode IS NULL OR barcode = '')`,
            [code, targetId],
          );
        } else {
          await m.query(
            `UPDATE products SET barcode = $1, barcode_type = 'CODE128', updated_at = now()
             WHERE id = $2 AND (barcode IS NULL OR barcode = '')`,
            [code, targetId],
          );
        }
        assigned.push({ sellableKey: canonical, barcode: code });
        updated += 1;
      }

      await this.audit.log(
        {
          user: actor,
          module: 'BARCODE',
          action: 'BARCODE_BULK_GENERATED',
          entityType: 'Barcode',
          entityId: 'BULK',
          details: `Bulk generated Code 128 barcodes for ${updated} item(s)`,
          correlationId,
        },
        m,
      );
    });

    return { count: updated, assigned };
  }

  async listPrintJobs() {
    const rows = await this.db.query(
      `SELECT * FROM barcode_print_jobs ORDER BY printed_at DESC LIMIT 100`,
    );
    return rows.map((r: Row) => ({
      id: String(r.id),
      template: r.template,
      printerName: r.printer_name,
      totalLabels: Number(r.total_labels),
      items: Array.isArray(r.items) ? r.items : [],
      isReprint: Boolean(r.is_reprint),
      printedBy: r.printed_by_name,
      printedAt: new Date(r.printed_at).toISOString(),
    }));
  }

  async createPrintJob(dto: CreateBarcodePrintJobDto, actor: JwtPayload, correlationId?: string) {
    const userRows = await this.db.query('SELECT name FROM users WHERE id = $1 LIMIT 1', [actor.sub]);
    const actorName = String(userRows[0]?.name ?? actor.email);
    const jobId = id('BPJ');

    const rows = await this.db.query(
      `INSERT INTO barcode_print_jobs (
         id, template, printer_name, total_labels, items, is_reprint, printed_by, printed_by_name
       ) VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8) RETURNING *`,
      [
        jobId,
        dto.template,
        dto.printerName,
        dto.totalLabels,
        JSON.stringify(dto.items),
        Boolean(dto.isReprint),
        actor.sub,
        actorName,
      ],
    );

    const r = rows[0];
    await this.audit.log({
      user: actor,
      userName: actorName,
      module: 'BARCODE',
      action: dto.isReprint ? 'BARCODE_REPRINTED' : 'BARCODE_PRINTED',
      entityType: 'BarcodePrintJob',
      entityId: jobId,
      details: `Printed ${dto.totalLabels} labels (${dto.template}) via ${dto.printerName}`,
      correlationId,
    });

    return {
      id: String(r.id),
      template: r.template,
      printerName: r.printer_name,
      totalLabels: Number(r.total_labels),
      items: Array.isArray(r.items) ? r.items : [],
      isReprint: Boolean(r.is_reprint),
      printedBy: r.printed_by_name,
      printedAt: new Date(r.printed_at).toISOString(),
    };
  }

  async createVariant(body: VariantDto, actor?: JwtPayload, correlationId?: string) {
    this.validateVariantInput(body);
    const varId = id('VAR');
    const barcode = text(body.barcode) || this.generateInternalBarcode();

    return this.db.transaction(async (m) => {
      const prodRows = await m.query(
        'SELECT id, unit, sku, gst_rate, min_stock FROM products WHERE id = $1 FOR UPDATE',
        [body.productId],
      );
      if (!prodRows[0]) throw new NotFoundException('Parent product not found');
      const currentVariants = await m.query(
        'SELECT sku FROM product_variants WHERE product_id = $1',
        [body.productId],
      );
      const variantPrefix = `${String(prodRows[0].sku)}-V`.toLowerCase();
      const nextSequence = currentVariants.reduce((max: number, row: Row) => {
        const currentSku = String(row.sku);
        const match = currentSku.toLowerCase().startsWith(variantPrefix)
          ? currentSku.match(/-V(\d+)$/i)
          : null;
        return Math.max(max, Number(match?.[1] ?? 0));
      }, 0) + 1;
      const sku = text(body.sku) || `${String(prodRows[0].sku).toUpperCase()}-V${nextSequence}`;
      const variantUnit = String(prodRows[0].unit);
      const weightUnit = text(body.weightUnit) || text(body.unit) || variantUnit;

      await this.ensureUniqueSkuAndBarcode(m, sku, barcode);

      const rows = await m.query(
        `INSERT INTO product_variants (
           id, product_id, sku, barcode, barcode_type, size, weight, color, packaging_qty,
           purchase_price, selling_price, mrp, min_stock, status,
           individual_weight, weight_unit, unit, gst_rate, pack_quantity, variant_name
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
        [
          varId,
          body.productId,
          sku,
          barcode,
          body.barcodeType ?? 'CODE128',
          body.size?.trim() || null,
          body.weight?.trim() || this.formatVariantWeight(body.individualWeight, weightUnit) || null,
          body.color?.trim() || null,
          body.packagingQty?.trim() || null,
          money(body.purchasePrice),
          money(body.sellingPrice),
          money(body.mrp),
          Number(prodRows[0].min_stock ?? body.minStock ?? 0),
          body.status ?? 'ACTIVE',
          body.individualWeight ?? null,
          this.storedWeightUnit(weightUnit),
          variantUnit,
          money(prodRows[0].gst_rate ?? body.gstRate ?? 0),
          body.packQuantity ?? null,
          this.formatVariantName({ ...body, sku, unit: variantUnit, weightUnit }),
        ],
      );

      await m.query('UPDATE products SET has_variants = true, updated_at = now() WHERE id = $1', [
        body.productId,
      ]);
      await this.inventory.ensureStockRecord(m, {
        productId: body.productId,
        variantId: varId,
        openingStock: Number(body.currentStock ?? 0),
        actor,
        reference: sku,
      });

      const created = this.toVariant(
        { ...rows[0], current_stock: body.currentStock ?? 0 },
        variantUnit,
      );
      await this.audit.log(
        {
          user: actor,
          module: 'CATALOG',
          action: 'VARIANT_CREATED',
          entityType: 'ProductVariant',
          entityId: varId,
          details: `Created product variant ${sku}`,
          afterData: created,
          correlationId,
        },
        m,
      );
      return created;
    });
  }

  private async findProductById(productId: string, exec: DataSource | EntityManager = this.db) {
    const rows = await exec.query(
      `SELECT p.*, COALESCE(i.current_stock, 0) AS current_stock,
              COALESCE(i.damaged_stock, 0) AS damaged_stock,
              COALESCE(i.expired_stock, 0) AS expired_stock
       FROM products p
       LEFT JOIN inventory_stock i ON i.sellable_key = 'PRODUCT:'||p.id
       WHERE p.id = $1 LIMIT 1`,
      [productId],
    );
    if (!rows[0]) throw new NotFoundException('Product not found');
    const varRows = await exec.query(
      `SELECT v.*, COALESCE(i.current_stock, 0) AS current_stock,
              COALESCE(i.damaged_stock, 0) AS damaged_stock,
              COALESCE(i.expired_stock, 0) AS expired_stock
       FROM product_variants v
       LEFT JOIN inventory_stock i ON i.sellable_key = 'VARIANT:'||v.id
       WHERE v.product_id = $1
       ORDER BY v.sku ASC`,
      [productId],
    );
    return this.toProduct(rows[0], varRows.map((vr: Row) => this.toVariant(vr, rows[0].unit)));
  }

  private toCategory(r: Row) {
    return {
      id: String(r.id),
      name: String(r.name),
      description: r.description ?? undefined,
      subcategories: Array.isArray(r.subcategories) ? r.subcategories : [],
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  private toBrand(r: Row) {
    return {
      id: String(r.id),
      name: String(r.name),
      description: r.description ?? undefined,
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  private toVariant(r: Row, parentUnit?: string) {
    const individualWeight = r.individual_weight == null ? null : Number(r.individual_weight);
    const variantUnit = parentUnit || String(r.unit ?? '').trim();
    const weightUnit = String(r.weight_unit ?? '').trim() || String(r.unit ?? '').trim() || variantUnit;
    const normalizedWeightUnit = this.normalizeProductUnit(weightUnit);
    const stock = Number(r.current_stock ?? 0);
    let totalWeight: number | null = null;
    let totalWeightUnit: string | null = null;
    if (individualWeight != null && Number.isFinite(individualWeight) && normalizedWeightUnit) {
      if (normalizedWeightUnit === 'g') {
        const grams = individualWeight * stock;
        totalWeight = grams >= 1000 ? grams / 1000 : grams;
        totalWeightUnit = grams >= 1000 ? 'kg' : 'g';
      } else if (normalizedWeightUnit === 'kg') {
        totalWeight = individualWeight * stock;
        totalWeightUnit = 'kg';
      } else if (normalizedWeightUnit === 'Bundle') {
        totalWeight = individualWeight * stock;
        totalWeightUnit = 'items';
      } else {
        totalWeight = individualWeight * stock;
        totalWeightUnit = normalizedWeightUnit;
      }
    }
    return {
      id: String(r.id),
      productId: String(r.product_id),
      sku: String(r.sku),
      barcode: String(r.barcode),
      barcodeType: r.barcode_type,
      size: r.size ?? undefined,
      weight: individualWeight == null
        ? r.weight ?? undefined
        : this.formatVariantWeight(individualWeight, weightUnit),
      individualWeight: individualWeight,
      unit: variantUnit,
      weightUnit,
      gstRate: r.gst_rate == null ? undefined : Number(r.gst_rate),
      packQuantity: r.pack_quantity == null ? undefined : Number(r.pack_quantity),
      totalWeight,
      totalWeightUnit,
      color: r.color ?? undefined,
      packagingQty: r.packaging_qty ?? undefined,
      purchasePrice: Number(r.purchase_price),
      sellingPrice: Number(r.selling_price),
      mrp: Number(r.mrp),
      currentStock: stock,
      damagedStock: Number(r.damaged_stock ?? 0),
      expiredStock: Number(r.expired_stock ?? 0),
      minStock: Number(r.min_stock ?? 0),
      totalStockValue: Math.round(stock * Number(r.purchase_price) * 100) / 100,
      status: r.status,
    };
  }

  private toProduct(r: Row, variants: any[]) {
    const sharedVariants = Boolean(r.has_variants)
      ? variants.map((variant) => ({
          ...variant,
          gstRate: Number(r.gst_rate ?? 0),
          minStock: Number(r.min_stock ?? 0),
        }))
      : variants;
    const activeVariants = sharedVariants.filter((variant) => variant.status === 'ACTIVE');
    const normalizedUnit = this.normalizeProductUnit(r.unit);
    const gramWeight = activeVariants.reduce((sum, variant) => {
      if (variant.individualWeight == null) return sum;
      if (normalizedUnit === 'g') return sum + variant.individualWeight * variant.currentStock;
      if (normalizedUnit === 'kg') return sum + variant.individualWeight * 1000 * variant.currentStock;
      return sum;
    }, 0);
    const bundleQuantity = normalizedUnit === 'Bundle'
      ? activeVariants.reduce((sum, variant) =>
          sum + Number(variant.individualWeight ?? 0) * Number(variant.currentStock ?? 0), 0)
      : 0;
    const totalStockValue = Boolean(r.has_variants)
      ? activeVariants.reduce((sum, variant) =>
          sum + Number(variant.purchasePrice ?? 0) * Number(variant.currentStock ?? 0), 0)
      : Number(r.purchase_price ?? 0) * Number(r.current_stock ?? 0);
    return {
      id: String(r.id),
      name: String(r.name),
      categoryId: String(r.category_id),
      subcategoryId: r.subcategory_id ?? undefined,
      brandId: String(r.brand_id),
      hsnCode: String(r.hsn_code),
      sku: String(r.sku),
      barcode: String(r.barcode),
      barcodeType: r.barcode_type,
      purchasePrice: Number(r.purchase_price),
      sellingPrice: Number(r.selling_price),
      mrp: Number(r.mrp),
      gstRate: Number(r.gst_rate),
      unit: String(r.unit),
      weightUnit: String(r.weight_unit ?? r.unit),
      individualWeight: r.individual_weight == null ? undefined : Number(r.individual_weight),
      openingStock: 0,
      currentStock: Boolean(r.has_variants)
        ? activeVariants.reduce((sum, v) => sum + Number(v.currentStock ?? 0), 0)
        : Number(r.current_stock ?? 0),
      damagedStock: Boolean(r.has_variants)
        ? activeVariants.reduce((sum, v) => sum + Number(v.damagedStock ?? 0), 0)
        : Number(r.damaged_stock ?? 0),
      expiredStock: Boolean(r.has_variants)
        ? activeVariants.reduce((sum, v) => sum + Number(v.expiredStock ?? 0), 0)
        : Number(r.expired_stock ?? 0),
      minStock: Number(r.min_stock ?? 0),
      totalStockValue: Math.round(totalStockValue * 100) / 100,
      totalWeightGrams: gramWeight || null,
      totalWeightKg: gramWeight ? gramWeight / 1000 : null,
      totalBundleItemQuantity: bundleQuantity || null,
      imageUrl: r.image_url ?? undefined,
      status: r.status,
      expiryTracking: Boolean(r.expiry_tracking),
      expiryDate: formatDateOnly(r.expiry_date),
      hasVariants: Boolean(r.has_variants),
      variants: sharedVariants,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  private mapCatalog(r: Row): CatalogProductItem {
    const variant = r.variant_id != null;
    const variantUnit = String(r.v_unit ?? '').trim() || String(r.unit);
    const weightUnit = String(r.v_weight_unit ?? '').trim() || variantUnit;
    const weightLabel = r.v_individual_weight != null
      ? this.formatVariantWeight(r.v_individual_weight, weightUnit)
      : r.v_weight;
    const variantLabel = variant
      ? [r.v_size, weightLabel, r.v_color, r.v_packaging_qty].filter(Boolean).join(' / ') || String(r.v_sku)
      : r.p_individual_weight != null
        ? this.formatVariantWeight(r.p_individual_weight, r.p_weight_unit ?? r.unit)
        : null;
    const isActive =
      r.p_status === 'ACTIVE' && (!variant || r.v_status === 'ACTIVE');

    return {
      sellableKey: variant ? `VARIANT:${r.variant_id}` : `PRODUCT:${r.product_id}`,
      productId: String(r.product_id),
      variantId: r.variant_id ? String(r.variant_id) : null,
      name: String(r.name),
      variantLabel,
      individualWeight: variant
        ? (r.v_individual_weight == null ? null : Number(r.v_individual_weight))
        : (r.p_individual_weight == null ? null : Number(r.p_individual_weight)),
      sku: String(variant ? r.v_sku : r.p_sku),
      barcode: String(variant ? r.v_barcode : r.p_barcode),
      hsnCode: String(r.hsn_code),
      unit: variant ? variantUnit : String(r.unit),
      weightUnit: variant ? weightUnit : String(r.p_weight_unit ?? r.unit),
      sellingPrice: Number(variant ? r.v_selling : r.p_selling),
      mrp: Number(variant ? r.v_mrp : r.p_mrp),
      purchasePrice: Number(variant ? r.v_purchase : r.p_purchase),
      gstRate: Number(variant ? (r.v_gst_rate ?? r.gst_rate) : r.gst_rate),
      isActive,
      availableStock: Number(r.stock ?? 0),
      categoryId: String(r.category_id),
      categoryName: String(r.category_name),
    };
  }
}

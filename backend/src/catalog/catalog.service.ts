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

  private async ensureUniqueSkuAndBarcode(
    exec: DataSource | EntityManager,
    sku: string,
    barcode: string,
    excludeProductId?: string,
    excludeVariantId?: string,
  ) {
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
         p.id AS product_id, v.id AS variant_id, p.name, p.hsn_code, p.unit, p.gst_rate,
         p.selling_price AS p_selling, p.purchase_price AS p_purchase, p.mrp AS p_mrp,
         p.sku AS p_sku, p.barcode AS p_barcode, p.status AS p_status,
         c.id AS category_id, c.name AS category_name,
         v.sku AS v_sku, v.barcode AS v_barcode, v.size AS v_size, v.weight AS v_weight,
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
         p.id AS product_id, v.id AS variant_id, p.name, p.hsn_code, p.unit, p.gst_rate,
         p.selling_price AS p_selling, p.purchase_price AS p_purchase, p.mrp AS p_mrp,
         p.sku AS p_sku, p.barcode AS p_barcode, p.status AS p_status,
         c.id AS category_id, c.name AS category_name,
         v.sku AS v_sku, v.barcode AS v_barcode, v.size AS v_size, v.weight AS v_weight,
         v.color AS v_color, v.packaging_qty AS v_packaging_qty,
         v.selling_price AS v_selling, v.purchase_price AS v_purchase, v.mrp AS v_mrp,
         v.status AS v_status, COALESCE(i.current_stock, 0) AS stock
       FROM product_variants v
       INNER JOIN products p ON p.id = v.product_id
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory_stock i ON i.sellable_key = 'VARIANT:'||v.id
       WHERE LOWER(v.barcode) = LOWER($1)
       LIMIT 1`,
      [clean],
    );
    if (varRows[0]) return this.mapCatalog(varRows[0]);

    const prodRows = await this.db.query(
      `SELECT
         p.id AS product_id, NULL::varchar AS variant_id, p.name, p.hsn_code, p.unit, p.gst_rate,
         p.selling_price AS p_selling, p.purchase_price AS p_purchase, p.mrp AS p_mrp,
         p.sku AS p_sku, p.barcode AS p_barcode, p.status AS p_status,
         c.id AS category_id, c.name AS category_name,
         COALESCE(i.current_stock, 0) AS stock
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN inventory_stock i ON i.sellable_key = 'PRODUCT:'||p.id
       WHERE LOWER(p.barcode) = LOWER($1)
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
           p.id AS product_id, v.id AS variant_id, p.name, p.hsn_code, p.unit, p.gst_rate,
           p.selling_price AS p_selling, p.purchase_price AS p_purchase, p.mrp AS p_mrp,
           p.sku AS p_sku, p.barcode AS p_barcode, p.status AS p_status,
           c.id AS category_id, c.name AS category_name,
           v.sku AS v_sku, v.barcode AS v_barcode, v.size AS v_size, v.weight AS v_weight,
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
         p.id AS product_id, NULL::varchar AS variant_id, p.name, p.hsn_code, p.unit, p.gst_rate,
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
        list.push(this.toVariant(vr));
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
    if (dto.mrp < dto.sellingPrice) {
      throw new BadRequestException('MRP cannot be less than Selling Price');
    }

    const sku = text(dto.sku) || `SKU-${randomUUID().slice(0, 8).toUpperCase()}`;
    const barcode = text(dto.barcode) || this.generateInternalBarcode();
    const productId = id('PRD');

    return this.db.transaction(async (m) => {
      const [catRows, brandRows] = await Promise.all([
        m.query('SELECT id, status FROM categories WHERE id = $1 LIMIT 1', [dto.categoryId]),
        m.query('SELECT id, status FROM brands WHERE id = $1 LIMIT 1', [dto.brandId]),
      ]);
      if (!catRows[0]) throw new NotFoundException('Category not found');
      if (catRows[0].status !== 'ACTIVE') throw new BadRequestException('Selected category is inactive');
      if (!brandRows[0]) throw new NotFoundException('Brand not found');
      if (brandRows[0].status !== 'ACTIVE') throw new BadRequestException('Selected brand is inactive');

      await this.ensureUniqueSkuAndBarcode(m, sku, barcode);

      const hasVariants = Boolean(dto.hasVariants && dto.variants && dto.variants.length > 0);
      await m.query(
        `INSERT INTO products (
           id, name, category_id, subcategory_id, brand_id, hsn_code, sku, barcode, barcode_type,
           purchase_price, selling_price, mrp, gst_rate, unit, min_stock, image_url, status,
           expiry_tracking, expiry_date, has_variants
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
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
          money(dto.gstRate),
          text(dto.unit, 'Piece'),
          Number(dto.minStock ?? 0),
          dto.imageUrl?.trim() || null,
          dto.status ?? 'ACTIVE',
          Boolean(dto.expiryTracking),
          dto.expiryTracking && dto.expiryDate ? dto.expiryDate : null,
          hasVariants,
        ],
      );

      if (hasVariants && dto.variants) {
        for (const v of dto.variants) {
          if (v.mrp < v.sellingPrice) {
            throw new BadRequestException(`MRP cannot be less than Selling Price for variant ${v.sku}`);
          }
          const varId = id('VAR');
          const vSku = text(v.sku);
          const vBarcode = text(v.barcode) || this.generateInternalBarcode();
          await this.ensureUniqueSkuAndBarcode(m, vSku, vBarcode);
          await m.query(
            `INSERT INTO product_variants (
               id, product_id, sku, barcode, barcode_type, size, weight, color, packaging_qty,
               purchase_price, selling_price, mrp, min_stock, status
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
            [
              varId,
              productId,
              vSku,
              vBarcode,
              v.barcodeType ?? 'CODE128',
              v.size?.trim() || null,
              v.weight?.trim() || null,
              v.color?.trim() || null,
              v.packagingQty?.trim() || null,
              money(v.purchasePrice),
              money(v.sellingPrice),
              money(v.mrp),
              Number(v.minStock ?? dto.minStock ?? 0),
              v.status ?? 'ACTIVE',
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
      const existing = await m.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [entityId]);
      if (!existing[0]) throw new NotFoundException('Product not found');
      const cur = existing[0];

      const nextSelling = dto.sellingPrice ?? Number(cur.selling_price);
      const nextMrp = dto.mrp ?? Number(cur.mrp);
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

      if (dto.variants) {
        for (const v of dto.variants) {
          if (v.mrp < v.sellingPrice) {
            throw new BadRequestException(`MRP cannot be less than Selling Price for variant ${v.sku}`);
          }
          const existsVar =
            v.id && !v.id.startsWith('VAR-NEW-')
              ? await m.query('SELECT id FROM product_variants WHERE id = $1 AND product_id = $2 LIMIT 1', [v.id, entityId])
              : [];

          if (existsVar[0]) {
            const vBarcode = text(v.barcode) || this.generateInternalBarcode();
            await this.ensureUniqueSkuAndBarcode(m, text(v.sku), vBarcode, undefined, v.id);
            await m.query(
              `UPDATE product_variants
               SET sku = $1, barcode = $2, barcode_type = $3, size = $4, weight = $5, color = $6,
                   packaging_qty = $7, purchase_price = $8, selling_price = $9, mrp = $10, min_stock = $11,
                   status = $12, updated_at = now()
               WHERE id = $13`,
              [
                text(v.sku),
                vBarcode,
                v.barcodeType ?? 'CODE128',
                v.size?.trim() || null,
                v.weight?.trim() || null,
                v.color?.trim() || null,
                v.packagingQty?.trim() || null,
                money(v.purchasePrice),
                money(v.sellingPrice),
                money(v.mrp),
                Number(v.minStock ?? 0),
                v.status ?? 'ACTIVE',
                v.id,
              ],
            );
          } else {
            const newVarId = id('VAR');
            const vBarcode = text(v.barcode) || this.generateInternalBarcode();
            await this.ensureUniqueSkuAndBarcode(m, text(v.sku), vBarcode);
            await m.query(
              `INSERT INTO product_variants (
                 id, product_id, sku, barcode, barcode_type, size, weight, color, packaging_qty,
                 purchase_price, selling_price, mrp, min_stock, status
               ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
              [
                newVarId,
                entityId,
                text(v.sku),
                vBarcode,
                v.barcodeType ?? 'CODE128',
                v.size?.trim() || null,
                v.weight?.trim() || null,
                v.color?.trim() || null,
                v.packagingQty?.trim() || null,
                money(v.purchasePrice),
                money(v.sellingPrice),
                money(v.mrp),
                Number(v.minStock ?? 0),
                v.status ?? 'ACTIVE',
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
          const catName = text(r.categoryName, 'General');
          let catRows = await m.query(
            'SELECT id FROM categories WHERE LOWER(name) = LOWER($1) LIMIT 1',
            [catName],
          );
          if (!catRows[0]) {
            catRows = await m.query(
              `INSERT INTO categories (id, name, status) VALUES ($1, $2, 'ACTIVE') RETURNING id`,
              [id('CAT'), catName],
            );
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

          if (r.mrp < r.sellingPrice) {
            throw new BadRequestException('MRP cannot be less than Selling Price');
          }

          const prodId = id('PRD');
          await m.query(
            `INSERT INTO products (
               id, name, category_id, brand_id, hsn_code, sku, barcode, barcode_type,
               purchase_price, selling_price, mrp, gst_rate, unit, min_stock, status, has_variants
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,'CODE128',$8,$9,$10,$11,$12,$13,'ACTIVE',false)`,
            [
              prodId,
              text(r.name),
              catRows[0].id,
              brandRows[0].id,
              text(r.hsnCode, '21069099'),
              sku,
              barcode,
              money(r.purchasePrice),
              money(r.sellingPrice),
              money(r.mrp),
              money(r.gstRate),
              text(r.unit, 'Piece'),
              Number(r.minStock ?? 10),
            ],
          );

          await this.inventory.ensureStockRecord(m, {
            productId: prodId,
            variantId: null,
            openingStock: Number(r.openingStock ?? 0),
            actor,
            reference: sku,
          });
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
    if (body.mrp < body.sellingPrice) {
      throw new BadRequestException('MRP cannot be less than Selling Price');
    }
    const varId = id('VAR');
    const sku = text(body.sku) || `SKU-${randomUUID().slice(0, 8).toUpperCase()}`;
    const barcode = text(body.barcode) || this.generateInternalBarcode();

    return this.db.transaction(async (m) => {
      const prodRows = await m.query('SELECT id FROM products WHERE id = $1 LIMIT 1', [body.productId]);
      if (!prodRows[0]) throw new NotFoundException('Parent product not found');

      await this.ensureUniqueSkuAndBarcode(m, sku, barcode);

      const rows = await m.query(
        `INSERT INTO product_variants (
           id, product_id, sku, barcode, barcode_type, size, weight, color, packaging_qty,
           purchase_price, selling_price, mrp, min_stock, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [
          varId,
          body.productId,
          sku,
          barcode,
          body.barcodeType ?? 'CODE128',
          body.size?.trim() || null,
          body.weight?.trim() || null,
          body.color?.trim() || null,
          body.packagingQty?.trim() || null,
          money(body.purchasePrice),
          money(body.sellingPrice),
          money(body.mrp),
          Number(body.minStock ?? 0),
          body.status ?? 'ACTIVE',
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

      const created = this.toVariant({ ...rows[0], current_stock: body.currentStock ?? 0 });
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
    return this.toProduct(rows[0], varRows.map((vr: Row) => this.toVariant(vr)));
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

  private toVariant(r: Row) {
    return {
      id: String(r.id),
      productId: String(r.product_id),
      sku: String(r.sku),
      barcode: String(r.barcode),
      barcodeType: r.barcode_type,
      size: r.size ?? undefined,
      weight: r.weight ?? undefined,
      color: r.color ?? undefined,
      packagingQty: r.packaging_qty ?? undefined,
      purchasePrice: Number(r.purchase_price),
      sellingPrice: Number(r.selling_price),
      mrp: Number(r.mrp),
      currentStock: Number(r.current_stock ?? 0),
      damagedStock: Number(r.damaged_stock ?? 0),
      expiredStock: Number(r.expired_stock ?? 0),
      minStock: Number(r.min_stock ?? 0),
      status: r.status,
    };
  }

  private toProduct(r: Row, variants: any[]) {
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
      openingStock: 0,
      currentStock: variants.length > 0
        ? variants.reduce((sum, v) => sum + Number(v.currentStock ?? 0), 0)
        : Number(r.current_stock ?? 0),
      damagedStock: variants.length > 0
        ? variants.reduce((sum, v) => sum + Number(v.damagedStock ?? 0), 0)
        : Number(r.damaged_stock ?? 0),
      expiredStock: variants.length > 0
        ? variants.reduce((sum, v) => sum + Number(v.expiredStock ?? 0), 0)
        : Number(r.expired_stock ?? 0),
      minStock: Number(r.min_stock ?? 0),
      imageUrl: r.image_url ?? undefined,
      status: r.status,
      expiryTracking: Boolean(r.expiry_tracking),
      expiryDate: r.expiry_date ? String(r.expiry_date).slice(0, 10) : undefined,
      hasVariants: Boolean(r.has_variants),
      variants,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  private mapCatalog(r: Row): CatalogProductItem {
    const variant = r.variant_id != null;
    const variantLabel = variant
      ? [r.v_size, r.v_weight, r.v_color, r.v_packaging_qty].filter(Boolean).join(' / ') || String(r.v_sku)
      : null;
    const isActive =
      r.p_status === 'ACTIVE' && (!variant || r.v_status === 'ACTIVE');

    return {
      sellableKey: variant ? `VARIANT:${r.variant_id}` : `PRODUCT:${r.product_id}`,
      productId: String(r.product_id),
      variantId: r.variant_id ? String(r.variant_id) : null,
      name: String(r.name),
      variantLabel,
      sku: String(variant ? r.v_sku : r.p_sku),
      barcode: String(variant ? r.v_barcode : r.p_barcode),
      hsnCode: String(r.hsn_code),
      unit: String(r.unit),
      sellingPrice: Number(variant ? r.v_selling : r.p_selling),
      mrp: Number(variant ? r.v_mrp : r.p_mrp),
      purchasePrice: Number(variant ? r.v_purchase : r.p_purchase),
      gstRate: Number(r.gst_rate),
      isActive,
      availableStock: Number(r.stock ?? 0),
      categoryId: String(r.category_id),
      categoryName: String(r.category_name),
    };
  }
}

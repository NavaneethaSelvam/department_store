import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';
import { VariantDto } from './catalog.dto';
import { CatalogService } from './catalog.service';

@Controller('products/variants')
export class VariantsController {
  constructor(
    private readonly db: DataSource,
    private readonly catalog: CatalogService,
  ) {}

  @Get()
  async list(@Query('productId') productId: string | undefined, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'products.view');
    const rows = await this.db.query(
      `SELECT v.*, p.name AS product_name, p.unit AS parent_unit, p.gst_rate AS parent_gst_rate,
              p.min_stock AS parent_min_stock, COALESCE(i.current_stock, 0) AS current_stock,
              COALESCE(i.damaged_stock, 0) AS damaged_stock, COALESCE(i.expired_stock, 0) AS expired_stock
       FROM product_variants v
       INNER JOIN products p ON p.id = v.product_id
       LEFT JOIN inventory_stock i ON i.sellable_key = 'VARIANT:'||v.id
       ${productId ? 'WHERE v.product_id = $1' : ''}
       ORDER BY v.created_at DESC`,
      productId ? [productId] : [],
    );
    return {
      success: true,
      data: rows.map((r: Record<string, any>) => ({
        id: String(r.id),
        productId: String(r.product_id),
        productName: String(r.product_name),
        sku: String(r.sku),
        barcode: String(r.barcode),
        barcodeType: r.barcode_type,
        size: r.size ?? undefined,
        weight: r.weight ?? undefined,
        individualWeight: r.individual_weight == null ? undefined : Number(r.individual_weight),
        unit: String(r.parent_unit ?? r.unit),
        weightUnit: String(r.weight_unit ?? r.unit ?? r.parent_unit),
        parentUnit: String(r.parent_unit),
        gstRate: Number(r.parent_gst_rate ?? 0),
        packQuantity: r.pack_quantity == null ? undefined : Number(r.pack_quantity),
        color: r.color ?? undefined,
        packagingQty: r.packaging_qty ?? undefined,
        purchasePrice: Number(r.purchase_price),
        sellingPrice: Number(r.selling_price),
        mrp: Number(r.mrp),
        currentStock: Number(r.current_stock ?? 0),
        damagedStock: Number(r.damaged_stock ?? 0),
        expiredStock: Number(r.expired_stock ?? 0),
        minStock: Number(r.parent_min_stock ?? 0),
        status: r.status,
      })),
    };
  }

  @Post()
  async create(@Body() body: VariantDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'products.create');
    return {
      success: true,
      data: await this.catalog.createVariant(body, req.user, extractCorrelationId(req)),
    };
  }
}

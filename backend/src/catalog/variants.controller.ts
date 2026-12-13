import { Body, ConflictException, Controller, Get, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { assertPermission } from '../common/permissions.guard';
import { JwtPayload } from '../auth/auth.types';
import { VariantDto } from './catalog.dto';

@Controller('products/variants')
export class VariantsController {
  constructor(private readonly db: DataSource, private readonly audit: AuditService) {}
  @Get() async list(@Query('productId') productId: string | undefined, @Req() req: Request & { user: JwtPayload }) { assertPermission(req.user, 'products.view'); return { success: true, data: await this.db.query(`SELECT v.*,p.name product_name,COALESCE(i.current_stock,0) current_stock FROM product_variants v JOIN products p ON p.id=v.product_id LEFT JOIN inventory_stock i ON i.sellable_key='VARIANT:'||v.id ${productId ? 'WHERE v.product_id=$1' : ''} ORDER BY v.created_at DESC`, productId ? [productId] : []) }; }
  @Post() async create(@Body() body: VariantDto, @Req() req: Request & { user: JwtPayload }) { assertPermission(req.user, 'products.create'); const id = `VAR-${randomUUID()}`; try { const rows = await this.db.transaction(async manager => { const result = await manager.query(`INSERT INTO product_variants(id,product_id,sku,barcode,barcode_type,size,weight,color,packaging_qty,purchase_price,selling_price,mrp,min_stock,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`, [id, body.productId, body.sku ?? `SKU-${randomUUID().slice(0,8).toUpperCase()}`, body.barcode ?? `BC-${randomUUID().slice(0,10).toUpperCase()}`, body.barcodeType ?? 'CODE128', body.size ?? null, body.weight ?? null, body.color ?? null, body.packagingQty ?? null, Number(body.purchasePrice ?? 0), Number(body.sellingPrice ?? 0), Number(body.mrp ?? 0), Number(body.minStock ?? 0), body.status ?? 'ACTIVE']); await manager.query('UPDATE products SET has_variants=true,updated_at=now() WHERE id=$1', [body.productId]); await manager.query('INSERT INTO inventory_stock(sellable_key,product_id,variant_id) VALUES($1,$2,$3)', [`VARIANT:${id}`, body.productId, id]); await this.audit.log({ user: req.user, module: 'CATALOG', action: 'CREATE', entityType: 'PRODUCT_VARIANT', entityId: id, details: 'Created product variant', afterData: result[0] }, manager); return result[0]; }); return { success: true, data: rows }; } catch (error: any) { if (error?.code === '23505') throw new ConflictException('SKU or barcode already exists'); throw error; } }
}

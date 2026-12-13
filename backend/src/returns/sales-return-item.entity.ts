import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity({ name: 'sales_return_items' })
@Index('sales_return_items_return_idx', ['returnId'])
@Index('sales_return_items_sale_item_idx', ['saleItemId'])
export class SalesReturnItemEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'return_id', type: 'varchar', length: 64 })
  returnId!: string;

  @Column({ name: 'sale_item_id', type: 'varchar', length: 64 })
  saleItemId!: string;

  @Column({ name: 'sellable_key', type: 'varchar', length: 128 })
  sellableKey!: string;

  @Column({ name: 'product_id', type: 'varchar', length: 64 })
  productId!: string;

  @Column({ name: 'variant_id', type: 'varchar', length: 64, nullable: true })
  variantId!: string | null;

  @Column({ name: 'product_name', type: 'varchar', length: 200 })
  productName!: string;

  @Column({ type: 'varchar', length: 64 })
  sku!: string;

  @Column({ type: 'numeric', precision: 12, scale: 3 })
  quantity!: string;

  @Column({ name: 'unit_price', type: 'numeric', precision: 12, scale: 2 })
  unitPrice!: string;

  @Column({ name: 'discount_adjusted', type: 'numeric', precision: 12, scale: 2, default: 0 })
  discountAdjusted!: string;

  @Column({ name: 'taxable_refund', type: 'numeric', precision: 12, scale: 2, default: 0 })
  taxableRefund!: string;

  @Column({ name: 'gst_rate', type: 'numeric', precision: 5, scale: 2, default: 0 })
  gstRate!: string;

  @Column({ name: 'cgst_refund', type: 'numeric', precision: 12, scale: 2, default: 0 })
  cgstRefund!: string;

  @Column({ name: 'sgst_refund', type: 'numeric', precision: 12, scale: 2, default: 0 })
  sgstRefund!: string;

  @Column({ name: 'igst_refund', type: 'numeric', precision: 12, scale: 2, default: 0 })
  igstRefund!: string;

  @Column({ name: 'refund_amount', type: 'numeric', precision: 12, scale: 2 })
  refundAmount!: string;

  @Column({ type: 'varchar', length: 15 })
  condition!: 'SELLABLE' | 'DAMAGED';
}

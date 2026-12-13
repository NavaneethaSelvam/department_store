import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity({ name: 'sales_items' })
@Index('sales_items_sale_idx', ['saleId'])
export class SaleItemEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'sale_id', type: 'varchar', length: 64 })
  saleId!: string;

  @Column({ name: 'sellable_key', type: 'varchar', length: 128 })
  sellableKey!: string;

  @Column({ name: 'product_id', type: 'varchar', length: 64 })
  productId!: string;

  @Column({ name: 'variant_id', type: 'varchar', length: 64, nullable: true })
  variantId!: string | null;

  @Column({ name: 'product_name', type: 'varchar', length: 200 })
  productName!: string;

  @Column({ name: 'variant_label', type: 'varchar', length: 120, nullable: true })
  variantLabel!: string | null;

  @Column({ type: 'varchar', length: 64 })
  sku!: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  barcode!: string | null;

  @Column({ name: 'hsn_code', type: 'varchar', length: 20 })
  hsnCode!: string;

  @Column({ type: 'varchar', length: 30 })
  unit!: string;

  @Column({ type: 'numeric', precision: 12, scale: 3 })
  quantity!: string;

  @Column({ name: 'returned_qty', type: 'numeric', precision: 12, scale: 3, default: 0 })
  returnedQty!: string;

  @Column({ name: 'unit_price', type: 'numeric', precision: 12, scale: 2 })
  unitPrice!: string;

  @Column({ name: 'purchase_price', type: 'numeric', precision: 12, scale: 2, default: 0 })
  purchasePrice!: string;

  @Column({ name: 'discount_type', type: 'varchar', length: 10, default: 'FLAT' })
  discountType!: 'PERCENT' | 'FLAT';

  @Column({ name: 'discount_value', type: 'numeric', precision: 12, scale: 2, default: 0 })
  discountValue!: string;

  @Column({ name: 'item_discount_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  itemDiscountAmount!: string;

  @Column({ name: 'bill_discount_share', type: 'numeric', precision: 12, scale: 2, default: 0 })
  billDiscountShare!: string;

  @Column({ name: 'taxable_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  taxableAmount!: string;

  @Column({ name: 'gst_rate', type: 'numeric', precision: 5, scale: 2, default: 0 })
  gstRate!: string;

  @Column({ name: 'cgst_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  cgstAmount!: string;

  @Column({ name: 'sgst_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  sgstAmount!: string;

  @Column({ name: 'igst_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  igstAmount!: string;

  @Column({ name: 'line_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  lineTotal!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

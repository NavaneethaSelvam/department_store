import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'purchases' })
@Index('purchases_supplier_idx', ['supplierId', 'purchaseDate'])
export class PurchaseEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'purchase_number', type: 'varchar', length: 64, unique: true })
  purchaseNumber!: string;

  @Column({ name: 'supplier_id', type: 'varchar', length: 64 })
  supplierId!: string;

  @Column({ name: 'supplier_invoice_number', type: 'varchar', length: 120 })
  supplierInvoiceNumber!: string;

  @Column({ name: 'purchase_date', type: 'date' })
  purchaseDate!: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  subtotal!: string;

  @Column({ name: 'discount_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  discountTotal!: string;

  @Column({ name: 'gst_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  gstTotal!: string;

  @Column({ name: 'grand_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  grandTotal!: string;

  @Column({ name: 'paid_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  paidAmount!: string;

  @Column({ name: 'payment_status', type: 'varchar', length: 12, default: 'PENDING' })
  paymentStatus!: 'PAID' | 'PARTIAL' | 'PENDING';

  @Column({ type: 'varchar', length: 12, default: 'DRAFT' })
  status!: 'DRAFT' | 'RECEIVED' | 'CANCELLED';

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ name: 'created_by', type: 'varchar', length: 64 })
  createdBy!: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 128, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

@Entity({ name: 'purchase_items' })
@Index('purchase_items_purchase_idx', ['purchaseId'])
export class PurchaseItemEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'purchase_id', type: 'varchar', length: 64 })
  purchaseId!: string;

  @Column({ name: 'sellable_key', type: 'varchar', length: 128 })
  sellableKey!: string;

  @Column({ name: 'product_id', type: 'varchar', length: 64 })
  productId!: string;

  @Column({ name: 'variant_id', type: 'varchar', length: 64, nullable: true })
  variantId!: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 3 })
  quantity!: string;

  @Column({ name: 'purchase_price', type: 'numeric', precision: 12, scale: 2 })
  purchasePrice!: string;

  @Column({ name: 'gst_rate', type: 'numeric', precision: 5, scale: 2, default: 0 })
  gstRate!: string;

  @Column({ name: 'discount_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  discountAmount!: string;

  @Column({ name: 'line_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  lineTotal!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'sales' })
@Index('sales_created_at_idx', ['createdAt'])
@Index('sales_customer_idx', ['customerId'])
@Index('sales_cashier_idx', ['cashierId'])
export class SaleEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'invoice_number', type: 'varchar', length: 64, unique: true })
  invoiceNumber!: string;

  @Column({ name: 'cashier_id', type: 'varchar', length: 64 })
  cashierId!: string;

  @Column({ name: 'cashier_name', type: 'varchar', length: 120 })
  cashierName!: string;

  @Column({ name: 'customer_id', type: 'varchar', length: 64, nullable: true })
  customerId!: string | null;

  @Column({ name: 'customer_name', type: 'varchar', length: 120 })
  customerName!: string;

  @Column({ name: 'customer_mobile', type: 'varchar', length: 30, nullable: true })
  customerMobile!: string | null;

  @Column({ name: 'customer_gstin', type: 'varchar', length: 15, nullable: true })
  customerGstin!: string | null;

  @Column({ name: 'customer_state', type: 'varchar', length: 80, nullable: true })
  customerState!: string | null;

  @Column({ name: 'store_name_snapshot', type: 'varchar', length: 160 })
  storeNameSnapshot!: string;

  @Column({ name: 'store_address_snapshot', type: 'text' })
  storeAddressSnapshot!: string;

  @Column({ name: 'store_gstin_snapshot', type: 'varchar', length: 15 })
  storeGstinSnapshot!: string;

  @Column({ name: 'store_state_snapshot', type: 'varchar', length: 80 })
  storeStateSnapshot!: string;

  @Column({ name: 'store_state_code_snapshot', type: 'varchar', length: 4 })
  storeStateCodeSnapshot!: string;

  @Column({ name: 'invoice_footer_snapshot', type: 'text', default: '' })
  invoiceFooterSnapshot!: string;

  @Column({ name: 'is_inter_state', type: 'boolean', default: false })
  isInterState!: boolean;

  @Column({ name: 'gross_subtotal', type: 'numeric', precision: 12, scale: 2, default: 0 })
  grossSubtotal!: string;

  @Column({ name: 'item_discounts_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  itemDiscountsTotal!: string;

  @Column({ name: 'bill_discount_type', type: 'varchar', length: 10, default: 'FLAT' })
  billDiscountType!: 'PERCENT' | 'FLAT';

  @Column({ name: 'bill_discount_value', type: 'numeric', precision: 12, scale: 2, default: 0 })
  billDiscountValue!: string;

  @Column({ name: 'bill_discount_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  billDiscountAmount!: string;

  @Column({ name: 'total_discount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  totalDiscount!: string;

  @Column({ name: 'taxable_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  taxableTotal!: string;

  @Column({ name: 'cgst_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  cgstTotal!: string;

  @Column({ name: 'sgst_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  sgstTotal!: string;

  @Column({ name: 'igst_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  igstTotal!: string;

  @Column({ name: 'gst_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  gstTotal!: string;

  @Column({ name: 'round_off', type: 'numeric', precision: 12, scale: 2, default: 0 })
  roundOff!: string;

  @Column({ name: 'grand_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  grandTotal!: string;

  @Column({ name: 'paid_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  paidAmount!: string;

  @Column({ name: 'credit_amount', type: 'numeric', precision: 12, scale: 2, default: 0 })
  creditAmount!: string;

  @Column({ name: 'payment_method', type: 'varchar', length: 20 })
  paymentMethod!: string;

  @Column({ name: 'payment_status', type: 'varchar', length: 20, default: 'PAID' })
  paymentStatus!: string;

  @Column({ name: 'payment_reference', type: 'varchar', length: 120, nullable: true })
  paymentReference!: string | null;

  @Column({ name: 'amount_tendered', type: 'numeric', precision: 12, scale: 2, nullable: true })
  amountTendered!: string | null;

  @Column({ name: 'change_given', type: 'numeric', precision: 12, scale: 2, nullable: true })
  changeGiven!: string | null;

  @Column({ type: 'varchar', length: 25, default: 'COMPLETED' })
  status!: string;

  @Column({ name: 'reprint_count', type: 'integer', default: 0 })
  reprintCount!: number;

  @Column({ name: 'inventory_sync_status', type: 'varchar', length: 30, default: 'PENDING_INTEGRATION' })
  inventorySyncStatus!: string;

  @Column({ name: 'inventory_sync_note', type: 'text', nullable: true })
  inventorySyncNote!: string | null;

  @Column({ name: 'cancelled_reason', type: 'text', nullable: true })
  cancelledReason!: string | null;

  @Column({ name: 'cancelled_by', type: 'varchar', length: 120, nullable: true })
  cancelledBy!: string | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt!: Date | null;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 128, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

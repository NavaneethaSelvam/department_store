import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'returns' })
@Index('returns_sale_idx', ['saleId'])
export class SalesReturnEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'return_number', type: 'varchar', length: 64, unique: true })
  returnNumber!: string;

  @Column({ name: 'sale_id', type: 'varchar', length: 64 })
  saleId!: string;

  @Column({ name: 'invoice_number', type: 'varchar', length: 64 })
  invoiceNumber!: string;

  @Column({ name: 'customer_id', type: 'varchar', length: 64, nullable: true })
  customerId!: string | null;

  @Column({ name: 'customer_name', type: 'varchar', length: 120 })
  customerName!: string;

  @Column({ type: 'varchar', length: 255 })
  reason!: string;

  @Column({ name: 'return_date', type: 'date' })
  returnDate!: string;

  @Column({ name: 'taxable_refund_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  taxableRefundTotal!: string;

  @Column({ name: 'cgst_refund_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  cgstRefundTotal!: string;

  @Column({ name: 'sgst_refund_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  sgstRefundTotal!: string;

  @Column({ name: 'igst_refund_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  igstRefundTotal!: string;

  @Column({ name: 'total_refund_amount', type: 'numeric', precision: 12, scale: 2 })
  totalRefundAmount!: string;

  @Column({ type: 'varchar', length: 25, default: 'PENDING_APPROVAL' })
  status!: 'PENDING_APPROVAL' | 'APPROVED' | 'REFUNDED' | 'REJECTED';

  @Column({ name: 'inventory_sync_status', type: 'varchar', length: 30, default: 'PENDING_INTEGRATION' })
  inventorySyncStatus!: string;

  @Column({ name: 'inventory_sync_note', type: 'text', nullable: true })
  inventorySyncNote!: string | null;

  @Column({ name: 'processed_by', type: 'varchar', length: 64 })
  processedBy!: string;

  @Column({ name: 'processed_by_name', type: 'varchar', length: 120 })
  processedByName!: string;

  @Column({ name: 'approved_by', type: 'varchar', length: 64, nullable: true })
  approvedBy!: string | null;

  @Column({ name: 'approved_by_name', type: 'varchar', length: 120, nullable: true })
  approvedByName!: string | null;

  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  approvedAt!: Date | null;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 128, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

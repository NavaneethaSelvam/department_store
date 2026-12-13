import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'expenses' })
@Index('expenses_category_idx', ['categoryName'])
export class ExpenseEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'category_id', type: 'varchar', length: 64, nullable: true })
  categoryId!: string | null;

  @Column({ name: 'category_name', type: 'varchar', length: 80 })
  categoryName!: string;

  @Column({ type: 'varchar', length: 255 })
  description!: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  @Column({ name: 'payment_method', type: 'varchar', length: 20 })
  paymentMethod!: 'CASH' | 'UPI' | 'GOOGLE_PAY' | 'PHONEPE' | 'CARD';

  @Column({ name: 'expense_date', type: 'date' })
  expenseDate!: string;

  @Column({ name: 'reference_number', type: 'varchar', length: 120, nullable: true })
  referenceNumber!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ name: 'attachment_url', type: 'text', nullable: true })
  attachmentUrl!: string | null;

  @Column({ type: 'varchar', length: 20, default: 'DRAFT' })
  status!: 'DRAFT' | 'APPROVED' | 'POSTED' | 'REJECTED';

  @Column({ name: 'accounting_sync_status', type: 'varchar', length: 30, default: 'NOT_INTEGRATED' })
  accountingSyncStatus!: string;

  @Column({ name: 'recorded_by', type: 'varchar', length: 64 })
  recordedBy!: string;

  @Column({ name: 'recorded_by_name', type: 'varchar', length: 120 })
  recordedByName!: string;

  @Column({ name: 'approved_by', type: 'varchar', length: 64, nullable: true })
  approvedBy!: string | null;

  @Column({ name: 'approved_by_name', type: 'varchar', length: 120, nullable: true })
  approvedByName!: string | null;

  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  approvedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

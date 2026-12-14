import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'suppliers' })
@Index('suppliers_mobile_uq', ['mobile'], { unique: true })
@Index('suppliers_status_idx', ['status'])
export class SupplierEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 160 })
  name!: string;

  @Column({ name: 'contact_person', type: 'varchar', length: 120, default: '' })
  contactPerson!: string;

  @Column({ type: 'varchar', length: 30 })
  mobile!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email!: string | null;

  @Column({ type: 'text', nullable: true })
  address!: string | null;

  @Column({ type: 'varchar', length: 15, nullable: true })
  gstin!: string | null;

  @Column({ name: 'opening_balance', type: 'numeric', precision: 12, scale: 2, default: 0 })
  openingBalance!: string;

  @Column({ name: 'outstanding_balance', type: 'numeric', precision: 12, scale: 2, default: 0 })
  outstandingBalance!: string;

  @Column({ type: 'varchar', length: 10, default: 'ACTIVE' })
  status!: 'ACTIVE' | 'INACTIVE';

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

@Entity({ name: 'supplier_payments' })
@Index('supplier_payments_supplier_idx', ['supplierId', 'paidAt'])
export class SupplierPaymentEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'supplier_id', type: 'varchar', length: 64 })
  supplierId!: string;

  @Column({ name: 'purchase_id', type: 'varchar', length: 64, nullable: true })
  purchaseId!: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  @Column({ type: 'varchar', length: 20 })
  method!: 'CASH' | 'UPI' | 'GOOGLE_PAY' | 'PHONEPE' | 'CARD';

  @Column({ name: 'reference_number', type: 'varchar', length: 120, nullable: true })
  referenceNumber!: string | null;

  @Column({ name: 'recorded_by', type: 'varchar', length: 64 })
  recordedBy!: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 128, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @CreateDateColumn({ name: 'paid_at', type: 'timestamptz' })
  paidAt!: Date;
}

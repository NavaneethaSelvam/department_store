import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity({ name: 'payments' })
@Index('payments_sale_idx', ['saleId'])
@Index('payments_customer_idx', ['customerId'])
export class PaymentEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'receipt_number', type: 'varchar', length: 64, unique: true })
  receiptNumber!: string;

  @Column({ name: 'payment_type', type: 'varchar', length: 25 })
  paymentType!: 'SALE_PAYMENT' | 'CUSTOMER_CREDIT' | 'REFUND';

  @Column({ name: 'sale_id', type: 'varchar', length: 64, nullable: true })
  saleId!: string | null;

  @Column({ name: 'customer_id', type: 'varchar', length: 64, nullable: true })
  customerId!: string | null;

  @Column({ type: 'varchar', length: 20 })
  method!: 'CASH' | 'UPI' | 'GOOGLE_PAY' | 'PHONEPE' | 'CARD';

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  @Column({ name: 'reference_number', type: 'varchar', length: 120, nullable: true })
  referenceNumber!: string | null;

  @Column({ type: 'varchar', length: 25, default: 'RECORDED' })
  status!: 'RECORDED' | 'PENDING_VERIFICATION' | 'REVERSED';

  @Column({ name: 'gateway_verified', type: 'boolean', default: false })
  gatewayVerified!: boolean;

  @Column({ name: 'verification_note', type: 'text', nullable: true })
  verificationNote!: string | null;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ name: 'recorded_by', type: 'varchar', length: 64 })
  recordedBy!: string;

  @Column({ name: 'recorded_by_name', type: 'varchar', length: 120 })
  recordedByName!: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 128, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @Column({ name: 'paid_at', type: 'timestamptz' })
  paidAt!: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

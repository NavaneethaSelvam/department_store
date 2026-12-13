import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity({ name: 'return_refunds' })
export class ReturnRefundEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'return_id', type: 'varchar', length: 64, unique: true })
  returnId!: string;

  @Column({ name: 'payment_id', type: 'varchar', length: 64, nullable: true })
  paymentId!: string | null;

  @Column({ name: 'refund_method', type: 'varchar', length: 20 })
  refundMethod!: 'CASH' | 'UPI' | 'GOOGLE_PAY' | 'PHONEPE' | 'CARD' | 'CREDIT_ADJUSTMENT';

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  @Column({ name: 'reference_number', type: 'varchar', length: 120, nullable: true })
  referenceNumber!: string | null;

  @Column({ name: 'refunded_by', type: 'varchar', length: 64 })
  refundedBy!: string;

  @Column({ name: 'refunded_by_name', type: 'varchar', length: 120 })
  refundedByName!: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 128, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @Column({ name: 'refunded_at', type: 'timestamptz' })
  refundedAt!: Date;
}

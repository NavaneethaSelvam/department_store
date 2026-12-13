import { Column, CreateDateColumn, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity({ name: 'payment_allocations' })
@Index('payment_allocations_payment_idx', ['paymentId'])
@Index('payment_allocations_sale_idx', ['saleId'])
export class PaymentAllocationEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'payment_id', type: 'varchar', length: 64 })
  paymentId!: string;

  @Column({ name: 'sale_id', type: 'varchar', length: 64 })
  saleId!: string;

  @Column({ name: 'allocated_amount', type: 'numeric', precision: 12, scale: 2 })
  allocatedAmount!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

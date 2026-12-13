import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'held_bills' })
export class HeldBillEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  label!: string;

  @Column({ name: 'customer_id', type: 'varchar', length: 64, nullable: true })
  customerId!: string | null;

  @Column({ name: 'customer_name', type: 'varchar', length: 120, default: 'Walk-in Customer' })
  customerName!: string;

  @Column({ type: 'jsonb' })
  items!: unknown[];

  @Column({ name: 'bill_discount_type', type: 'varchar', length: 10, default: 'FLAT' })
  billDiscountType!: 'PERCENT' | 'FLAT';

  @Column({ name: 'bill_discount_value', type: 'numeric', precision: 12, scale: 2, default: 0 })
  billDiscountValue!: string;

  @Column({ name: 'is_inter_state', type: 'boolean', default: false })
  isInterState!: boolean;

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ name: 'held_by', type: 'varchar', length: 64 })
  heldBy!: string;

  @Column({ name: 'held_by_name', type: 'varchar', length: 120 })
  heldByName!: string;

  @Column({ type: 'varchar', length: 20, default: 'HELD' })
  status!: 'HELD' | 'RESUMED' | 'DISCARDED';

  @CreateDateColumn({ name: 'held_at', type: 'timestamptz' })
  heldAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

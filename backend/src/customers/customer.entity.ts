import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'customers' })
@Index('customers_mobile_normalized_uq', ['mobileNormalized'], { unique: true })
export class CustomerEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 30 })
  mobile!: string;

  @Column({ name: 'mobile_normalized', type: 'varchar', length: 10 })
  mobileNormalized!: string;

  @Column({ name: 'customer_type', type: 'varchar', length: 3, default: 'B2C' })
  customerType!: 'B2B' | 'B2C';

  @Column({ type: 'varchar', length: 255, nullable: true })
  email!: string | null;

  @Column({ type: 'text', nullable: true })
  address!: string | null;

  @Column({ type: 'varchar', length: 15, nullable: true })
  gstin!: string | null;

  @Column({ name: 'credit_enabled', type: 'boolean', default: false })
  creditEnabled!: boolean;

  @Column({ name: 'credit_limit', type: 'numeric', precision: 12, scale: 2, default: 0 })
  creditLimit!: string;

  @Column({ name: 'outstanding_balance', type: 'numeric', precision: 12, scale: 2, default: 0 })
  outstandingBalance!: string;

  @Column({ type: 'varchar', length: 10, default: 'ACTIVE' })
  status!: 'ACTIVE' | 'INACTIVE';

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

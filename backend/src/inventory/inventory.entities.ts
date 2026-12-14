import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'inventory_stock' })
@Index('inventory_product_idx', ['productId'])
@Index('inventory_low_stock_idx', ['currentStock'])
export class InventoryStockEntity {
  @PrimaryColumn({ name: 'sellable_key', type: 'varchar', length: 128 })
  sellableKey!: string;

  @Column({ name: 'product_id', type: 'varchar', length: 64 })
  productId!: string;

  @Column({ name: 'variant_id', type: 'varchar', length: 64, nullable: true })
  variantId!: string | null;

  @Column({ name: 'current_stock', type: 'numeric', precision: 12, scale: 3, default: 0 })
  currentStock!: string;

  @Column({ name: 'damaged_stock', type: 'numeric', precision: 12, scale: 3, default: 0 })
  damagedStock!: string;

  @Column({ name: 'expired_stock', type: 'numeric', precision: 12, scale: 3, default: 0 })
  expiredStock!: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

@Entity({ name: 'stock_movements' })
@Index('stock_movements_sellable_idx', ['sellableKey', 'createdAt'])
@Index('stock_movements_type_idx', ['movementType', 'createdAt'])
export class StockMovementEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'sellable_key', type: 'varchar', length: 128 })
  sellableKey!: string;

  @Column({ name: 'product_id', type: 'varchar', length: 64 })
  productId!: string;

  @Column({ name: 'variant_id', type: 'varchar', length: 64, nullable: true })
  variantId!: string | null;

  @Column({ name: 'movement_type', type: 'varchar', length: 30 })
  movementType!: string;

  @Column({ name: 'previous_stock', type: 'numeric', precision: 12, scale: 3 })
  previousStock!: string;

  @Column({ name: 'added_qty', type: 'numeric', precision: 12, scale: 3, default: 0 })
  addedQty!: string;

  @Column({ name: 'reduced_qty', type: 'numeric', precision: 12, scale: 3, default: 0 })
  reducedQty!: string;

  @Column({ name: 'current_stock', type: 'numeric', precision: 12, scale: 3 })
  currentStock!: string;

  @Column({ type: 'varchar', length: 128 })
  reference!: string;

  @Column({ type: 'text', nullable: true })
  reason!: string | null;

  @Column({ name: 'user_id', type: 'varchar', length: 64, nullable: true })
  userId!: string | null;

  @Column({ name: 'user_name', type: 'varchar', length: 120, default: '' })
  userName!: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 128, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

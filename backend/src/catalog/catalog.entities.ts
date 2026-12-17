import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'categories' })
export class CategoryEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 120, unique: true })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  subcategories!: Array<{ id: string; name: string; status: 'ACTIVE' | 'INACTIVE' }>;

  @Column({ type: 'varchar', length: 10, default: 'ACTIVE' })
  status!: 'ACTIVE' | 'INACTIVE';

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

@Entity({ name: 'brands' })
export class BrandEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 120, unique: true })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'varchar', length: 10, default: 'ACTIVE' })
  status!: 'ACTIVE' | 'INACTIVE';

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

@Entity({ name: 'products' })
@Index('products_category_idx', ['categoryId', 'status'])
@Index('products_brand_idx', ['brandId', 'status'])
export class ProductEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ name: 'category_id', type: 'varchar', length: 64 })
  categoryId!: string;

  @Column({ name: 'subcategory_id', type: 'varchar', length: 64, nullable: true })
  subcategoryId!: string | null;

  @Column({ name: 'brand_id', type: 'varchar', length: 64 })
  brandId!: string;

  @Column({ name: 'hsn_code', type: 'varchar', length: 20 })
  hsnCode!: string;

  @Column({ type: 'varchar', length: 64, unique: true })
  sku!: string;

  @Column({ type: 'varchar', length: 64, unique: true })
  barcode!: string;

  @Column({ name: 'barcode_type', type: 'varchar', length: 10, default: 'CODE128' })
  barcodeType!: 'CODE128' | 'EAN13' | 'EAN8';

  @Column({ name: 'purchase_price', type: 'numeric', precision: 12, scale: 2, default: 0 })
  purchasePrice!: string;

  @Column({ name: 'selling_price', type: 'numeric', precision: 12, scale: 2, default: 0 })
  sellingPrice!: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  mrp!: string;

  @Column({ name: 'gst_rate', type: 'numeric', precision: 5, scale: 2, default: 0 })
  gstRate!: string;

  @Column({ type: 'varchar', length: 30 })
  unit!: string;

  @Column({ name: 'weight_unit', type: 'varchar', length: 30, nullable: true })
  weightUnit!: string | null;

  @Column({ name: 'individual_weight', type: 'numeric', precision: 12, scale: 3, nullable: true })
  individualWeight!: string | null;

  @Column({ name: 'min_stock', type: 'numeric', precision: 12, scale: 3, default: 0 })
  minStock!: string;

  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl!: string | null;

  @Column({ type: 'varchar', length: 10, default: 'ACTIVE' })
  status!: 'ACTIVE' | 'INACTIVE';

  @Column({ name: 'expiry_tracking', type: 'boolean', default: false })
  expiryTracking!: boolean;

  @Column({ name: 'expiry_date', type: 'date', nullable: true })
  expiryDate!: string | null;

  @Column({ name: 'has_variants', type: 'boolean', default: false })
  hasVariants!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

@Entity({ name: 'product_variants' })
@Index('variants_product_idx', ['productId', 'status'])
export class ProductVariantEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'product_id', type: 'varchar', length: 64 })
  productId!: string;

  @Column({ name: 'variant_name', type: 'varchar', length: 200, default: '' })
  variantName!: string;

  @Column({ type: 'varchar', length: 64, unique: true })
  sku!: string;

  @Column({ type: 'varchar', length: 64, unique: true })
  barcode!: string;

  @Column({ name: 'barcode_type', type: 'varchar', length: 10, default: 'CODE128' })
  barcodeType!: 'CODE128' | 'EAN13' | 'EAN8';

  @Column({ type: 'varchar', length: 80, nullable: true })
  size!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  weight!: string | null;

  @Column({ name: 'individual_weight', type: 'numeric', precision: 12, scale: 3, nullable: true })
  individualWeight!: string | null;

  @Column({ type: 'varchar', length: 30, nullable: true })
  unit!: string | null;

  @Column({ name: 'gst_rate', type: 'numeric', precision: 5, scale: 2, nullable: true })
  gstRate!: string | null;

  @Column({ name: 'pack_quantity', type: 'numeric', precision: 12, scale: 3, nullable: true })
  packQuantity!: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  color!: string | null;

  @Column({ name: 'packaging_qty', type: 'varchar', length: 80, nullable: true })
  packagingQty!: string | null;

  @Column({ name: 'purchase_price', type: 'numeric', precision: 12, scale: 2, default: 0 })
  purchasePrice!: string;

  @Column({ name: 'selling_price', type: 'numeric', precision: 12, scale: 2, default: 0 })
  sellingPrice!: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  mrp!: string;

  @Column({ name: 'min_stock', type: 'numeric', precision: 12, scale: 3, default: 0 })
  minStock!: string;

  @Column({ type: 'varchar', length: 10, default: 'ACTIVE' })
  status!: 'ACTIVE' | 'INACTIVE';

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

@Entity({ name: 'barcode_print_jobs' })
@Index('barcode_print_jobs_printed_idx', ['printedAt'])
export class BarcodePrintJobEntity {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  template!: '25x15' | '40x25' | '50x30';

  @Column({ name: 'printer_name', type: 'varchar', length: 120, default: '' })
  printerName!: string;

  @Column({ name: 'total_labels', type: 'integer' })
  totalLabels!: number;

  @Column({ type: 'jsonb' })
  items!: unknown[];

  @Column({ name: 'is_reprint', type: 'boolean', default: false })
  isReprint!: boolean;

  @Column({ name: 'printed_by', type: 'varchar', length: 64, nullable: true })
  printedBy!: string | null;

  @Column({ name: 'printed_by_name', type: 'varchar', length: 120, default: '' })
  printedByName!: string;

  @CreateDateColumn({ name: 'printed_at', type: 'timestamptz' })
  printedAt!: Date;
}

import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductVariantAttributes1710000005000 implements MigrationInterface {
  name = 'AddProductVariantAttributes1710000005000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE product_variants
      ADD COLUMN IF NOT EXISTS individual_weight numeric(12,3),
      ADD COLUMN IF NOT EXISTS weight_unit varchar(10),
      ADD COLUMN IF NOT EXISTS unit varchar(30),
      ADD COLUMN IF NOT EXISTS gst_rate numeric(5,2),
      ADD COLUMN IF NOT EXISTS pack_quantity numeric(12,3)`);
    await q.query(`ALTER TABLE product_variants
      ADD CONSTRAINT product_variants_individual_weight_check CHECK (individual_weight IS NULL OR individual_weight > 0),
      ADD CONSTRAINT product_variants_weight_unit_check CHECK (weight_unit IS NULL OR weight_unit IN ('g','kg','ml','L')),
      ADD CONSTRAINT product_variants_gst_rate_check CHECK (gst_rate IS NULL OR (gst_rate >= 0 AND gst_rate <= 100))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE product_variants
      DROP CONSTRAINT IF EXISTS product_variants_gst_rate_check,
      DROP CONSTRAINT IF EXISTS product_variants_weight_unit_check,
      DROP CONSTRAINT IF EXISTS product_variants_individual_weight_check,
      DROP COLUMN IF EXISTS pack_quantity,
      DROP COLUMN IF EXISTS gst_rate,
      DROP COLUMN IF EXISTS unit,
      DROP COLUMN IF EXISTS weight_unit,
      DROP COLUMN IF EXISTS individual_weight`);
  }
}

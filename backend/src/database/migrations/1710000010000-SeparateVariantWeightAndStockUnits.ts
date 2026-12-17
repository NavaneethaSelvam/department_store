import { MigrationInterface, QueryRunner } from 'typeorm';

export class SeparateVariantWeightAndStockUnits1710000010000 implements MigrationInterface {
  name = 'SeparateVariantWeightAndStockUnits1710000010000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE product_variants
      DROP CONSTRAINT IF EXISTS product_variants_weight_unit_check,
      ALTER COLUMN weight_unit TYPE varchar(30)
    `);
    await queryRunner.query(`
      UPDATE product_variants AS variant
      SET weight_unit = COALESCE(NULLIF(variant.weight_unit, ''), NULLIF(variant.unit, ''), product.unit),
          unit = product.unit
      FROM products AS product
      WHERE product.id = variant.product_id
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE product_variants
      SET unit = COALESCE(NULLIF(weight_unit, ''), unit),
          weight_unit = CASE lower(weight_unit)
            WHEN 'g' THEN 'g'
            WHEN 'kg' THEN 'kg'
            WHEN 'ml' THEN 'ml'
            WHEN 'l' THEN 'L'
            ELSE NULL
          END
    `);
    await queryRunner.query(`
      ALTER TABLE product_variants
      ALTER COLUMN weight_unit TYPE varchar(10),
      ADD CONSTRAINT product_variants_weight_unit_check
        CHECK (weight_unit IS NULL OR weight_unit IN ('g','kg','ml','L'))
    `);
  }
}

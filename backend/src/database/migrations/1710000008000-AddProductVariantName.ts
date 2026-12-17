import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductVariantName1710000008000 implements MigrationInterface {
  name = 'AddProductVariantName1710000008000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE product_variants
      ADD COLUMN IF NOT EXISTS variant_name varchar(200) NOT NULL DEFAULT ''`);
    await queryRunner.query(`UPDATE product_variants
      SET variant_name = COALESCE(
        NULLIF(concat_ws(' / ',
          NULLIF(btrim(size), ''),
          NULLIF(btrim(weight), ''),
          NULLIF(btrim(color), ''),
          NULLIF(btrim(packaging_qty), '')
        ), ''),
        sku
      )
      WHERE btrim(variant_name) = ''`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE product_variants DROP COLUMN IF EXISTS variant_name');
  }
}

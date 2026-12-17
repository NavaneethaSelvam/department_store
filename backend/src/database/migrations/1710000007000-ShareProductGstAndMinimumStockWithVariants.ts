import { MigrationInterface, QueryRunner } from 'typeorm';

export class ShareProductGstAndMinimumStockWithVariants1710000007000 implements MigrationInterface {
  name = 'ShareProductGstAndMinimumStockWithVariants1710000007000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`WITH selected_variant AS (
      SELECT DISTINCT ON (variant.product_id)
        variant.product_id,
        COALESCE(variant.gst_rate, product.gst_rate, 0) AS gst_rate,
        COALESCE(variant.min_stock, product.min_stock, 0) AS min_stock
      FROM product_variants variant
      INNER JOIN products product ON product.id = variant.product_id
      WHERE product.has_variants = true
      ORDER BY variant.product_id, (variant.status = 'ACTIVE') DESC, variant.created_at, variant.id
    )
    UPDATE products product
    SET gst_rate = selected_variant.gst_rate,
        min_stock = selected_variant.min_stock,
        updated_at = now()
    FROM selected_variant
    WHERE product.id = selected_variant.product_id`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE products
      SET gst_rate = 0, min_stock = 0, updated_at = now()
      WHERE has_variants = true`);
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

export class MakeVariantTaxAndStockSkuUnique1710000006000 implements MigrationInterface {
  name = 'MakeVariantTaxAndStockSkuUnique1710000006000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`DO $$
    BEGIN
      IF EXISTS (
        SELECT lower(sku)
        FROM (
          SELECT sku FROM products
          UNION ALL
          SELECT sku FROM product_variants
        ) all_skus
        GROUP BY lower(sku)
        HAVING COUNT(*) > 1
      ) THEN
        RAISE EXCEPTION 'Duplicate product or variant SKUs must be resolved before applying migration 1710000006000';
      END IF;
    END $$`);

    await q.query(`CREATE TABLE product_sku_registry (
      sku_normalized varchar(64) PRIMARY KEY,
      entity_type varchar(16) NOT NULL CHECK (entity_type IN ('PRODUCT', 'VARIANT')),
      entity_id varchar(64) NOT NULL,
      UNIQUE (entity_type, entity_id)
    )`);
    await q.query(`INSERT INTO product_sku_registry (sku_normalized, entity_type, entity_id)
      SELECT lower(sku), 'PRODUCT', id FROM products
      UNION ALL
      SELECT lower(sku), 'VARIANT', id FROM product_variants`);

    await q.query(`CREATE FUNCTION sync_product_sku_registry() RETURNS trigger AS $$
    DECLARE
      entity_kind varchar(16) := TG_ARGV[0];
    BEGIN
      IF TG_OP = 'DELETE' THEN
        DELETE FROM product_sku_registry
        WHERE entity_type = entity_kind AND entity_id = OLD.id;
        RETURN OLD;
      END IF;

      IF TG_OP = 'UPDATE' AND lower(OLD.sku) <> lower(NEW.sku) THEN
        DELETE FROM product_sku_registry
        WHERE entity_type = entity_kind AND entity_id = OLD.id;
      END IF;

      INSERT INTO product_sku_registry (sku_normalized, entity_type, entity_id)
      VALUES (lower(NEW.sku), entity_kind, NEW.id)
      ON CONFLICT (sku_normalized) DO UPDATE
        SET entity_type = EXCLUDED.entity_type, entity_id = EXCLUDED.entity_id
        WHERE product_sku_registry.entity_type = EXCLUDED.entity_type
          AND product_sku_registry.entity_id = EXCLUDED.entity_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'SKU "%" is already in use', NEW.sku
          USING ERRCODE = '23505', CONSTRAINT = 'product_sku_registry_pkey';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql`);
    await q.query(`CREATE TRIGGER products_sku_registry_trigger
      BEFORE INSERT OR UPDATE OF sku ON products
      FOR EACH ROW EXECUTE FUNCTION sync_product_sku_registry('PRODUCT')`);
    await q.query(`CREATE TRIGGER product_variants_sku_registry_trigger
      BEFORE INSERT OR UPDATE OF sku ON product_variants
      FOR EACH ROW EXECUTE FUNCTION sync_product_sku_registry('VARIANT')`);
    await q.query(`CREATE TRIGGER products_sku_registry_delete_trigger
      BEFORE DELETE ON products
      FOR EACH ROW EXECUTE FUNCTION sync_product_sku_registry('PRODUCT')`);
    await q.query(`CREATE TRIGGER product_variants_sku_registry_delete_trigger
      BEFORE DELETE ON product_variants
      FOR EACH ROW EXECUTE FUNCTION sync_product_sku_registry('VARIANT')`);
    await q.query('CREATE UNIQUE INDEX products_sku_lower_uq ON products (lower(sku))');
    await q.query('CREATE UNIQUE INDEX product_variants_sku_lower_uq ON product_variants (lower(sku))');

    await q.query(`UPDATE product_variants pv
      SET gst_rate = p.gst_rate
      FROM products p
      WHERE pv.product_id = p.id AND pv.gst_rate IS NULL`);
    await q.query(`WITH legacy_weights AS (
      SELECT id, regexp_match(weight, '^\\s*([0-9]+(?:\\.[0-9]+)?)\\s*(g|kg|ml|l)\\s*$', 'i') AS parsed
      FROM product_variants
      WHERE individual_weight IS NULL AND weight IS NOT NULL
    )
    UPDATE product_variants pv
    SET individual_weight = (legacy_weights.parsed[1])::numeric,
        weight_unit = CASE lower(legacy_weights.parsed[2])
          WHEN 'l' THEN 'L'
          ELSE lower(legacy_weights.parsed[2])
        END
    FROM legacy_weights
    WHERE legacy_weights.id = pv.id AND legacy_weights.parsed IS NOT NULL
      AND (legacy_weights.parsed[1])::numeric > 0`);

  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX IF EXISTS product_variants_sku_lower_uq');
    await q.query('DROP INDEX IF EXISTS products_sku_lower_uq');
    await q.query('DROP TRIGGER IF EXISTS product_variants_sku_registry_delete_trigger ON product_variants');
    await q.query('DROP TRIGGER IF EXISTS products_sku_registry_delete_trigger ON products');
    await q.query('DROP TRIGGER IF EXISTS product_variants_sku_registry_trigger ON product_variants');
    await q.query('DROP TRIGGER IF EXISTS products_sku_registry_trigger ON products');
    await q.query('DROP FUNCTION IF EXISTS sync_product_sku_registry()');
    await q.query('DROP TABLE IF EXISTS product_sku_registry');
  }
}

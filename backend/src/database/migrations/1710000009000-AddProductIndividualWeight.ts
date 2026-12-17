import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductIndividualWeight1710000009000 implements MigrationInterface {
  name = 'AddProductIndividualWeight1710000009000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE products
      ADD COLUMN IF NOT EXISTS individual_weight numeric(12,3)`);
    await queryRunner.query(`DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'products_individual_weight_check'
      ) THEN
        ALTER TABLE products
          ADD CONSTRAINT products_individual_weight_check
          CHECK (individual_weight IS NULL OR individual_weight > 0);
      END IF;
    END $$`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE products
      DROP CONSTRAINT IF EXISTS products_individual_weight_check,
      DROP COLUMN IF EXISTS individual_weight`);
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductWeightUnit1710000011000 implements MigrationInterface {
  name = 'AddProductWeightUnit1710000011000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE products
      ADD COLUMN IF NOT EXISTS weight_unit varchar(30)
    `);
    await queryRunner.query(`
      UPDATE products
      SET weight_unit = unit
      WHERE weight_unit IS NULL
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE products
      DROP COLUMN IF EXISTS weight_unit
    `);
  }
}

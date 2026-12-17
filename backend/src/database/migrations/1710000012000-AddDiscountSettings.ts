import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDiscountSettings1710000012000 implements MigrationInterface {
  name = 'AddDiscountSettings1710000012000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE store_settings
      ADD COLUMN discount_settings jsonb NOT NULL
      DEFAULT '{"individualProduct":{"enabled":true,"type":"PERCENT","maxPercentage":10,"maxFlatAmount":50},"overallBill":{"enabled":true,"type":"PERCENT","maxPercentage":20,"maxFlatAmount":200}}'::jsonb
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE store_settings DROP COLUMN discount_settings');
  }
}

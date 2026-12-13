import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCustomers1710000001000 implements MigrationInterface {
  name = 'CreateCustomers1710000001000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE customers (id varchar(64) PRIMARY KEY, name varchar(120) NOT NULL, mobile varchar(30) NOT NULL, mobile_normalized varchar(10) NOT NULL, customer_type varchar(3) NOT NULL DEFAULT 'B2C' CHECK (customer_type IN ('B2B','B2C')), email varchar(255), address text, gstin varchar(15), credit_enabled boolean NOT NULL DEFAULT false, credit_limit numeric(12,2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0), outstanding_balance numeric(12,2) NOT NULL DEFAULT 0 CHECK (outstanding_balance >= 0), status varchar(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT customers_mobile_normalized_format_ck CHECK (mobile_normalized ~ '^[0-9]{10}$'))`);
    await queryRunner.query('CREATE UNIQUE INDEX customers_mobile_normalized_uq ON customers(mobile_normalized)');
    await queryRunner.query('CREATE INDEX customers_status_type_idx ON customers(status, customer_type)');
  }
  async down(queryRunner: QueryRunner): Promise<void> { await queryRunner.query('DROP TABLE customers'); }
}

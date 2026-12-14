import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUsersPinRolesAndBarcodeJobs1710000004000 implements MigrationInterface {
  name = 'AddUsersPinRolesAndBarcodeJobs1710000004000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE users
         ADD COLUMN IF NOT EXISTS pin_code varchar(255),
         ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`,
    );

    await q.query(`
      CREATE TABLE IF NOT EXISTS role_permissions (
        role_id varchar(30) PRIMARY KEY CHECK (role_id IN ('SUPER_ADMIN','STORE_MANAGER','CASHIER','INVENTORY_STAFF')),
        permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await q.query(`
      CREATE TABLE IF NOT EXISTS barcode_print_jobs (
        id varchar(64) PRIMARY KEY,
        template varchar(20) NOT NULL CHECK (template IN ('25x15','40x25','50x30')),
        printer_name varchar(120) NOT NULL DEFAULT '',
        total_labels integer NOT NULL CHECK (total_labels > 0),
        items jsonb NOT NULL,
        is_reprint boolean NOT NULL DEFAULT false,
        printed_by varchar(64) REFERENCES users(id),
        printed_by_name varchar(120) NOT NULL DEFAULT '',
        printed_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await q.query(
      'CREATE INDEX IF NOT EXISTS barcode_print_jobs_printed_idx ON barcode_print_jobs(printed_at DESC)',
    );
    await q.query(
      'CREATE INDEX IF NOT EXISTS supplier_payments_supplier_idx ON supplier_payments(supplier_id, paid_at DESC)',
    );
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS barcode_print_jobs');
    await q.query('DROP TABLE IF EXISTS role_permissions');
    await q.query(
      'ALTER TABLE users DROP COLUMN IF EXISTS updated_at, DROP COLUMN IF EXISTS pin_code',
    );
  }
}

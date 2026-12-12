import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsersForAuthentication1710000000000 implements MigrationInterface {
  name = 'CreateUsersForAuthentication1710000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE users (id varchar(64) PRIMARY KEY, name varchar(120) NOT NULL, email varchar(255) NOT NULL UNIQUE, mobile varchar(30) NOT NULL DEFAULT '', role_id varchar(30) NOT NULL CHECK (role_id IN ('SUPER_ADMIN','STORE_MANAGER','CASHIER','INVENTORY_STAFF')), status varchar(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')), password_hash varchar(255) NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`);
    await queryRunner.query('CREATE INDEX users_status_idx ON users(status)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE users');
  }
}

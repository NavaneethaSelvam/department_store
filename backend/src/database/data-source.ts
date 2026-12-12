import { DataSource } from 'typeorm';
import { CreateUsersForAuthentication1710000000000 } from './migrations/1710000000000-CreateUsersForAuthentication';

const TARGET_DATABASE = 'departmental_store_pos';

if (typeof process.loadEnvFile === 'function') {
  process.loadEnvFile('.env');
}

if (process.env.DB_DATABASE !== TARGET_DATABASE) {
  throw new Error('Refusing migration access: configured database is not departmental_store_pos');
}

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: TARGET_DATABASE,
  synchronize: false,
  migrationsRun: false,
  migrationsTableName: 'migrations',
  migrations: [CreateUsersForAuthentication1710000000000],
  logging: false,
});

export { TARGET_DATABASE };

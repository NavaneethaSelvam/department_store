import { DataSource } from 'typeorm';
import { CreateUsersForAuthentication1710000000000 } from './migrations/1710000000000-CreateUsersForAuthentication';
import { CreateCustomers1710000001000 } from './migrations/1710000001000-CreateCustomers';
import { CreateMember2CoreTables1710000002000 } from './migrations/1710000002000-CreateMember2CoreTables';
import { CreateCatalogPurchasesInventory1710000003000 } from './migrations/1710000003000-CreateCatalogPurchasesInventory';
import { AddUsersPinRolesAndBarcodeJobs1710000004000 } from './migrations/1710000004000-AddUsersPinRolesAndBarcodeJobs';
import { AddProductVariantAttributes1710000005000 } from './migrations/1710000005000-AddProductVariantAttributes';
import { MakeVariantTaxAndStockSkuUnique1710000006000 } from './migrations/1710000006000-MakeVariantTaxAndStockSkuUnique';
import { ShareProductGstAndMinimumStockWithVariants1710000007000 } from './migrations/1710000007000-ShareProductGstAndMinimumStockWithVariants';
import { AddProductVariantName1710000008000 } from './migrations/1710000008000-AddProductVariantName';
import { AddProductIndividualWeight1710000009000 } from './migrations/1710000009000-AddProductIndividualWeight';
import { SeparateVariantWeightAndStockUnits1710000010000 } from './migrations/1710000010000-SeparateVariantWeightAndStockUnits';
import { AddProductWeightUnit1710000011000 } from './migrations/1710000011000-AddProductWeightUnit';
import { AddDiscountSettings1710000012000 } from './migrations/1710000012000-AddDiscountSettings';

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
  migrations: [
    CreateUsersForAuthentication1710000000000,
    CreateCustomers1710000001000,
    CreateMember2CoreTables1710000002000,
    CreateCatalogPurchasesInventory1710000003000,
    AddUsersPinRolesAndBarcodeJobs1710000004000,
    AddProductVariantAttributes1710000005000,
    MakeVariantTaxAndStockSkuUnique1710000006000,
    ShareProductGstAndMinimumStockWithVariants1710000007000,
    AddProductVariantName1710000008000,
    AddProductIndividualWeight1710000009000,
    SeparateVariantWeightAndStockUnits1710000010000,
    AddProductWeightUnit1710000011000,
    AddDiscountSettings1710000012000,
  ],
  logging: false,
});

export { TARGET_DATABASE };

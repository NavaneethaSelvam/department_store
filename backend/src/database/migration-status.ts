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
import { AppDataSource, TARGET_DATABASE } from './data-source';

async function showMigrationStatus(): Promise<void> {
  await AppDataSource.initialize();
  const queryRunner = AppDataSource.createQueryRunner();

  try {
    const migrationTable = AppDataSource.options.migrationsTableName ?? 'migrations';
    const historyExists = await queryRunner.hasTable(migrationTable);
    const executed = historyExists
      ? await queryRunner.query(`SELECT name, timestamp FROM "${migrationTable}" ORDER BY id`)
      : [];
    const expected = [
      { instance: new CreateUsersForAuthentication1710000000000(), timestamp: 1710000000000 },
      { instance: new CreateCustomers1710000001000(), timestamp: 1710000001000 },
      { instance: new CreateMember2CoreTables1710000002000(), timestamp: 1710000002000 },
      { instance: new CreateCatalogPurchasesInventory1710000003000(), timestamp: 1710000003000 },
      { instance: new AddUsersPinRolesAndBarcodeJobs1710000004000(), timestamp: 1710000004000 },
      { instance: new AddProductVariantAttributes1710000005000(), timestamp: 1710000005000 },
      { instance: new MakeVariantTaxAndStockSkuUnique1710000006000(), timestamp: 1710000006000 },
      { instance: new ShareProductGstAndMinimumStockWithVariants1710000007000(), timestamp: 1710000007000 },
      { instance: new AddProductVariantName1710000008000(), timestamp: 1710000008000 },
      { instance: new AddProductIndividualWeight1710000009000(), timestamp: 1710000009000 },
      { instance: new SeparateVariantWeightAndStockUnits1710000010000(), timestamp: 1710000010000 },
    ];

    process.stdout.write(`database|${TARGET_DATABASE}\n`);
    process.stdout.write(`migration_history_table|${historyExists ? 'exists' : 'absent'}\n`);
    for (const entry of expected) {
      const isExecuted = executed.some(
        (row: { name: string; timestamp: string | number }) =>
          row.name === entry.instance.name && Number(row.timestamp) === entry.timestamp,
      );
      process.stdout.write(`migration|${entry.instance.name}|${isExecuted ? 'executed' : 'pending'}\n`);
    }
    process.stdout.write(`executed_count|${executed.length}\n`);
  } finally {
    await queryRunner.release();
    await AppDataSource.destroy();
  }
}

void showMigrationStatus().catch((error: unknown) => {
  process.stderr.write(error instanceof Error ? `${error.message}\n` : 'Migration status failed\n');
  process.exitCode = 1;
});

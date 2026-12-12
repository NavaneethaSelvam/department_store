import { CreateUsersForAuthentication1710000000000 } from './migrations/1710000000000-CreateUsersForAuthentication';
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
    const migration = new CreateUsersForAuthentication1710000000000();
    const timestamp = 1710000000000;
    const isExecuted = executed.some(
      (row: { name: string; timestamp: string | number }) =>
        row.name === migration.name && Number(row.timestamp) === timestamp,
    );

    process.stdout.write(`database|${TARGET_DATABASE}\n`);
    process.stdout.write(`migration_history_table|${historyExists ? 'exists' : 'absent'}\n`);
    process.stdout.write(`migration|${migration.name}|${isExecuted ? 'executed' : 'pending'}\n`);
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

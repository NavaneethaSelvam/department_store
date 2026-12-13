import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const TEST_DATABASE = 'departmental_store_pos_test';

function loadBackendEnvExceptDb(): void {
  const candidates = [
    resolve(__dirname, '../.env'),
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), 'backend/.env'),
  ];
  const envPath = candidates.find((p) => existsSync(p));
  if (!envPath) return;

  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && key !== 'DB_DATABASE' && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadBackendEnvExceptDb();
process.env.DB_DATABASE = TEST_DATABASE;

if (process.env.DB_DATABASE !== TEST_DATABASE) {
  throw new Error(
    `Refusing to run E2E suite against "${process.env.DB_DATABASE}". Must target "${TEST_DATABASE}".`,
  );
}

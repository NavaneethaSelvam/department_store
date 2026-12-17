
import { Pool } from 'pg';
import {
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
} from 'node:crypto';
import { promisify } from 'node:util';
import * as readline from 'node:readline';

// Load backend/.env
if (typeof process.loadEnvFile === 'function') {
  process.loadEnvFile('.env');
}

const scrypt = promisify(scryptCallback);
const TARGET_DATABASE = 'departmental_store_pos';

async function ask(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    return await new Promise<string>((resolve) => {
      rl.question(question, resolve);
    });
  } finally {
    rl.close();
  }
}

async function askPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new Error('Run this script in an interactive terminal.');
  }

  process.stdout.write('Admin password (minimum 8 characters): ');

  return new Promise((resolve, reject) => {
    let password = '';

    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');

    const cleanup = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener('data', onData);
      process.stdout.write('\n');
    };

    const onData = (key: string) => {
      if (key === '\u0003') {
        cleanup();
        reject(new Error('Operation cancelled.'));
        return;
      }

      if (key === '\r' || key === '\n') {
        cleanup();
        resolve(password);
        return;
      }

      if (key === '\u007f' || key === '\b') {
        password = password.slice(0, -1);
        return;
      }

      if (key >= ' ') {
        password += key;
      }
    };

    process.stdin.on('data', onData);
  });
}

async function main(): Promise<void> {
  // Database safety check
  if (process.env.DB_DATABASE !== TARGET_DATABASE) {
    throw new Error(
      `Refusing to create account. Database must be ${TARGET_DATABASE}.`,
    );
  }

  const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
  });

  try {
    const name = await ask('Admin name: ');
    const email = (await ask('Admin email: ')).toLowerCase();

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Enter a valid name and email.');
    }

    // Prevent duplicate Super Admin accounts
    const admin = await pool.query(
      'SELECT id FROM users WHERE role_id = $1 LIMIT 1',
      ['SUPER_ADMIN'],
    );

    if ((admin.rowCount ?? 0) > 0) {
      throw new Error('A Super Admin account already exists.');
    }

    // Prevent duplicate email accounts
    const existing = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1',
      [email],
    );

    if ((existing.rowCount ?? 0) > 0) {
      throw new Error('This email already exists.');
    }

    const password = await askPassword();

    if (password.length < 8) {
      throw new Error('Password must contain at least 8 characters.');
    }

    // Generate password hash compatible with PasswordService
    const salt = randomBytes(16).toString('hex');
    const derived = (await scrypt(password, salt, 64)) as Buffer;

    const passwordHash = `scrypt$${salt}$${derived.toString('hex')}`;

    await pool.query(
      `INSERT INTO users
       (id, name, email, mobile, role_id, status, password_hash)
       VALUES ($1, $2, $3, '', 'SUPER_ADMIN', 'ACTIVE', $4)`,
      [randomUUID(), name, email, passwordHash],
    );

    console.log('\nSuper Admin created successfully!');
    console.log('Email:', email);
    console.log('Role: SUPER_ADMIN');
    console.log('Status: ACTIVE');
  } finally {
    await pool.end();
  }
}

main().catch((error: Error) => {
  console.error('\nError:', error.message);
  process.exitCode = 1;
});

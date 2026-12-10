import { Pool } from 'pg';
import { config } from './config';
import { applySchema, seedSampleEvents, seedUsers } from './seed';

function databaseName(connectionString: string): string {
  const url = new URL(connectionString);
  const name = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!/^[a-zA-Z0-9_]+$/.test(name)) {
    throw new Error(`Unsupported database name "${name}". Use letters, numbers, and underscores only.`);
  }
  return name;
}

function adminConnectionString(connectionString: string): string {
  const url = new URL(connectionString);
  url.pathname = '/postgres';
  return url.toString();
}

async function ensureDatabase(connectionString: string): Promise<void> {
  const name = databaseName(connectionString);
  const admin = new Pool({ connectionString: adminConnectionString(connectionString), max: 1 });
  try {
    const existing = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (existing.rowCount === 0) {
      await admin.query(`CREATE DATABASE "${name}"`);
      console.log(`Created database ${name}`);
    } else {
      console.log(`Database ${name} already exists`);
    }
  } finally {
    await admin.end();
  }
}

async function prepare(connectionString: string, sampleEvents: boolean): Promise<void> {
  await ensureDatabase(connectionString);
  const pool = new Pool({ connectionString, max: 1 });
  try {
    await applySchema(pool);
    await seedUsers(pool);
    if (sampleEvents) {
      await seedSampleEvents(pool);
    }
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl || !testUrl.includes('event_management_test')) {
    throw new Error('TEST_DATABASE_URL must point at the event_management_test database.');
  }
  await prepare(config.databaseUrl, true);
  await prepare(testUrl, false);
  console.log('Database schema and demo accounts are ready.');
  console.log('Demo password for every account: password123');
  console.log('Organizers: alex@example.com, blake@example.com');
  console.log('Attendees: casey@example.com, dana@example.com');
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});

// Creates the SCcured database (if missing), then creates its tables and sample data
// by running supabase/init_sccured_supabase.sql. Safe to run more than once.
//   npm run db:init
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const host = (v) => (v ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
const useSupabase = Boolean(host(process.env.SUPABASE_DB_HOST) && process.env.SUPABASE_DB_USER?.trim());

const config = useSupabase
  ? {
      host: host(process.env.SUPABASE_DB_HOST),
      port: Number(process.env.SUPABASE_DB_PORT || 5432),
      user: process.env.SUPABASE_DB_USER?.trim(),
      password: process.env.SUPABASE_DB_PASSWORD,
      database: process.env.SUPABASE_DB_NAME?.trim() || 'postgres',
      ssl: process.env.SUPABASE_DB_SSL !== 'false' ? { rejectUnauthorized: false } : false,
    }
  : {
      host: process.env.SQL_HOST?.trim() || 'localhost',
      port: Number(process.env.SQL_PORT || 5432),
      user: process.env.SQL_USER?.trim(),
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME?.trim() || 'sccured',
    };

const where = `${config.user}@${config.host}:${config.port}/${config.database}`;
const hints = {
  ECONNREFUSED: 'PostgreSQL is not running on that host/port. Start the PostgreSQL service and try again.',
  ENOTFOUND: 'The database host name could not be found. Check SQL_HOST / SUPABASE_DB_HOST in .env.',
  '28P01': 'The database password was rejected. Check SQL_PASSWORD (or SUPABASE_DB_PASSWORD) in .env.',
  '28000': 'That database user is not allowed to connect. Check SQL_USER in .env.',
  '42501': 'That database user lacks permission to create the database or tables. Use the postgres superuser.',
};

async function connect(database) {
  const client = new pg.Client({ ...config, database, connectionTimeoutMillis: 15000 });
  await client.connect();
  return client;
}

async function main() {
  console.log(`Connecting to ${where} …`);
  let client;
  try {
    client = await connect(config.database);
  } catch (err) {
    if (err?.code === '3D000' && !useSupabase) {
      console.log(`Database "${config.database}" does not exist yet — creating it…`);
      const admin = await connect('postgres');
      await admin.query(`CREATE DATABASE "${config.database.replace(/"/g, '""')}"`);
      await admin.end();
      client = await connect(config.database);
    } else {
      throw err;
    }
  }

  const sqlFile = path.resolve('supabase', 'init_sccured_supabase.sql');
  console.log(`Creating tables and sample data from ${path.relative(process.cwd(), sqlFile)} …`);
  const results = await client.query(readFileSync(sqlFile, 'utf8'));
  const last = Array.isArray(results) ? results[results.length - 1] : results;
  if (last?.rows?.length) console.table(last.rows);
  await client.end();
  console.log('\nDatabase is ready. Start the app with "npm run dev:live" (or "ionic serve" plus "npm run api").');
}

main().catch((err) => {
  console.error(`\nDatabase setup failed: ${err?.message ?? err}`);
  const hint = hints[err?.code];
  if (hint) console.error(`→ ${hint}`);
  process.exit(1);
});

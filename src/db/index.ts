import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const normalizeHost = (value: string | undefined): string =>
  (value ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');

export const isSupabasePostgresConfigured = (): boolean =>
  Boolean(normalizeHost(process.env['SUPABASE_DB_HOST']) && process.env['SUPABASE_DB_USER']?.trim());

export const createPool = () => {
  if (!global._postgresPool) {
    const useSupabase = isSupabasePostgresConfigured();
    const sslEnabled = process.env['SUPABASE_DB_SSL'] !== 'false';

    global._postgresPool = new Pool(
      useSupabase
        ? {
            host: normalizeHost(process.env['SUPABASE_DB_HOST']),
            port: Number(process.env['SUPABASE_DB_PORT'] || 5432),
            user: process.env['SUPABASE_DB_USER']?.trim(),
            password: process.env['SUPABASE_DB_PASSWORD'],
            database: process.env['SUPABASE_DB_NAME']?.trim() || 'postgres',
            ssl: sslEnabled ? { rejectUnauthorized: false } : false,
            max: 10,
            connectionTimeoutMillis: 15000,
          }
        : {
            host: process.env['SQL_HOST']?.trim(),
            user: process.env['SQL_USER']?.trim(),
            password: process.env['SQL_PASSWORD'],
            database: process.env['SQL_DB_NAME']?.trim(),
            max: 10,
            connectionTimeoutMillis: 15000,
          }
    );

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle PostgreSQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
export const pgPool = pool;

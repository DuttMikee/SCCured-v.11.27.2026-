import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const supabaseHost = (process.env['SUPABASE_DB_HOST'] ?? '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
const supabaseUser = process.env['SUPABASE_DB_USER']?.trim();
const useSupabase = Boolean(supabaseHost && supabaseUser);

const host = useSupabase ? supabaseHost : process.env['SQL_HOST'];
const port = useSupabase ? Number(process.env['SUPABASE_DB_PORT'] || 5432) : 5432;
const database = useSupabase ? process.env['SUPABASE_DB_NAME']?.trim() || 'postgres' : process.env['SQL_DB_NAME'];
const user = useSupabase ? supabaseUser : process.env['SQL_ADMIN_USER'];
const password = useSupabase ? process.env['SUPABASE_DB_PASSWORD'] : process.env['SQL_ADMIN_PASSWORD'];

if (!host || !database || !user || !password) {
  throw new Error('PostgreSQL configuration environment variables must be set.');
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public', 'reporting'],
  dbCredentials: {
    host,
    port,
    user,
    password,
    database,
    ssl: useSupabase ? { rejectUnauthorized: false } : false,
  },
  verbose: true,
});

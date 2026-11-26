import { isSupabasePostgresConfigured, pgPool } from './index.ts';
import { pingMysql } from './mysql.ts';

export interface DatabaseTopologyStatus {
  activeRoute: 'primary_postgres' | 'secondary_mysql_failover';
  primary: {
    engine: string;
    connected: boolean;
    error?: string;
  };
  secondary: {
    engine: 'MySQL (mysql2)';
    configured: boolean;
    connected: boolean;
    error?: string;
  };
  checkedAt: string;
}

export async function getDatabaseTopologyStatus(): Promise<DatabaseTopologyStatus> {
  let primaryConnected = false;
  let primaryError: string | undefined;

  try {
    await pgPool.query('SELECT 1');
    primaryConnected = true;
  } catch (error: unknown) {
    primaryError = error instanceof Error ? error.message : 'PostgreSQL unavailable';
  }

  const secondary = await pingMysql();
  const activeRoute =
    !primaryConnected && secondary.connected ? 'secondary_mysql_failover' : 'primary_postgres';

  return {
    activeRoute,
    primary: {
      engine: isSupabasePostgresConfigured()
        ? 'Supabase PostgreSQL (pg)'
        : 'PostgreSQL (pg)',
      connected: primaryConnected,
      error: primaryError,
    },
    secondary: {
      engine: 'MySQL (mysql2)',
      configured: secondary.configured,
      connected: secondary.connected,
      error: secondary.error,
    },
    checkedAt: new Date().toISOString(),
  };
}

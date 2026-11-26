import mysql, { type Pool } from 'mysql2/promise';

declare global {
  var _mysqlPool: Pool | undefined;
}

export const isMysqlConfigured = (): boolean =>
  Boolean(
    process.env['MYSQL_HOST']?.trim() &&
      process.env['MYSQL_USER']?.trim() &&
      process.env['MYSQL_DATABASE']?.trim()
  );

export const getMysqlPool = (): Pool | null => {
  if (!isMysqlConfigured()) return null;
  if (!global._mysqlPool) {
    global._mysqlPool = mysql.createPool({
      host: process.env['MYSQL_HOST'],
      port: Number(process.env['MYSQL_PORT'] || 3306),
      user: process.env['MYSQL_USER'],
      password: process.env['MYSQL_PASSWORD'],
      database: process.env['MYSQL_DATABASE'],
      waitForConnections: true,
      connectionLimit: 5,
      connectTimeout: 8000,
    });
  }
  return global._mysqlPool;
};

export async function pingMysql(): Promise<{ configured: boolean; connected: boolean; error?: string }> {
  if (!isMysqlConfigured()) {
    return { configured: false, connected: false };
  }
  const pool = getMysqlPool();
  if (!pool) return { configured: false, connected: false };
  try {
    await pool.query('SELECT 1 AS ok');
    return { configured: true, connected: true };
  } catch (error: unknown) {
    return {
      configured: true,
      connected: false,
      error: error instanceof Error ? error.message : 'MySQL connection error',
    };
  }
}

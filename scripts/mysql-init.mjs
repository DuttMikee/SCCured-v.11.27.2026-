// Prepares your MySQL server as SCcured's secondary backup database.
// Creates the database named in MYSQL_DATABASE (if missing) and the backup tables
// from docker/mysql-init.sql. Safe to run more than once.
//   npm run db:init:mysql
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';

const cfg = {
  host: process.env.MYSQL_HOST?.trim() || 'localhost',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER?.trim(),
  password: process.env.MYSQL_PASSWORD ?? '',
  database: process.env.MYSQL_DATABASE?.trim() || 'sccured_backup',
};

const hints = {
  ECONNREFUSED: 'MySQL is not running on that host/port. Start the "MySQL80" service (Windows Services) and try again.',
  ER_ACCESS_DENIED_ERROR: 'MySQL rejected the user or password. Check MYSQL_USER and MYSQL_PASSWORD in .env.',
  ER_DBACCESS_DENIED_ERROR: 'That MySQL user may not create or use this database. Use root, or grant it access.',
  ENOTFOUND: 'The MySQL host name could not be found. Check MYSQL_HOST in .env.',
};

async function main() {
  if (!cfg.user) throw Object.assign(new Error('MYSQL_USER is empty in .env.'), { code: 'CONFIG' });
  if (!/^[A-Za-z0-9_]+$/.test(cfg.database)) {
    throw Object.assign(new Error(`MYSQL_DATABASE "${cfg.database}" may only contain letters, numbers and _.`), { code: 'CONFIG' });
  }

  console.log(`Connecting to MySQL as ${cfg.user}@${cfg.host}:${cfg.port} …`);
  const conn = await mysql.createConnection({
    host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password,
    multipleStatements: true, connectTimeout: 10000,
  });

  const [[{ version }]] = await conn.query('SELECT VERSION() AS version');
  console.log(`Connected (MySQL ${version}). Creating database "${cfg.database}" and backup tables …`);

  const sql = readFileSync(path.resolve('docker', 'mysql-init.sql'), 'utf8')
    .replace(/CREATE DATABASE IF NOT EXISTS\s+\w+;/i, `CREATE DATABASE IF NOT EXISTS \`${cfg.database}\`;`)
    .replace(/USE\s+\w+;/i, `USE \`${cfg.database}\`;`);
  await conn.query(sql);

  const [tables] = await conn.query(
    'SELECT table_name AS `table`, table_rows AS `rows` FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name',
    [cfg.database],
  );
  console.table(tables);
  await conn.end();
  console.log('\nMySQL backup is ready. Restart the API server, then use "Sync backup" on the Analytics page.');
}

main().catch((err) => {
  console.error(`\nMySQL setup failed: ${err?.message ?? err}`);
  if (hints[err?.code]) console.error(`→ ${hints[err.code]}`);
  process.exit(1);
});

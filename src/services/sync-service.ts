import { desc, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { getMysqlPool, isMysqlConfigured } from '../db/mysql.ts';
import { getDatabaseTopologyStatus } from '../db/connection-manager.ts';
import {
  attendance,
  auditLogs,
  dutySchedules,
  proofOfService,
  reservations,
  students,
  syncLogs,
  users,
} from '../db/schema.ts';

function toMysqlTimestamp(value: Date | null | undefined): string | null {
  if (!value) return null;
  return new Date(value).toISOString().slice(0, 19).replace('T', ' ');
}

export async function runDatabaseSync() {
  const mysqlPool = getMysqlPool();
  const [userRows, studentRows, scheduleRows, reservationRows, attendanceRows, proofRows, auditRows] =
    await Promise.all([
      db.select().from(users),
      db.select().from(students),
      db.select().from(dutySchedules),
      db.select().from(reservations),
      db.select().from(attendance),
      db.select().from(proofOfService),
      db.select().from(auditLogs),
    ]);

  const syncedCounts = {
    users: userRows.length,
    students: studentRows.length,
    duty_schedules: scheduleRows.length,
    reservations: reservationRows.length,
    attendance: attendanceRows.length,
    proof_of_service: proofRows.length,
    audit_logs: auditRows.length,
  };

  if (!isMysqlConfigured() || !mysqlPool) {
    const [entry] = await db
      .insert(syncLogs)
      .values({
        recordId: studentRows[0]?.studentId ?? '00000000-0000-0000-0000-000000000000',
        tableName: 'all_tables',
        syncStatus: 'staged_postgres',
      })
      .returning();

    return {
      mode: 'staged' as const,
      message: 'MySQL secondary target is not configured in environment; sync checkpoint staged in PostgreSQL.',
      syncedCounts,
      syncLog: entry,
    };
  }

  const conn = await mysqlPool.getConnection();
  try {
    await conn.beginTransaction();

    for (const u of userRows) {
      await conn.execute(
        `INSERT INTO users (user_id, firebase_uid, username, password_hash, role, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE username=VALUES(username), role=VALUES(role), status=VALUES(status)`,
        [u.userId, u.firebaseUid ?? null, u.username, u.passwordHash, u.role, u.status, toMysqlTimestamp(u.createdAt)]
      );
    }

    for (const s of studentRows) {
      await conn.execute(
        `INSERT INTO students (student_id, student_number, full_name, section)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE student_number=VALUES(student_number), full_name=VALUES(full_name), section=VALUES(section)`,
        [s.studentId, s.studentNumber, s.fullName, s.section]
      );
    }

    for (const sc of scheduleRows) {
      await conn.execute(
        `INSERT INTO duty_schedules (schedule_id, duty_date, start_time, end_time, max_capacity, status)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE max_capacity=VALUES(max_capacity), status=VALUES(status)`,
        [sc.scheduleId, sc.dutyDate, sc.startTime, sc.endTime, sc.maxCapacity, sc.status]
      );
    }

    for (const r of reservationRows) {
      await conn.execute(
        `INSERT INTO reservations (reservation_id, student_id, schedule_id, booking_status, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE booking_status=VALUES(booking_status)`,
        [r.reservationId, r.studentId, r.scheduleId, r.bookingStatus, toMysqlTimestamp(r.createdAt)]
      );
    }

    for (const a of attendanceRows) {
      await conn.execute(
        `INSERT INTO attendance (attendance_id, reservation_id, time_in, time_out, rendered_minutes)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE time_in=VALUES(time_in), time_out=VALUES(time_out), rendered_minutes=VALUES(rendered_minutes)`,
        [a.attendanceId, a.reservationId, toMysqlTimestamp(a.timeIn), toMysqlTimestamp(a.timeOut), a.renderedMinutes]
      );
    }

    for (const p of proofRows) {
      await conn.execute(
        `INSERT INTO proof_of_service (proof_id, attendance_id, photo_url, verification_status, submitted_at)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE verification_status=VALUES(verification_status)`,
        [p.proofId, p.attendanceId, p.photoUrl, p.verificationStatus, toMysqlTimestamp(p.submittedAt)]
      );
    }

    for (const al of auditRows) {
      await conn.execute(
        `INSERT IGNORE INTO audit_logs (log_id, user_id, action, created_at)
         VALUES (?, ?, ?, ?)`,
        [al.logId, al.userId, al.action, toMysqlTimestamp(al.createdAt)]
      );
    }

    await conn.commit();

    const [entry] = await db
      .insert(syncLogs)
      .values({
        recordId: studentRows[0]?.studentId ?? '00000000-0000-0000-0000-000000000000',
        tableName: 'all_tables',
        syncStatus: 'synced_mysql',
      })
      .returning();

    return {
      mode: 'mysql_replicated' as const,
      message: 'Synchronized all operational tables from Primary PostgreSQL to Secondary MySQL.',
      syncedCounts,
      syncLog: entry,
    };
  } catch (error) {
    await conn.rollback();
    console.error('MySQL replication failed:', error);
    const [entry] = await db
      .insert(syncLogs)
      .values({
        recordId: studentRows[0]?.studentId ?? '00000000-0000-0000-0000-000000000000',
        tableName: 'all_tables',
        syncStatus: 'failed_mysql',
      })
      .returning();
    return {
      mode: 'failed' as const,
      message: error instanceof Error ? error.message : 'MySQL replication error',
      syncedCounts,
      syncLog: entry,
    };
  } finally {
    conn.release();
  }
}

export async function getSyncStatusOverview() {
  const [topology, recentLogs, totalSyncLogs] = await Promise.all([
    getDatabaseTopologyStatus(),
    db.select().from(syncLogs).orderBy(desc(syncLogs.syncedAt)).limit(10),
    db.select({ count: sql<number>`count(*)::int` }).from(syncLogs),
  ]);

  return {
    topology,
    totalSyncEvents: totalSyncLogs[0]?.count ?? 0,
    recentLogs,
  };
}

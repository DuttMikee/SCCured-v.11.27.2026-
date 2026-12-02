import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  attendance,
  auditLogs,
  dutySchedules,
  proofOfService,
  reservations,
  students,
  syncLogs,
  users,
} from './schema.ts';

export type AppRole = 'admin' | 'officer' | 'student';

function getCauseCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const err = error as { code?: unknown; cause?: unknown };
  if (typeof err.code === 'string') return err.code;
  if (err.cause && typeof err.cause === 'object') {
    const causeCode = (err.cause as { code?: unknown }).code;
    if (typeof causeCode === 'string') return causeCode;
  }
  return undefined;
}

export function isDatabaseConnectionError(error: unknown): boolean {
  const code = getCauseCode(error);
  return code === 'ENOENT' || code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ETIMEDOUT';
}

function logSanitizedDbError(context: string, error: unknown): void {
  const code = getCauseCode(error);
  const msg = error instanceof Error ? error.message : String(error);
  console.error(`${context}${code ? ` (${code})` : ''}: ${msg}`);
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

function parseDateParts(dateKey: string): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  return { year: y, month: m, day: d };
}

function isWeekendKey(dateKey: string): boolean {
  const p = parseDateParts(dateKey);
  if (!p) return true;
  const dow = new Date(p.year, p.month - 1, p.day).getDay();
  return dow === 0 || dow === 6;
}

function isPastKey(dateKey: string): boolean {
  const p = parseDateParts(dateKey);
  if (!p) return true;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(p.year, p.month - 1, p.day).getTime();
  return target < today;
}

export async function logAudit(userId: string, action: string) {
  try {
    await db.insert(auditLogs).values({ userId, action: action.slice(0, 255) });
  } catch (error) {
    console.error('Audit log insert failed:', error);
  }
}

export async function logSync(recordId: string, tableName: string, syncStatus = 'synced') {
  try {
    await db.insert(syncLogs).values({ recordId, tableName, syncStatus });
  } catch (error) {
    console.error('Sync log insert failed:', error);
  }
}

export async function getOrCreateFirebaseUser(uid: string, email: string) {
  try {
    const cleanEmail = email.trim().toLowerCase() || uid;
    const adminEmail = (process.env['ADMIN_EMAIL'] || 'damndolla34@gmail.com').trim().toLowerCase();
    const defaultRole: AppRole = cleanEmail === adminEmail ? 'admin' : 'officer';

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.firebaseUid, uid))
      .limit(1);

    if (existing[0]) {
      return existing[0];
    }

    const inserted = await db
      .insert(users)
      .values({
        firebaseUid: uid,
        username: cleanEmail,
        passwordHash: 'firebase_oauth',
        role: defaultRole,
        status: 'active',
      })
      .onConflictDoUpdate({
        target: users.username,
        set: { firebaseUid: uid, status: 'active' },
      })
      .returning();

    await logAudit(inserted[0].userId, `FIREBASE_LOGIN:${inserted[0].role}`);
    return inserted[0];
  } catch (error) {
    console.error('Failed to sync Firebase user:', error);
    throw new Error('Authentication sync failed.', { cause: error });
  }
}

export async function getBootstrapStatus() {
  try {
    if (process.env['ADMIN_PASSCODE']?.trim()) {
      return { adminClaimed: true, usesEnvPasscode: true };
    }
    const rows = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.username, 'admin'))
      .limit(1);
    const adminClaimed = rows[0] ? rows[0].status === 'active' : false;
    return { adminClaimed, usesEnvPasscode: false };
  } catch (error) {
    logSanitizedDbError('Failed to check bootstrap status', error);
    throw new Error('Failed to check admin setup status.', { cause: error });
  }
}

export async function claimBootstrapAdmin(password: string) {
  try {
    if (process.env['ADMIN_PASSCODE']?.trim()) {
      throw new Error('Admin passcode is managed by environment configuration.');
    }
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.username, 'admin'))
      .limit(1);

    if (existing[0] && existing[0].status === 'active') {
      throw new Error('Admin password has already been claimed.');
    }

    const hash = hashPassword(password);
    let userRow;
    if (existing[0]) {
      const updated = await db
        .update(users)
        .set({ passwordHash: hash, status: 'active', role: 'admin' })
        .where(and(eq(users.userId, existing[0].userId), eq(users.status, 'unclaimed')))
        .returning();
      if (!updated[0]) {
        throw new Error('Admin password has already been claimed.');
      }
      userRow = updated[0];
    } else {
      const inserted = await db
        .insert(users)
        .values({
          username: 'admin',
          passwordHash: hash,
          role: 'admin',
          status: 'active',
        })
        .returning();
      userRow = inserted[0];
    }

    await logAudit(userRow.userId, 'ADMIN_BOOTSTRAP_CLAIMED');
    return userRow;
  } catch (error) {
    console.error('Failed to claim admin password:', error);
    throw error instanceof Error
      ? error
      : new Error('Failed to set admin password.', { cause: error });
  }
}

export async function verifyUserCredentials(username: string, password: string, expectedRole?: AppRole) {
  try {
    const cleanUser = username.trim();
    const envPasscode = process.env['ADMIN_PASSCODE']?.trim();

    if (cleanUser === 'admin' && envPasscode) {
      const a = Buffer.from(password);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return null;
      }
      const rows = await db.select().from(users).where(eq(users.username, 'admin')).limit(1);
      if (rows[0]) {
        await logAudit(rows[0].userId, 'ADMIN_LOGIN_ENV');
        return rows[0];
      }
      const inserted = await db
        .insert(users)
        .values({
          username: 'admin',
          passwordHash: 'env_passcode',
          role: 'admin',
          status: 'active',
        })
        .onConflictDoUpdate({
          target: users.username,
          set: { role: 'admin', status: 'active' },
        })
        .returning();
      if (inserted[0]) {
        await logAudit(inserted[0].userId, 'ADMIN_LOGIN_ENV');
        return inserted[0];
      }
    }

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.username, cleanUser))
      .limit(1);
    const user = rows[0];
    if (!user || user.status !== 'active') return null;
    if (expectedRole && user.role !== expectedRole) return null;
    if (!verifyPasswordHash(password, user.passwordHash)) return null;

    await logAudit(user.userId, `LOGIN_SUCCESS:${user.role}`);
    return user;
  } catch (error) {
    logSanitizedDbError('Credential verification failed', error);
    throw new Error('Authentication failed.', { cause: error });
  }
}

export async function signInNonAdminRole(identifier: string, role: 'student' | 'officer') {
  try {
    const clean = identifier.trim();
    if (!clean) return null;

    if (role === 'student') {
      const [studentRow] = await db
        .select()
        .from(students)
        .where(sql`lower(${students.studentNumber}) = lower(${clean})`)
        .limit(1);

      const lookupUsername = studentRow?.studentNumber ?? clean;
      const existing = await db
        .select()
        .from(users)
        .where(sql`lower(${users.username}) = lower(${lookupUsername})`)
        .limit(1);

      if (existing[0]) {
        if (existing[0].role !== 'student' || existing[0].status !== 'active') return null;
        await logAudit(existing[0].userId, 'ROLE_LOGIN:student');
        return existing[0];
      }

      if (!studentRow) {
        return null;
      }

      const [inserted] = await db
        .insert(users)
        .values({
          username: studentRow.studentNumber,
          passwordHash: 'session_access',
          role: 'student',
          status: 'active',
        })
        .returning();
      await logAudit(inserted.userId, 'ROLE_LOGIN:student');
      return inserted;
    }

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.username, clean))
      .limit(1);

    if (existing[0]) {
      if (existing[0].role === 'admin') return null;
      await logAudit(existing[0].userId, `ROLE_LOGIN:${role}`);
      return { ...existing[0], role };
    }

    const inserted = await db
      .insert(users)
      .values({
        username: clean,
        passwordHash: 'session_access',
        role,
        status: 'active',
      })
      .returning();
    await logAudit(inserted[0].userId, `ROLE_LOGIN:${role}`);
    return inserted[0];
  } catch (error) {
    console.error('Role sign-in failed:', error);
    throw new Error('Authentication failed.', { cause: error });
  }
}

export async function getPublicSummary() {
  try {
    const rows = await db
      .select({
        dutyDate: dutySchedules.dutyDate,
        booked: sql<number>`count(${reservations.reservationId})::int`,
      })
      .from(dutySchedules)
      .leftJoin(
        reservations,
        and(
          eq(reservations.scheduleId, dutySchedules.scheduleId),
          sql`${reservations.bookingStatus} <> 'cancelled'`
        )
      )
      .groupBy(dutySchedules.dutyDate);

    const seatsByDate: Record<string, number> = {};
    for (const r of rows) {
      seatsByDate[r.dutyDate] = r.booked;
    }
    return { seatsByDate };
  } catch (error) {
    logSanitizedDbError('Failed to load public summary', error);
    throw new Error('Failed to load schedule availability.', { cause: error });
  }
}

export async function createPublicReservation(dateKey: string, fullName: string, section: string) {
  try {
    const cleanName = fullName.trim();
    const cleanSection = section.trim();
    if (!cleanName || !cleanSection || !parseDateParts(dateKey) || isPastKey(dateKey) || isWeekendKey(dateKey)) {
      return { ok: false as const, reason: 'Invalid date or student details.' };
    }

    // Find or create student by fullName + section
    const existingStudents = await db
      .select()
      .from(students)
      .where(
        and(
          sql`lower(${students.fullName}) = lower(${cleanName})`,
          sql`lower(${students.section}) = lower(${cleanSection})`
        )
      )
      .limit(1);

    let student = existingStudents[0];
    if (!student) {
      const studentNum = `2026-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const inserted = await db
        .insert(students)
        .values({
          studentNumber: studentNum,
          fullName: cleanName,
          section: cleanSection,
        })
        .returning();
      student = inserted[0];
      await logSync(student.studentId, 'students');
    }

    // Find or create duty schedule for dateKey
    let schedule = (
      await db
        .select()
        .from(dutySchedules)
        .where(eq(dutySchedules.dutyDate, dateKey))
        .limit(1)
    )[0];

    if (!schedule) {
      const insertedSchedule = await db
        .insert(dutySchedules)
        .values({
          dutyDate: dateKey,
          startTime: '08:00:00',
          endTime: '17:00:00',
          maxCapacity: 5,
          status: 'open',
        })
        .returning();
      schedule = insertedSchedule[0];
      await logSync(schedule.scheduleId, 'duty_schedules');
    }

    const activeForSchedule = await db
      .select()
      .from(reservations)
      .where(
        and(
          eq(reservations.scheduleId, schedule.scheduleId),
          sql`${reservations.bookingStatus} <> 'cancelled'`
        )
      );

    if (activeForSchedule.length >= schedule.maxCapacity) {
      return { ok: false as const, reason: 'Selected date is already full.' };
    }
    if (activeForSchedule.some((r) => r.studentId === student.studentId)) {
      return { ok: false as const, reason: 'Student already has a reservation for this date.' };
    }

    const [createdRes] = await db
      .insert(reservations)
      .values({
        studentId: student.studentId,
        scheduleId: schedule.scheduleId,
        bookingStatus: 'confirmed',
      })
      .returning();

    const [createdAtt] = await db
      .insert(attendance)
      .values({
        reservationId: createdRes.reservationId,
        renderedMinutes: 0,
      })
      .returning();

    await logSync(createdRes.reservationId, 'reservations');
    await logSync(createdAtt.attendanceId, 'attendance');

    return { ok: true as const, reservationId: createdRes.reservationId };
  } catch (error) {
    console.error('Public reservation failed:', error);
    throw new Error('Could not complete reservation.', { cause: error });
  }
}

export async function getFullLibraryState() {
  try {
    const studentRows = await db
      .select()
      .from(students)
      .orderBy(students.fullName);

    const scheduleRows = await db
      .select()
      .from(dutySchedules)
      .orderBy(desc(dutySchedules.dutyDate));

    const reservationRows = await db
      .select({
        reservationId: reservations.reservationId,
        studentId: reservations.studentId,
        scheduleId: reservations.scheduleId,
        bookingStatus: reservations.bookingStatus,
        dutyDate: dutySchedules.dutyDate,
        attendanceId: attendance.attendanceId,
        timeIn: attendance.timeIn,
        timeOut: attendance.timeOut,
        renderedMinutes: attendance.renderedMinutes,
      })
      .from(reservations)
      .innerJoin(dutySchedules, eq(reservations.scheduleId, dutySchedules.scheduleId))
      .leftJoin(attendance, eq(attendance.reservationId, reservations.reservationId))
      .where(sql`${reservations.bookingStatus} <> 'cancelled'`);

    const proofRows = await db
      .select()
      .from(proofOfService)
      .orderBy(desc(proofOfService.submittedAt));

    const proofsByAttendance = new Map<string, typeof proofRows>();
    for (const p of proofRows) {
      const list = proofsByAttendance.get(p.attendanceId) ?? [];
      list.push(p);
      proofsByAttendance.set(p.attendanceId, list);
    }

    const duties = reservationRows.map((r) => {
      const attProofs = r.attendanceId ? proofsByAttendance.get(r.attendanceId) ?? [] : [];
      const inTime = r.timeIn ? new Date(r.timeIn).toTimeString().slice(0, 5) : null;
      const outTime = r.timeOut ? new Date(r.timeOut).toTimeString().slice(0, 5) : null;
      const hours = r.renderedMinutes ? Math.round((r.renderedMinutes / 60) * 100) / 100 : 8;
      const latestPhoto = attProofs[0]?.photoUrl;
      const inPhoto = attProofs[attProofs.length - 1]?.photoUrl;
      const outPhoto = attProofs.length > 1 ? attProofs[0]?.photoUrl : (outTime ? latestPhoto : undefined);

      return {
        id: r.reservationId,
        studentId: r.studentId,
        date: r.dutyDate,
        hours,
        in: inTime,
        out: outTime,
        inPhoto: inTime ? inPhoto : undefined,
        outPhoto: outTime ? outPhoto : undefined,
        photo: latestPhoto,
        attendanceId: r.attendanceId,
      };
    });

    return {
      students: studentRows.map((s) => ({
        id: s.studentId,
        studentNumber: s.studentNumber,
        name: s.fullName,
        section: s.section,
      })),
      schedules: scheduleRows,
      duties,
    };
  } catch (error) {
    console.error('Failed to load library state:', error);
    throw new Error('Failed to load library data.', { cause: error });
  }
}

export async function addStudentRecord(fullName: string, section: string, actorUserId: string) {
  try {
    const studentNumber = `2026-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const [inserted] = await db
      .insert(students)
      .values({
        studentNumber,
        fullName: fullName.trim(),
        section: section.trim(),
      })
      .returning();
    await logAudit(actorUserId, `ADD_STUDENT:${inserted.studentId}`);
    await logSync(inserted.studentId, 'students');
    return inserted;
  } catch (error) {
    console.error('Add student failed:', error);
    throw new Error('Failed to add student.', { cause: error });
  }
}

export async function updateStudentRecord(studentId: string, fullName: string, section: string, actorUserId: string) {
  try {
    const [updated] = await db
      .update(students)
      .set({ fullName: fullName.trim(), section: section.trim() })
      .where(eq(students.studentId, studentId))
      .returning();
    if (updated) {
      await logAudit(actorUserId, `UPDATE_STUDENT:${studentId}`);
      await logSync(studentId, 'students');
    }
    return updated ?? null;
  } catch (error) {
    console.error('Update student failed:', error);
    throw new Error('Failed to update student.', { cause: error });
  }
}

export async function deleteStudentRecord(studentId: string, actorUserId: string) {
  try {
    await db.delete(students).where(eq(students.studentId, studentId));
    await logAudit(actorUserId, `DELETE_STUDENT:${studentId}`);
    await logSync(studentId, 'students', 'deleted');
    return true;
  } catch (error) {
    console.error('Delete student failed:', error);
    throw new Error('Failed to delete student.', { cause: error });
  }
}

export async function addAdminReservation(dateKey: string, studentId: string, actorUserId: string) {
  try {
    if (!parseDateParts(dateKey) || isPastKey(dateKey) || isWeekendKey(dateKey)) {
      return { ok: false as const, reason: 'Invalid date.' };
    }
    const stu = (await db.select().from(students).where(eq(students.studentId, studentId)).limit(1))[0];
    if (!stu) return { ok: false as const, reason: 'Student not found.' };

    let schedule = (await db.select().from(dutySchedules).where(eq(dutySchedules.dutyDate, dateKey)).limit(1))[0];
    if (!schedule) {
      const [created] = await db
        .insert(dutySchedules)
        .values({ dutyDate: dateKey, startTime: '08:00:00', endTime: '17:00:00', maxCapacity: 5, status: 'open' })
        .returning();
      schedule = created;
      await logSync(schedule.scheduleId, 'duty_schedules');
    }

    const active = await db
      .select()
      .from(reservations)
      .where(and(eq(reservations.scheduleId, schedule.scheduleId), sql`${reservations.bookingStatus} <> 'cancelled'`));
    if (active.length >= schedule.maxCapacity || active.some((r) => r.studentId === studentId)) {
      return { ok: false as const, reason: 'Capacity reached or already booked.' };
    }

    const [createdRes] = await db
      .insert(reservations)
      .values({ studentId, scheduleId: schedule.scheduleId, bookingStatus: 'confirmed' })
      .returning();
    const [createdAtt] = await db
      .insert(attendance)
      .values({ reservationId: createdRes.reservationId, renderedMinutes: 0 })
      .returning();

    await logAudit(actorUserId, `ADD_BOOKING:${createdRes.reservationId}`);
    await logSync(createdRes.reservationId, 'reservations');
    await logSync(createdAtt.attendanceId, 'attendance');
    return { ok: true as const, reservationId: createdRes.reservationId };
  } catch (error) {
    console.error('Admin booking failed:', error);
    throw new Error('Failed to create booking.', { cause: error });
  }
}

export async function deleteReservationRecord(reservationId: string, actorUserId: string) {
  try {
    await db.delete(reservations).where(eq(reservations.reservationId, reservationId));
    await logAudit(actorUserId, `REMOVE_BOOKING:${reservationId}`);
    await logSync(reservationId, 'reservations', 'deleted');
    return true;
  } catch (error) {
    console.error('Remove booking failed:', error);
    throw new Error('Failed to remove booking.', { cause: error });
  }
}

export async function recordAttendanceEvent(
  reservationId: string,
  kind: 'in' | 'out',
  photoUrl: string,
  actorUserId: string
) {
  try {
    const existingAttRows = await db
      .select()
      .from(attendance)
      .where(eq(attendance.reservationId, reservationId))
      .limit(1);
    let att = existingAttRows[0];
    if (!att) {
      const [inserted] = await db
        .insert(attendance)
        .values({ reservationId, renderedMinutes: 0 })
        .returning();
      att = inserted;
    }

    const now = new Date();
    if (kind === 'in') {
      if (att.timeIn) return { ok: false as const, reason: 'Already checked in.' };
      await db
        .update(attendance)
        .set({ timeIn: now })
        .where(eq(attendance.attendanceId, att.attendanceId));
    } else {
      if (!att.timeIn || att.timeOut) return { ok: false as const, reason: 'Must check in first.' };
      const diffMinutes = Math.max(0, Math.round((now.getTime() - new Date(att.timeIn).getTime()) / 60000));
      await db
        .update(attendance)
        .set({ timeOut: now, renderedMinutes: diffMinutes })
        .where(eq(attendance.attendanceId, att.attendanceId));
      await db
        .update(reservations)
        .set({ bookingStatus: 'completed' })
        .where(eq(reservations.reservationId, reservationId));
    }

    const [proof] = await db
      .insert(proofOfService)
      .values({
        attendanceId: att.attendanceId,
        photoUrl,
        verificationStatus: kind === 'out' ? 'verified' : 'pending',
      })
      .returning();

    await logAudit(actorUserId, `ATTENDANCE_${kind.toUpperCase()}:${reservationId}`);
    await logSync(att.attendanceId, 'attendance');
    await logSync(proof.proofId, 'proof_of_service');
    return { ok: true as const };
  } catch (error) {
    console.error('Record attendance failed:', error);
    throw new Error('Failed to record attendance.', { cause: error });
  }
}

export async function attachServiceProof(reservationId: string, photoUrl: string, actorUserId: string) {
  try {
    const attRows = await db
      .select()
      .from(attendance)
      .where(eq(attendance.reservationId, reservationId))
      .limit(1);
    const att = attRows[0];
    if (!att) return false;
    const [proof] = await db
      .insert(proofOfService)
      .values({
        attendanceId: att.attendanceId,
        photoUrl,
        verificationStatus: 'verified',
      })
      .returning();
    await logAudit(actorUserId, `UPLOAD_PROOF:${reservationId}`);
    await logSync(proof.proofId, 'proof_of_service');
    return true;
  } catch (error) {
    console.error('Attach proof failed:', error);
    throw new Error('Failed to save duty photo.', { cause: error });
  }
}

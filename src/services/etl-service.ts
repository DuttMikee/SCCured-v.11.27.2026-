import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendance,
  dimSchedules,
  dimStudents,
  dutySchedules,
  etlRuns,
  factDutyAttendance,
  proofOfService,
  reservations,
  students,
} from '../db/schema.ts';
import {
  type RawDutyFactInput,
  aggregateScheduleMetrics,
  aggregateStudentMetrics,
  roundHoursFromMinutes,
} from './etl-sync-rules.ts';

export async function runEtlPipeline() {
  const startedAt = new Date();
  try {
    const [studentRows, scheduleRows, reservationRows, proofRows] = await Promise.all([
      db.select().from(students),
      db.select().from(dutySchedules),
      db
        .select({
          reservationId: reservations.reservationId,
          studentId: reservations.studentId,
          scheduleId: reservations.scheduleId,
          bookingStatus: reservations.bookingStatus,
          dutyDate: dutySchedules.dutyDate,
          section: students.section,
          timeIn: attendance.timeIn,
          timeOut: attendance.timeOut,
          renderedMinutes: attendance.renderedMinutes,
          attendanceId: attendance.attendanceId,
        })
        .from(reservations)
        .innerJoin(students, eq(reservations.studentId, students.studentId))
        .innerJoin(dutySchedules, eq(reservations.scheduleId, dutySchedules.scheduleId))
        .leftJoin(attendance, eq(attendance.reservationId, reservations.reservationId)),
      db.select().from(proofOfService),
    ]);

    const proofStats = new Map<string, { total: number; verified: number }>();
    for (const p of proofRows) {
      const current = proofStats.get(p.attendanceId) ?? { total: 0, verified: 0 };
      current.total += 1;
      if (p.verificationStatus === 'verified') current.verified += 1;
      proofStats.set(p.attendanceId, current);
    }

    const facts: RawDutyFactInput[] = reservationRows.map((r) => {
      const pStats = r.attendanceId ? proofStats.get(r.attendanceId) ?? { total: 0, verified: 0 } : { total: 0, verified: 0 };
      return {
        reservationId: r.reservationId,
        studentId: r.studentId,
        scheduleId: r.scheduleId,
        dutyDate: r.dutyDate,
        section: r.section,
        bookingStatus: r.bookingStatus,
        renderedMinutes: r.renderedMinutes ?? 0,
        hasTimeIn: Boolean(r.timeIn),
        hasTimeOut: Boolean(r.timeOut),
        proofCount: pStats.total,
        verifiedProofCount: pStats.verified,
      };
    });

    const studentWarehouse = studentRows.map((s) => aggregateStudentMetrics(s, facts));
    const scheduleWarehouse = scheduleRows.map((sc) => aggregateScheduleMetrics(sc, facts));

    await db.transaction(async (tx) => {
      await tx.delete(factDutyAttendance);
      await tx.delete(dimStudents);
      await tx.delete(dimSchedules);

      if (studentWarehouse.length > 0) {
        await tx.insert(dimStudents).values(
          studentWarehouse.map((s) => ({
            studentId: s.studentId,
            studentNumber: s.studentNumber,
            fullName: s.fullName,
            section: s.section,
            totalSessions: s.totalSessions,
            completedSessions: s.completedSessions,
            totalHours: s.totalHours.toFixed(2),
            goalProgressPct: s.goalProgressPct,
          }))
        );
      }

      if (scheduleWarehouse.length > 0) {
        await tx.insert(dimSchedules).values(
          scheduleWarehouse.map((sc) => ({
            scheduleId: sc.scheduleId,
            dutyDate: sc.dutyDate,
            maxCapacity: sc.maxCapacity,
            totalBookings: sc.totalBookings,
            completedBookings: sc.completedBookings,
            utilizationPct: sc.utilizationPct,
          }))
        );
      }

      if (facts.length > 0) {
        await tx.insert(factDutyAttendance).values(
          facts.map((f) => ({
            reservationId: f.reservationId,
            studentId: f.studentId,
            scheduleId: f.scheduleId,
            dutyDate: f.dutyDate,
            section: f.section,
            bookingStatus: f.bookingStatus,
            renderedMinutes: f.renderedMinutes,
            renderedHours: roundHoursFromMinutes(f.renderedMinutes).toFixed(2),
            proofCount: f.proofCount,
            verifiedProofCount: f.verifiedProofCount,
          }))
        );
      }
    });

    const recordsExtracted = studentRows.length + scheduleRows.length + reservationRows.length + proofRows.length;
    const recordsLoaded = studentWarehouse.length + scheduleWarehouse.length + facts.length;

    const [run] = await db
      .insert(etlRuns)
      .values({
        recordsExtracted,
        recordsLoaded,
        status: 'completed',
        startedAt,
        completedAt: new Date(),
      })
      .returning();

    return run;
  } catch (error) {
    console.error('ETL pipeline execution failed:', error);
    throw new Error('Failed to execute ETL reporting pipeline.', { cause: error });
  }
}

export async function getReportingWarehouseOverview() {
  try {
    let latestRuns = await db.select().from(etlRuns).orderBy(desc(etlRuns.completedAt)).limit(5);
    if (latestRuns.length === 0) {
      const firstRun = await runEtlPipeline();
      latestRuns = [firstRun];
    }

    const [studentMetrics, scheduleMetrics, sectionBreakdown, factTotals] = await Promise.all([
      db.select().from(dimStudents).orderBy(desc(dimStudents.totalHours), dimStudents.fullName),
      db.select().from(dimSchedules).orderBy(desc(dimSchedules.dutyDate)).limit(30),
      db
        .select({
          section: dimStudents.section,
          students: sql<number>`count(*)::int`,
          completedSessions: sql<number>`coalesce(sum(${dimStudents.completedSessions}), 0)::int`,
          totalHours: sql<number>`coalesce(sum(${dimStudents.totalHours}::numeric), 0)::float8`,
        })
        .from(dimStudents)
        .groupBy(dimStudents.section)
        .orderBy(desc(sql`coalesce(sum(${dimStudents.totalHours}::numeric), 0)`)),
      db
        .select({
          totalFacts: sql<number>`count(*)::int`,
          completedFacts: sql<number>`count(*) filter (where ${factDutyAttendance.renderedMinutes} > 0)::int`,
          totalHours: sql<number>`coalesce(sum(${factDutyAttendance.renderedHours}::numeric), 0)::float8`,
          totalProofs: sql<number>`coalesce(sum(${factDutyAttendance.proofCount}), 0)::int`,
        })
        .from(factDutyAttendance),
    ]);

    return {
      totals: factTotals[0] ?? { totalFacts: 0, completedFacts: 0, totalHours: 0, totalProofs: 0 },
      latestRun: latestRuns[0] ?? null,
      recentRuns: latestRuns,
      sectionBreakdown,
      topStudents: studentMetrics.slice(0, 20).map((s) => ({
        studentId: s.studentId,
        studentNumber: s.studentNumber,
        fullName: s.fullName,
        section: s.section,
        totalSessions: s.totalSessions,
        completedSessions: s.completedSessions,
        totalHours: Number(s.totalHours),
        goalProgressPct: s.goalProgressPct,
      })),
      recentSchedules: scheduleMetrics.map((sc) => ({
        scheduleId: sc.scheduleId,
        dutyDate: sc.dutyDate,
        maxCapacity: sc.maxCapacity,
        totalBookings: sc.totalBookings,
        completedBookings: sc.completedBookings,
        utilizationPct: sc.utilizationPct,
      })),
    };
  } catch (error) {
    console.error('Failed to query PostgreSQL reporting schema:', error);
    throw new Error('Failed to load reporting warehouse.', { cause: error });
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateScheduleMetrics,
  aggregateStudentMetrics,
  buildGoogleSheetsExportPayload,
  computeGoalProgressPct,
  computeUtilizationPct,
  roundHoursFromMinutes,
} from '../src/services/etl-sync-rules.ts';

test('roundHoursFromMinutes and percentage helpers handle edge cases cleanly', () => {
  assert.equal(roundHoursFromMinutes(540), 9);
  assert.equal(roundHoursFromMinutes(90), 1.5);
  assert.equal(roundHoursFromMinutes(-10), 0);
  assert.equal(computeGoalProgressPct(20, 40), 50);
  assert.equal(computeGoalProgressPct(60, 40), 100);
  assert.equal(computeUtilizationPct(3, 5), 60);
  assert.equal(computeUtilizationPct(8, 5), 100);
});

test('aggregateStudentMetrics and aggregateScheduleMetrics transform warehouse facts accurately', () => {
  const student = {
    studentId: 'stu-1',
    studentNumber: '2026-0001',
    fullName: 'Augustine Simpao',
    section: 'BSIT 3-1',
  };
  const schedule = {
    scheduleId: 'sch-1',
    dutyDate: '2026-11-26',
    maxCapacity: 5,
  };
  const facts = [
    {
      reservationId: 'res-1',
      studentId: 'stu-1',
      scheduleId: 'sch-1',
      dutyDate: '2026-11-26',
      section: 'BSIT 3-1',
      bookingStatus: 'completed',
      renderedMinutes: 540,
      hasTimeIn: true,
      hasTimeOut: true,
      proofCount: 2,
      verifiedProofCount: 1,
    },
    {
      reservationId: 'res-2',
      studentId: 'stu-1',
      scheduleId: 'sch-1',
      dutyDate: '2026-11-26',
      section: 'BSIT 3-1',
      bookingStatus: 'confirmed',
      renderedMinutes: 0,
      hasTimeIn: true,
      hasTimeOut: false,
      proofCount: 1,
      verifiedProofCount: 0,
    },
  ];

  const sRow = aggregateStudentMetrics(student, facts);
  assert.equal(sRow.totalSessions, 2);
  assert.equal(sRow.completedSessions, 1);
  assert.equal(sRow.totalHours, 9);
  assert.equal(sRow.goalProgressPct, 23);

  const scRow = aggregateScheduleMetrics(schedule, facts);
  assert.equal(scRow.totalBookings, 2);
  assert.equal(scRow.completedBookings, 1);
  assert.equal(scRow.utilizationPct, 40);
});

test('buildGoogleSheetsExportPayload builds 3 structured tabs with headers', () => {
  const payload = buildGoogleSheetsExportPayload({
    title: 'PLV Report',
    students: [
      {
        studentId: 'stu-1',
        studentNumber: '2026-0001',
        fullName: 'Augustine Simpao',
        section: 'BSIT 3-1',
        totalSessions: 3,
        completedSessions: 3,
        totalHours: 27,
        goalProgressPct: 68,
      },
    ],
    schedules: [
      {
        scheduleId: 'sch-1',
        dutyDate: '2026-11-26',
        maxCapacity: 5,
        totalBookings: 3,
        completedBookings: 1,
        utilizationPct: 60,
      },
    ],
    sectionSummary: [
      {
        section: 'BSIT 3-1',
        students: 1,
        completedSessions: 3,
        totalHours: 27,
      },
    ],
  });

  assert.equal(payload.properties.title, 'PLV Report');
  assert.equal(payload.sheets.length, 3);
  assert.equal(payload.ranges.sectionRows.length, 2);
  assert.equal(payload.ranges.studentRows.length, 2);
  assert.equal(payload.ranges.scheduleRows.length, 2);
});

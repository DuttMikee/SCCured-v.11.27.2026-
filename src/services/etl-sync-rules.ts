export const GOAL_HOURS_TARGET = 40;

export interface RawDutyFactInput {
  reservationId: string;
  studentId: string;
  scheduleId: string;
  dutyDate: string;
  section: string;
  bookingStatus: string;
  renderedMinutes: number;
  hasTimeIn: boolean;
  hasTimeOut: boolean;
  proofCount: number;
  verifiedProofCount: number;
}

export interface StudentWarehouseRow {
  studentId: string;
  studentNumber: string;
  fullName: string;
  section: string;
  totalSessions: number;
  completedSessions: number;
  totalHours: number;
  goalProgressPct: number;
}

export interface ScheduleWarehouseRow {
  scheduleId: string;
  dutyDate: string;
  maxCapacity: number;
  totalBookings: number;
  completedBookings: number;
  utilizationPct: number;
}

export function roundHoursFromMinutes(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.round((minutes / 60) * 100) / 100;
}

export function computeGoalProgressPct(hours: number, goalHours = GOAL_HOURS_TARGET): number {
  if (goalHours <= 0 || !Number.isFinite(hours) || hours <= 0) return 0;
  return Math.min(100, Math.round((hours / goalHours) * 100));
}

export function computeUtilizationPct(totalBookings: number, maxCapacity: number): number {
  if (maxCapacity <= 0 || !Number.isFinite(totalBookings) || totalBookings <= 0) return 0;
  return Math.min(100, Math.round((totalBookings / maxCapacity) * 100));
}

export function aggregateStudentMetrics(
  student: { studentId: string; studentNumber: string; fullName: string; section: string },
  facts: RawDutyFactInput[]
): StudentWarehouseRow {
  const mine = facts.filter((f) => f.studentId === student.studentId && f.bookingStatus !== 'cancelled');
  const completed = mine.filter((f) => f.hasTimeIn && f.hasTimeOut);
  const totalMinutes = completed.reduce((sum, f) => sum + Math.max(0, f.renderedMinutes), 0);
  const totalHours = roundHoursFromMinutes(totalMinutes);
  return {
    studentId: student.studentId,
    studentNumber: student.studentNumber,
    fullName: student.fullName,
    section: student.section,
    totalSessions: mine.length,
    completedSessions: completed.length,
    totalHours,
    goalProgressPct: computeGoalProgressPct(totalHours),
  };
}

export function aggregateScheduleMetrics(
  schedule: { scheduleId: string; dutyDate: string; maxCapacity: number },
  facts: RawDutyFactInput[]
): ScheduleWarehouseRow {
  const active = facts.filter((f) => f.scheduleId === schedule.scheduleId && f.bookingStatus !== 'cancelled');
  const completed = active.filter((f) => f.hasTimeIn && f.hasTimeOut);
  return {
    scheduleId: schedule.scheduleId,
    dutyDate: schedule.dutyDate,
    maxCapacity: schedule.maxCapacity,
    totalBookings: active.length,
    completedBookings: completed.length,
    utilizationPct: computeUtilizationPct(active.length, schedule.maxCapacity),
  };
}

export function buildGoogleSheetsExportPayload(params: {
  title: string;
  students: StudentWarehouseRow[];
  schedules: ScheduleWarehouseRow[];
  sectionSummary: { section: string; students: number; totalHours: number; completedSessions: number }[];
}) {
  const studentRows: (string | number)[][] = [
    ['Student Number', 'Full Name', 'Section', 'Total Bookings', 'Completed Sessions', 'Total Hours', 'Goal Progress (%)'],
    ...params.students.map((s) => [
      s.studentNumber,
      s.fullName,
      s.section,
      s.totalSessions,
      s.completedSessions,
      s.totalHours,
      s.goalProgressPct,
    ]),
  ];

  const scheduleRows: (string | number)[][] = [
    ['Duty Date', 'Max Capacity', 'Total Bookings', 'Completed Bookings', 'Utilization (%)'],
    ...params.schedules.map((d) => [
      d.dutyDate,
      d.maxCapacity,
      d.totalBookings,
      d.completedBookings,
      d.utilizationPct,
    ]),
  ];

  const sectionRows: (string | number)[][] = [
    ['Section', 'Students', 'Completed Sessions', 'Total Hours'],
    ...params.sectionSummary.map((sec) => [
      sec.section,
      sec.students,
      sec.completedSessions,
      sec.totalHours,
    ]),
  ];

  return {
    properties: { title: params.title },
    sheets: [
      { properties: { sheetId: 0, title: 'Section Analytics' } },
      { properties: { sheetId: 1, title: 'Student Warehouse' } },
      { properties: { sheetId: 2, title: 'Schedule Utilization' } },
    ],
    ranges: {
      sectionRows,
      studentRows,
      scheduleRows,
    },
  };
}

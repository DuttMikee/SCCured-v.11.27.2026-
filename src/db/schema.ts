import { relations } from 'drizzle-orm';
import {
  date,
  index,
  integer,
  numeric,
  pgSchema,
  pgTable,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// 1. USERS
export const users = pgTable('users', {
  userId: uuid('user_id').defaultRandom().primaryKey(),
  firebaseUid: text('firebase_uid').unique(),
  username: varchar('username', { length: 120 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  role: varchar('role', { length: 32 }).notNull().default('student'),
  status: varchar('status', { length: 32 }).notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. AUDIT_LOGS
export const auditLogs = pgTable('audit_logs', {
  logId: uuid('log_id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.userId, { onDelete: 'cascade' }),
  action: varchar('action', { length: 255 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. STUDENTS
export const students = pgTable(
  'students',
  {
    studentId: uuid('student_id').defaultRandom().primaryKey(),
    studentNumber: varchar('student_number', { length: 32 }).notNull(),
    fullName: varchar('full_name', { length: 160 }).notNull(),
    section: varchar('section', { length: 64 }).notNull(),
  },
  (table) => [index('idx_student_number').on(table.studentNumber)]
);

// 4. DUTY_SCHEDULES
export const dutySchedules = pgTable(
  'duty_schedules',
  {
    scheduleId: uuid('schedule_id').defaultRandom().primaryKey(),
    dutyDate: date('duty_date', { mode: 'string' }).notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
    maxCapacity: integer('max_capacity').notNull().default(5),
    status: varchar('status', { length: 32 }).notNull().default('open'),
  },
  (table) => [index('idx_schedule_date').on(table.dutyDate)]
);

// 5. RESERVATIONS
export const reservations = pgTable(
  'reservations',
  {
    reservationId: uuid('reservation_id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.studentId, { onDelete: 'cascade' }),
    scheduleId: uuid('schedule_id')
      .notNull()
      .references(() => dutySchedules.scheduleId, { onDelete: 'cascade' }),
    bookingStatus: varchar('booking_status', { length: 32 })
      .notNull()
      .default('confirmed'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_reservation_student').on(table.studentId),
    index('idx_reservation_schedule').on(table.scheduleId),
  ]
);

// 6. ATTENDANCE
export const attendance = pgTable(
  'attendance',
  {
    attendanceId: uuid('attendance_id').defaultRandom().primaryKey(),
    reservationId: uuid('reservation_id')
      .notNull()
      .references(() => reservations.reservationId, { onDelete: 'cascade' }),
    timeIn: timestamp('time_in'),
    timeOut: timestamp('time_out'),
    renderedMinutes: integer('rendered_minutes').notNull().default(0),
  },
  (table) => [uniqueIndex('idx_attendance_reservation').on(table.reservationId)]
);

// 7. PROOF_OF_SERVICE
export const proofOfService = pgTable('proof_of_service', {
  proofId: uuid('proof_id').defaultRandom().primaryKey(),
  attendanceId: uuid('attendance_id')
    .notNull()
    .references(() => attendance.attendanceId, { onDelete: 'cascade' }),
  photoUrl: text('photo_url').notNull(),
  verificationStatus: varchar('verification_status', { length: 32 })
    .notNull()
    .default('pending'),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
});

// 8. SYNC_LOGS
export const syncLogs = pgTable('sync_logs', {
  syncId: uuid('sync_id').defaultRandom().primaryKey(),
  recordId: uuid('record_id').notNull(),
  tableName: varchar('table_name', { length: 64 }).notNull(),
  syncStatus: varchar('sync_status', { length: 32 }).notNull().default('synced'),
  syncedAt: timestamp('synced_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  auditLogs: many(auditLogs),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  user: one(users, {
    fields: [auditLogs.userId],
    references: [users.userId],
  }),
}));

export const studentsRelations = relations(students, ({ many }) => ({
  reservations: many(reservations),
}));

export const dutySchedulesRelations = relations(dutySchedules, ({ many }) => ({
  reservations: many(reservations),
}));

export const reservationsRelations = relations(reservations, ({ one }) => ({
  student: one(students, {
    fields: [reservations.studentId],
    references: [students.studentId],
  }),
  schedule: one(dutySchedules, {
    fields: [reservations.scheduleId],
    references: [dutySchedules.scheduleId],
  }),
  attendance: one(attendance, {
    fields: [reservations.reservationId],
    references: [attendance.reservationId],
  }),
}));

export const attendanceRelations = relations(attendance, ({ one, many }) => ({
  reservation: one(reservations, {
    fields: [attendance.reservationId],
    references: [reservations.reservationId],
  }),
  proofs: many(proofOfService),
}));

export const proofOfServiceRelations = relations(proofOfService, ({ one }) => ({
  attendance: one(attendance, {
    fields: [proofOfService.attendanceId],
    references: [attendance.attendanceId],
  }),
}));

// Data Warehouse: PostgreSQL Reporting Schema
export const reportingSchema = pgSchema('reporting');

export const dimStudents = reportingSchema.table('dim_students', {
  studentKey: uuid('student_key').defaultRandom().primaryKey(),
  studentId: uuid('student_id').notNull().unique(),
  studentNumber: varchar('student_number', { length: 32 }).notNull(),
  fullName: varchar('full_name', { length: 160 }).notNull(),
  section: varchar('section', { length: 64 }).notNull(),
  totalSessions: integer('total_sessions').notNull().default(0),
  completedSessions: integer('completed_sessions').notNull().default(0),
  totalHours: numeric('total_hours', { precision: 8, scale: 2 }).notNull().default('0'),
  goalProgressPct: integer('goal_progress_pct').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dimSchedules = reportingSchema.table('dim_schedules', {
  scheduleKey: uuid('schedule_key').defaultRandom().primaryKey(),
  scheduleId: uuid('schedule_id').notNull().unique(),
  dutyDate: date('duty_date', { mode: 'string' }).notNull(),
  maxCapacity: integer('max_capacity').notNull().default(5),
  totalBookings: integer('total_bookings').notNull().default(0),
  completedBookings: integer('completed_bookings').notNull().default(0),
  utilizationPct: integer('utilization_pct').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const factDutyAttendance = reportingSchema.table('fact_duty_attendance', {
  factId: uuid('fact_id').defaultRandom().primaryKey(),
  reservationId: uuid('reservation_id').notNull().unique(),
  studentId: uuid('student_id').notNull(),
  scheduleId: uuid('schedule_id').notNull(),
  dutyDate: date('duty_date', { mode: 'string' }).notNull(),
  section: varchar('section', { length: 64 }).notNull(),
  bookingStatus: varchar('booking_status', { length: 32 }).notNull(),
  renderedMinutes: integer('rendered_minutes').notNull().default(0),
  renderedHours: numeric('rendered_hours', { precision: 8, scale: 2 }).notNull().default('0'),
  proofCount: integer('proof_count').notNull().default(0),
  verifiedProofCount: integer('verified_proof_count').notNull().default(0),
  loadedAt: timestamp('loaded_at').defaultNow().notNull(),
});

export const etlRuns = reportingSchema.table('etl_runs', {
  runId: uuid('run_id').defaultRandom().primaryKey(),
  recordsExtracted: integer('records_extracted').notNull().default(0),
  recordsLoaded: integer('records_loaded').notNull().default(0),
  status: varchar('status', { length: 32 }).notNull().default('completed'),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at').defaultNow().notNull(),
});


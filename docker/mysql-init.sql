CREATE DATABASE IF NOT EXISTS sccured_backup;
USE sccured_backup;

CREATE TABLE IF NOT EXISTS users (
  user_id CHAR(36) PRIMARY KEY,
  firebase_uid VARCHAR(255) UNIQUE NULL,
  username VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'student',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
  log_id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  action VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS students (
  student_id CHAR(36) PRIMARY KEY,
  student_number VARCHAR(32) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  section VARCHAR(64) NOT NULL,
  INDEX idx_student_number (student_number)
);

CREATE TABLE IF NOT EXISTS duty_schedules (
  schedule_id CHAR(36) PRIMARY KEY,
  duty_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  max_capacity INT NOT NULL DEFAULT 5,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  INDEX idx_schedule_date (duty_date)
);

CREATE TABLE IF NOT EXISTS reservations (
  reservation_id CHAR(36) PRIMARY KEY,
  student_id CHAR(36) NOT NULL,
  schedule_id CHAR(36) NOT NULL,
  booking_status VARCHAR(32) NOT NULL DEFAULT 'confirmed',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reservation_student (student_id),
  INDEX idx_reservation_schedule (schedule_id),
  CONSTRAINT fk_res_student FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
  CONSTRAINT fk_res_schedule FOREIGN KEY (schedule_id) REFERENCES duty_schedules(schedule_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attendance (
  attendance_id CHAR(36) PRIMARY KEY,
  reservation_id CHAR(36) NOT NULL UNIQUE,
  time_in DATETIME NULL,
  time_out DATETIME NULL,
  rendered_minutes INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_att_res FOREIGN KEY (reservation_id) REFERENCES reservations(reservation_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS proof_of_service (
  proof_id CHAR(36) PRIMARY KEY,
  attendance_id CHAR(36) NOT NULL,
  photo_url LONGTEXT NOT NULL,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'pending',
  submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_proof_att FOREIGN KEY (attendance_id) REFERENCES attendance(attendance_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sync_logs (
  sync_id CHAR(36) PRIMARY KEY,
  record_id CHAR(36) NOT NULL,
  table_name VARCHAR(64) NOT NULL,
  sync_status VARCHAR(32) NOT NULL DEFAULT 'synced',
  synced_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

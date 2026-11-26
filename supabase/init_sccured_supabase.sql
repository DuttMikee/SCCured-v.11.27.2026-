-- ============================================================================
-- SCcured PLV Library Duty Social Contract — Supabase PostgreSQL Setup Script
-- Creates:
--   1) 8 Operational Tables (public schema) + Foreign Keys + 5 Indexes
--   2) PostgreSQL Reporting Data Warehouse (reporting schema: 4 tables)
--   3) Row-Level Security (RLS) enabled on operational tables
--   4) 100 deterministic rows in EVERY operational table + initial ETL load
-- Safe to paste and run once in Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Operational Tables (public schema)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.users (
  user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid text UNIQUE,
  username varchar(120) NOT NULL UNIQUE,
  password_hash varchar(255) NOT NULL,
  role varchar(32) NOT NULL DEFAULT 'student',
  status varchar(32) NOT NULL DEFAULT 'active',
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  log_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  action varchar(255) NOT NULL,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.students (
  student_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_number varchar(32) NOT NULL,
  full_name varchar(160) NOT NULL,
  section varchar(64) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.duty_schedules (
  schedule_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  duty_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  max_capacity integer NOT NULL DEFAULT 5,
  status varchar(32) NOT NULL DEFAULT 'open'
);

CREATE TABLE IF NOT EXISTS public.reservations (
  reservation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(student_id) ON DELETE CASCADE,
  schedule_id uuid NOT NULL REFERENCES public.duty_schedules(schedule_id) ON DELETE CASCADE,
  booking_status varchar(32) NOT NULL DEFAULT 'confirmed',
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.attendance (
  attendance_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES public.reservations(reservation_id) ON DELETE CASCADE,
  time_in timestamp,
  time_out timestamp,
  rendered_minutes integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.proof_of_service (
  proof_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_id uuid NOT NULL REFERENCES public.attendance(attendance_id) ON DELETE CASCADE,
  photo_url text NOT NULL,
  verification_status varchar(32) NOT NULL DEFAULT 'pending',
  submitted_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sync_logs (
  sync_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_id uuid NOT NULL,
  table_name varchar(64) NOT NULL,
  sync_status varchar(32) NOT NULL DEFAULT 'synced',
  synced_at timestamp NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. Query Optimization Indexes (Section 8.2)
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_student_number ON public.students(student_number);
CREATE INDEX IF NOT EXISTS idx_reservation_student ON public.reservations(student_id);
CREATE INDEX IF NOT EXISTS idx_reservation_schedule ON public.reservations(schedule_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_reservation ON public.attendance(reservation_id);
CREATE INDEX IF NOT EXISTS idx_schedule_date ON public.duty_schedules(duty_date);

-- ----------------------------------------------------------------------------
-- 3. Data Warehouse: PostgreSQL Reporting Schema
-- ----------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS reporting;

CREATE TABLE IF NOT EXISTS reporting.dim_students (
  student_key uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL UNIQUE,
  student_number varchar(32) NOT NULL,
  full_name varchar(160) NOT NULL,
  section varchar(64) NOT NULL,
  total_sessions integer NOT NULL DEFAULT 0,
  completed_sessions integer NOT NULL DEFAULT 0,
  total_hours numeric(8, 2) NOT NULL DEFAULT 0,
  goal_progress_pct integer NOT NULL DEFAULT 0,
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reporting.dim_schedules (
  schedule_key uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL UNIQUE,
  duty_date date NOT NULL,
  max_capacity integer NOT NULL DEFAULT 5,
  total_bookings integer NOT NULL DEFAULT 0,
  completed_bookings integer NOT NULL DEFAULT 0,
  utilization_pct integer NOT NULL DEFAULT 0,
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reporting.fact_duty_attendance (
  fact_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL UNIQUE,
  student_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  duty_date date NOT NULL,
  section varchar(64) NOT NULL,
  booking_status varchar(32) NOT NULL,
  rendered_minutes integer NOT NULL DEFAULT 0,
  rendered_hours numeric(8, 2) NOT NULL DEFAULT 0,
  proof_count integer NOT NULL DEFAULT 0,
  verified_proof_count integer NOT NULL DEFAULT 0,
  loaded_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reporting.etl_runs (
  run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  records_extracted integer NOT NULL DEFAULT 0,
  records_loaded integer NOT NULL DEFAULT 0,
  status varchar(32) NOT NULL DEFAULT 'completed',
  started_at timestamp NOT NULL DEFAULT now(),
  completed_at timestamp NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 4. Row-Level Security (Section 8.1)
-- Restricts direct anonymous REST access while Express (postgres role) manages RBAC.
-- ----------------------------------------------------------------------------

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proof_of_service ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 5. Seed 100 Datasets in Every Operational Table (idempotent: runs only if empty)
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  v_existing integer;
  v_target_weekday date;
  v_first_names text[] := ARRAY['Paolo','Bea','Carlo','Bianca','Rafael','Camille','Miguel','Sofia','Gabriel','Hannah'];
  v_last_names  text[] := ARRAY['Aquino','Reyes','Cruz','Bautista','Ocampo','Garcia','Mendoza','Torres','Navarro','Ramos'];
  v_sections    text[] := ARRAY['BSIT 2-1','BSIT 2-2','BSIT 2-4','BSIT 2-6','BSIT 2-8','BSIT 2-9','BSIT 3-1','BSIT 3-9','BSIT 4-1','BSIT 4-2','BSIT 4-3','BSIT 4-5','BSIT 4-7','BSIT 4-9'];
  v_sample_photo text := 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="100%25" height="100%25" fill="%23eef3ff"/><text x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle" fill="%2300268a" font-family="sans-serif" font-size="16">PLV Library Duty Proof</text></svg>';
  v_user_ids uuid[] := '{}';
  v_student_ids uuid[] := '{}';
  v_schedule_ids uuid[] := '{}';
  v_schedule_dates date[] := '{}';
  v_reservation_ids uuid[] := '{}';
  v_attendance_ids uuid[] := '{}';
  v_core_rec record;
  v_uid uuid;
  v_sid uuid;
  v_sch_id uuid;
  v_res_id uuid;
  v_att_id uuid;
  v_d date;
  v_idx integer;
BEGIN
  SELECT count(*) INTO v_existing FROM public.users;
  IF v_existing > 0 THEN
    RAISE NOTICE 'Operational tables already contain data; skipping seed.';
    RETURN;
  END IF;

  -- 1) 100 USERS: 1 unclaimed bootstrap admin + 10 officers + 89 students
  INSERT INTO public.users (username, password_hash, role, status)
  VALUES ('admin', 'unclaimed_bootstrap', 'admin', 'unclaimed')
  RETURNING user_id INTO v_uid;
  v_user_ids := array_append(v_user_ids, v_uid);

  FOR i IN 1..10 LOOP
    INSERT INTO public.users (username, password_hash, role, status)
    VALUES ('officer_' || lpad(i::text, 2, '0'), 'session_access', 'officer', 'active')
    RETURNING user_id INTO v_uid;
    v_user_ids := array_append(v_user_ids, v_uid);
  END LOOP;

  FOR i IN 1..89 LOOP
    INSERT INTO public.users (username, password_hash, role, status)
    VALUES ('student_' || lpad(i::text, 2, '0'), 'session_access', 'student', 'active')
    RETURNING user_id INTO v_uid;
    v_user_ids := array_append(v_user_ids, v_uid);
  END LOOP;

  -- 2) 100 AUDIT_LOGS
  FOR i IN 1..100 LOOP
    INSERT INTO public.audit_logs (user_id, action)
    VALUES (
      v_user_ids[1 + ((i - 1) % array_length(v_user_ids, 1))],
      CASE
        WHEN i = 1 THEN 'SEED_BOOTSTRAP_ADMIN'
        WHEN i <= 11 THEN 'OFFICER_ACCOUNT_READY:' || lpad((i - 1)::text, 2, '0')
        ELSE 'STUDENT_RECORD_SYNCED:' || lpad(i::text, 3, '0')
      END
    );
  END LOOP;

  -- 3) 100 STUDENTS (11 core PLV students + 89 generated PLV students)
  FOR v_core_rec IN
    SELECT * FROM (VALUES
      ('2026-0001', 'NJ Rodrigo', 'BSIT 2-1'),
      ('2026-0002', 'Peter Amisola', 'BSIT 2-1'),
      ('2026-0003', 'Mhika Cahambing', 'BSIT 2-1'),
      ('2026-0004', 'Jullia De Guzman', 'BSIT 2-1'),
      ('2026-0005', 'Reign Nicole Galang', 'BSIT 2-1'),
      ('2026-0006', 'Kenjie Manuel', 'BSIT 2-1'),
      ('2026-0007', 'Augustine Simpao', 'BSIT 3-9'),
      ('2026-0008', 'Vhalerie Soriano', 'BSIT 3-9'),
      ('2026-0009', 'Jeraldine Tabayoyong', 'BSIT 3-9'),
      ('2026-0010', 'Christian Dela Cruz', 'BSIT 2-9'),
      ('2026-0011', 'Ana Dizon', 'BSIT 2-9')
    ) AS core(num, full_name, sec)
  LOOP
    INSERT INTO public.students (student_number, full_name, section)
    VALUES (v_core_rec.num, v_core_rec.full_name, v_core_rec.sec)
    RETURNING student_id INTO v_sid;
    v_student_ids := array_append(v_student_ids, v_sid);
  END LOOP;

  FOR i IN 12..100 LOOP
    INSERT INTO public.students (student_number, full_name, section)
    VALUES (
      '2026-' || lpad(i::text, 4, '0'),
      v_first_names[1 + ((i - 1) % array_length(v_first_names, 1))] || ' ' ||
      v_last_names[1 + (((i - 1) / 10) % array_length(v_last_names, 1))],
      v_sections[1 + ((i - 1) % array_length(v_sections, 1))]
    )
    RETURNING student_id INTO v_sid;
    v_student_ids := array_append(v_student_ids, v_sid);
  END LOOP;

  -- 4) 100 DUTY_SCHEDULES (current/next weekday + 99 historical weekdays)
  v_target_weekday := CURRENT_DATE;
  WHILE EXTRACT(ISODOW FROM v_target_weekday) >= 6 LOOP
    v_target_weekday := v_target_weekday + 1;
  END LOOP;

  -- First schedule = current/next weekday (open for today's live booking/attendance)
  INSERT INTO public.duty_schedules (duty_date, start_time, end_time, max_capacity, status)
  VALUES (v_target_weekday, '08:00:00', '17:00:00', 5, 'open')
  RETURNING schedule_id INTO v_sch_id;
  v_schedule_ids := array_append(v_schedule_ids, v_sch_id);
  v_schedule_dates := array_append(v_schedule_dates, v_target_weekday);

  -- Remaining 99 past weekdays
  v_d := v_target_weekday - 1;
  v_idx := 1;
  WHILE v_idx < 100 LOOP
    IF EXTRACT(ISODOW FROM v_d) < 6 THEN
      INSERT INTO public.duty_schedules (duty_date, start_time, end_time, max_capacity, status)
      VALUES (v_d, '08:00:00', '17:00:00', 5, 'completed')
      RETURNING schedule_id INTO v_sch_id;
      v_schedule_ids := array_append(v_schedule_ids, v_sch_id);
      v_schedule_dates := array_append(v_schedule_dates, v_d);
      v_idx := v_idx + 1;
    END IF;
    v_d := v_d - 1;
  END LOOP;

  -- 5) 100 RESERVATIONS & 6) 100 ATTENDANCE & 7) 100 PROOF_OF_SERVICE
  -- First 3 reservations on current/next weekday (2 seats left out of 5)
  FOR i IN 1..3 LOOP
    INSERT INTO public.reservations (student_id, schedule_id, booking_status)
    VALUES (v_student_ids[i], v_schedule_ids[1], 'confirmed')
    RETURNING reservation_id INTO v_res_id;
    v_reservation_ids := array_append(v_reservation_ids, v_res_id);

    INSERT INTO public.attendance (reservation_id, time_in, time_out, rendered_minutes)
    VALUES (v_res_id, NULL, NULL, 0)
    RETURNING attendance_id INTO v_att_id;
    v_attendance_ids := array_append(v_attendance_ids, v_att_id);

    INSERT INTO public.proof_of_service (attendance_id, photo_url, verification_status)
    VALUES (v_att_id, v_sample_photo, 'pending');
  END LOOP;

  -- Remaining 97 completed duties across past weekdays (including 4 for Augustine Simpao = 36h)
  FOR i IN 4..100 LOOP
    IF i IN (4, 5, 6, 7) THEN
      v_sid := v_student_ids[7]; -- Augustine Simpao
    ELSE
      v_sid := v_student_ids[1 + ((i - 1) % array_length(v_student_ids, 1))];
    END IF;
    v_sch_id := v_schedule_ids[i];
    v_d := v_schedule_dates[i];

    INSERT INTO public.reservations (student_id, schedule_id, booking_status)
    VALUES (v_sid, v_sch_id, 'completed')
    RETURNING reservation_id INTO v_res_id;
    v_reservation_ids := array_append(v_reservation_ids, v_res_id);

    INSERT INTO public.attendance (reservation_id, time_in, time_out, rendered_minutes)
    VALUES (
      v_res_id,
      v_d::timestamp + time '08:00:00',
      v_d::timestamp + time '17:00:00',
      540
    )
    RETURNING attendance_id INTO v_att_id;
    v_attendance_ids := array_append(v_attendance_ids, v_att_id);

    INSERT INTO public.proof_of_service (attendance_id, photo_url, verification_status)
    VALUES (v_att_id, v_sample_photo, 'verified');
  END LOOP;

  -- 8) 100 SYNC_LOGS
  FOR i IN 1..100 LOOP
    INSERT INTO public.sync_logs (record_id, table_name, sync_status)
    VALUES (
      v_reservation_ids[i],
      CASE (i % 5)
        WHEN 0 THEN 'students'
        WHEN 1 THEN 'duty_schedules'
        WHEN 2 THEN 'reservations'
        WHEN 3 THEN 'attendance'
        ELSE 'proof_of_service'
      END,
      'synced'
    );
  END LOOP;

  -- 9) Initial ETL Load into reporting warehouse schema
  INSERT INTO reporting.fact_duty_attendance (
    reservation_id, student_id, schedule_id, duty_date, section,
    booking_status, rendered_minutes, rendered_hours, proof_count, verified_proof_count
  )
  SELECT
    res.reservation_id,
    res.student_id,
    res.schedule_id,
    ds.duty_date,
    st.section,
    res.booking_status,
    COALESCE(a.rendered_minutes, 0),
    ROUND(COALESCE(a.rendered_minutes, 0) / 60.0, 2),
    COUNT(p.proof_id)::int,
    COUNT(p.proof_id) FILTER (WHERE p.verification_status = 'verified')::int
  FROM public.reservations res
  JOIN public.students st ON st.student_id = res.student_id
  JOIN public.duty_schedules ds ON ds.schedule_id = res.schedule_id
  LEFT JOIN public.attendance a ON a.reservation_id = res.reservation_id
  LEFT JOIN public.proof_of_service p ON p.attendance_id = a.attendance_id
  GROUP BY res.reservation_id, res.student_id, res.schedule_id, ds.duty_date, st.section, res.booking_status, a.rendered_minutes
  ON CONFLICT (reservation_id) DO NOTHING;

  INSERT INTO reporting.dim_students (
    student_id, student_number, full_name, section,
    total_sessions, completed_sessions, total_hours, goal_progress_pct
  )
  SELECT
    st.student_id,
    st.student_number,
    st.full_name,
    st.section,
    COUNT(f.fact_id) FILTER (WHERE f.booking_status <> 'cancelled')::int,
    COUNT(f.fact_id) FILTER (WHERE f.rendered_minutes > 0)::int,
    COALESCE(ROUND(SUM(f.rendered_minutes) / 60.0, 2), 0),
    LEAST(100, COALESCE(ROUND((SUM(f.rendered_minutes) / 60.0 / 40.0) * 100), 0))::int
  FROM public.students st
  LEFT JOIN reporting.fact_duty_attendance f ON f.student_id = st.student_id
  GROUP BY st.student_id, st.student_number, st.full_name, st.section
  ON CONFLICT (student_id) DO NOTHING;

  INSERT INTO reporting.dim_schedules (
    schedule_id, duty_date, max_capacity, total_bookings, completed_bookings, utilization_pct
  )
  SELECT
    ds.schedule_id,
    ds.duty_date,
    ds.max_capacity,
    COUNT(f.fact_id) FILTER (WHERE f.booking_status <> 'cancelled')::int,
    COUNT(f.fact_id) FILTER (WHERE f.rendered_minutes > 0)::int,
    LEAST(100, ROUND((COUNT(f.fact_id)::numeric / GREATEST(ds.max_capacity, 1)) * 100))::int
  FROM public.duty_schedules ds
  LEFT JOIN reporting.fact_duty_attendance f ON f.schedule_id = ds.schedule_id
  GROUP BY ds.schedule_id, ds.duty_date, ds.max_capacity
  ON CONFLICT (schedule_id) DO NOTHING;

  INSERT INTO reporting.etl_runs (records_extracted, records_loaded, status)
  VALUES (400, 300, 'completed');
END $$;

-- Verify 100 rows in each of the 8 operational tables
SELECT 'users' AS table_name, count(*) AS row_count FROM public.users
UNION ALL SELECT 'audit_logs', count(*) FROM public.audit_logs
UNION ALL SELECT 'students', count(*) FROM public.students
UNION ALL SELECT 'duty_schedules', count(*) FROM public.duty_schedules
UNION ALL SELECT 'reservations', count(*) FROM public.reservations
UNION ALL SELECT 'attendance', count(*) FROM public.attendance
UNION ALL SELECT 'proof_of_service', count(*) FROM public.proof_of_service
UNION ALL SELECT 'sync_logs', count(*) FROM public.sync_logs;

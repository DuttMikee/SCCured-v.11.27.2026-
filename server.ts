import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  type AppRole,
  ForbiddenGoogleError,
  addAdminReservation,
  addStudentRecord,
  attachServiceProof,
  claimBootstrapAdmin,
  createPublicReservation,
  deleteReservationRecord,
  deleteStudentRecord,
  getBootstrapStatus,
  getFullLibraryState,
  getOrCreateFirebaseUser,
  getPublicSummary,
  getStudentSelfService,
  describeDatabaseSetupError,
  isDatabaseConnectionError,
  logAudit,
  recordAttendanceEvent,
  signInNonAdminRole,
  updateStudentRecord,
  verifyUserCredentials,
} from './src/db/queries.ts';
import { getReportingWarehouseOverview, runEtlPipeline } from './src/services/etl-service.ts';
import { getSyncStatusOverview, runDatabaseSync } from './src/services/sync-service.ts';
import { exportWarehouseToGoogleSheets } from './src/services/sheets-service.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { type AuthRequest, createSessionToken, requireAuth, requireRole } from './src/middleware/auth.ts';

const app = express();
const port = Number(process.env['PORT'] || 3000);
const wwwDir = path.resolve(process.cwd(), 'www');

app.use(express.json({ limit: '10mb' }));

// Allow Capacitor Android WebView and local dev origins to call the API.
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Google-Access-Token');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/auth/bootstrap', async (_req, res) => {
  try {
    const status = await getBootstrapStatus();
    res.json(status);
  } catch (error: unknown) {
    const setupMsg = describeDatabaseSetupError(error);
    if (setupMsg) {
      res.status(503).json({ error: setupMsg });
      return;
    }
    const status = isDatabaseConnectionError(error) ? 503 : 500;
    const msg =
      status === 503
        ? 'Database service is temporarily unavailable.'
        : error instanceof Error
          ? error.message
          : 'Failed to load setup status.';
    res.status(status).json({ error: msg });
  }
});

app.post('/api/auth/claim-admin', async (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.trim().length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }
  try {
    const user = await claimBootstrapAdmin(password.trim());
    const sessionUser = { userId: user.userId, username: user.username, role: 'admin' as const };
    const token = createSessionToken(sessionUser);
    res.status(201).json({ token, user: sessionUser });
  } catch (error: unknown) {
    const setupMsg = describeDatabaseSetupError(error);
    if (setupMsg) {
      res.status(503).json({ error: setupMsg });
      return;
    }
    if (isDatabaseConnectionError(error)) {
      res.status(503).json({
        error: 'Database is not connected. Configure SUPABASE_DB_* in your local .env file.',
      });
      return;
    }
    const msg = error instanceof Error ? error.message : 'Unable to claim admin password.';
    res.status(409).json({ error: msg });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const role = req.body?.role;
  const identity = typeof req.body?.identity === 'string' ? req.body.identity.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!identity || !['admin', 'officer', 'student'].includes(role)) {
    res.status(400).json({ error: 'Valid role and ID are required.' });
    return;
  }

  try {
    if (role === 'admin') {
      const user = await verifyUserCredentials(identity, password, 'admin');
      if (!user) {
        res.status(401).json({ error: 'Invalid admin credentials.' });
        return;
      }
      const sessionUser = { userId: user.userId, username: user.username, role: 'admin' as const };
      const token = createSessionToken(sessionUser);
      res.json({ token, user: sessionUser });
      return;
    }

    const user = await signInNonAdminRole(identity, role);
    if (!user) {
      if (role === 'student') {
        res.status(404).json({ error: 'That student number is not in the library records. Check it, or ask the library to add you.' });
      } else {
        res.status(401).json({ error: 'No Officer in Charge account uses that Staff ID. Ask the library administrator for access.' });
      }
      return;
    }
    const sessionUser = { userId: user.userId, username: user.username, role };
    const token = createSessionToken(sessionUser);
    res.json({ token, user: sessionUser });
  } catch (error: unknown) {
    const setupMsg = describeDatabaseSetupError(error);
    if (setupMsg) {
      res.status(503).json({ error: setupMsg });
      return;
    }
    if (isDatabaseConnectionError(error)) {
      res.status(503).json({
        error: 'Database is not connected. Configure SUPABASE_DB_* in your local .env file.',
      });
      return;
    }
    const msg = error instanceof Error ? error.message : 'Login failed.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/auth/firebase', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Firebase ID token.' });
    return;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch (error) {
    console.error('Firebase token exchange failed:', error);
    res.status(401).json({ error: 'Invalid Firebase token.' });
    return;
  }

  if (!decoded.email || decoded.email_verified === false) {
    res.status(403).json({ error: 'A verified Google email address is required.' });
    return;
  }

  const rawRole = req.body?.role;
  const requestedRole: AppRole | undefined =
    rawRole === 'admin' || rawRole === 'officer' || rawRole === 'student' ? rawRole : undefined;

  try {
    const dbUser = await getOrCreateFirebaseUser(decoded.uid, decoded.email, requestedRole);
    res.json({
      user: {
        userId: dbUser.userId,
        username: dbUser.username,
        role: dbUser.role,
      },
    });
  } catch (error) {
    if (error instanceof ForbiddenGoogleError) {
      res.status(403).json({ error: error.message });
      return;
    }
    if (isDatabaseConnectionError(error)) {
      res.status(503).json({
        error: 'Database is not connected. Configure SUPABASE_DB_* in your local .env file.',
      });
      return;
    }
    console.error('Firebase user database sync failed:', error);
    res.status(500).json({ error: 'Could not sync signed-in account with database.' });
  }
});

app.get('/api/public/summary', async (_req, res) => {
  try {
    const summary = await getPublicSummary();
    res.json(summary);
  } catch (error: unknown) {
    const setupMsg = describeDatabaseSetupError(error);
    if (setupMsg) {
      res.status(503).json({ error: setupMsg });
      return;
    }
    const status = isDatabaseConnectionError(error) ? 503 : 500;
    const msg =
      status === 503
        ? 'Schedule availability is temporarily unavailable.'
        : error instanceof Error
          ? error.message
          : 'Failed to load availability.';
    res.status(status).json({ error: msg });
  }
});

// Signed-in student: their own record and duty history.
app.get('/api/me', requireAuth, requireRole('student'), async (req: AuthRequest, res) => {
  try {
    res.json(await getStudentSelfService(req.authUser!.username));
  } catch (error: unknown) {
    const setupMsg = describeDatabaseSetupError(error);
    res.status(setupMsg ? 503 : 500).json({ error: setupMsg ?? 'Could not load your duty records.' });
  }
});

// Reserving requires a signed-in student; the booking always uses their own student record.
app.post('/api/public/reserve', (_req, res) => {
  res.status(401).json({ error: 'Sign in as a student to reserve a duty slot.' });
});

app.post('/api/me/reserve', requireAuth, requireRole('student'), async (req: AuthRequest, res) => {
  const dateKey = typeof req.body?.dateKey === 'string' ? req.body.dateKey.trim() : '';
  if (!dateKey) {
    res.status(400).json({ error: 'Choose a duty date.' });
    return;
  }
  try {
    const me = await getStudentSelfService(req.authUser!.username);
    if (!me.student) {
      res.status(403).json({ error: 'Your student number is not in the library records. Ask the library to add you.' });
      return;
    }
    const result = await addAdminReservation(dateKey, me.student.id, req.authUser!.userId);
    if (!result.ok) {
      const reason =
        result.reason === 'Capacity reached or already booked.'
          ? 'That day is full, or you already have a booking on it.'
          : result.reason === 'Invalid date.'
            ? 'Choose an open duty day (Mon–Sat) from today onward.'
            : result.reason;
      res.status(400).json({ error: reason });
      return;
    }
    res.status(201).json(result);
  } catch (error: unknown) {
    const setupMsg = describeDatabaseSetupError(error);
    res.status(setupMsg ? 503 : 500).json({ error: setupMsg ?? 'Reservation failed. Please try again.' });
  }
});

app.get('/api/library/state', requireAuth, requireRole('admin', 'officer'), async (_req, res) => {
  try {
    const state = await getFullLibraryState();
    res.json(state);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to fetch library state.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/students', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const section = typeof req.body?.section === 'string' ? req.body.section.trim() : '';
  if (!name || !section) {
    res.status(400).json({ error: 'Name and section are required.' });
    return;
  }
  try {
    const created = await addStudentRecord(name, section, req.authUser!.userId);
    res.status(201).json({
      id: created.studentId,
      studentNumber: created.studentNumber,
      name: created.fullName,
      section: created.section,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to add student.';
    res.status(500).json({ error: msg });
  }
});

app.patch('/api/students/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const id = String(req.params['id'] || '');
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const section = typeof req.body?.section === 'string' ? req.body.section.trim() : '';
  if (!id || !name || !section) {
    res.status(400).json({ error: 'Valid student ID, name, and section are required.' });
    return;
  }
  try {
    const updated = await updateStudentRecord(id, name, section, req.authUser!.userId);
    if (!updated) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    res.json({
      id: updated.studentId,
      studentNumber: updated.studentNumber,
      name: updated.fullName,
      section: updated.section,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to update student.';
    res.status(500).json({ error: msg });
  }
});

app.delete('/api/students/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const id = String(req.params['id'] || '');
  if (!id) {
    res.status(400).json({ error: 'Valid student ID is required.' });
    return;
  }
  try {
    await deleteStudentRecord(id, req.authUser!.userId);
    res.json({ ok: true });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to delete student.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/reservations', requireAuth, requireRole('officer'), async (req: AuthRequest, res) => {
  const dateKey = typeof req.body?.dateKey === 'string' ? req.body.dateKey.trim() : '';
  const studentId = typeof req.body?.studentId === 'string' ? req.body.studentId.trim() : '';
  if (!dateKey || !studentId) {
    res.status(400).json({ error: 'Date and student ID are required.' });
    return;
  }
  try {
    const result = await addAdminReservation(dateKey, studentId, req.authUser!.userId);
    if (!result.ok) {
      res.status(400).json({ error: result.reason });
      return;
    }
    res.status(201).json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to add reservation.';
    res.status(500).json({ error: msg });
  }
});

app.delete('/api/reservations/:id', requireAuth, requireRole('officer'), async (req: AuthRequest, res) => {
  const id = String(req.params['id'] || '');
  if (!id) {
    res.status(400).json({ error: 'Reservation ID is required.' });
    return;
  }
  try {
    await deleteReservationRecord(id, req.authUser!.userId);
    res.json({ ok: true });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to remove reservation.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/attendance/:reservationId/check', requireAuth, requireRole('officer', 'admin'), async (req: AuthRequest, res) => {
  const reservationId = String(req.params['reservationId'] || '');
  const kind = req.body?.kind;
  const photo = typeof req.body?.photo === 'string' ? req.body.photo : '';
  if (!reservationId || (kind !== 'in' && kind !== 'out') || !photo) {
    res.status(400).json({ error: 'Reservation ID, event type, and duty photo are required.' });
    return;
  }
  try {
    const result = await recordAttendanceEvent(reservationId, kind, photo, req.authUser!.userId);
    if (!result.ok) {
      res.status(400).json({ error: result.reason });
      return;
    }
    res.json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to record attendance.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/proofs/:reservationId', requireAuth, requireRole('admin', 'officer'), async (req: AuthRequest, res) => {
  const reservationId = String(req.params['reservationId'] || '');
  const photo = typeof req.body?.photo === 'string' ? req.body.photo : '';
  if (!reservationId || !photo) {
    res.status(400).json({ error: 'Reservation ID and photo are required.' });
    return;
  }
  try {
    const ok = await attachServiceProof(reservationId, photo, req.authUser!.userId);
    if (!ok) {
      res.status(404).json({ error: 'Attendance record not found.' });
      return;
    }
    res.status(201).json({ ok: true });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to upload proof photo.';
    res.status(500).json({ error: msg });
  }
});

app.get('/api/analytics/overview', requireAuth, requireRole('admin', 'officer'), async (_req, res) => {
  try {
    const [warehouse, sync] = await Promise.all([
      getReportingWarehouseOverview(),
      getSyncStatusOverview(),
    ]);
    res.json({ warehouse, sync });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to load reporting analytics.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/analytics/etl', requireAuth, requireRole('admin', 'officer'), async (req: AuthRequest, res) => {
  try {
    const run = await runEtlPipeline();
    const warehouse = await getReportingWarehouseOverview();
    void logAudit(req.authUser!.userId, `RUN_ETL_PIPELINE:${run.runId}`);
    res.json({ run, warehouse });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'ETL pipeline failed.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/analytics/sync', requireAuth, requireRole('admin', 'officer'), async (req: AuthRequest, res) => {
  try {
    const syncResult = await runDatabaseSync();
    const syncOverview = await getSyncStatusOverview();
    void logAudit(req.authUser!.userId, `RUN_DB_SYNC:${syncResult.mode}`);
    res.json({ syncResult, syncOverview });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Database synchronization failed.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/analytics/export-sheets', requireAuth, requireRole('admin', 'officer'), async (req: AuthRequest, res) => {
  const googleTokenHeader = req.headers['x-google-access-token'];
  const googleToken = typeof googleTokenHeader === 'string' ? googleTokenHeader.trim() : '';
  if (!googleToken) {
    res.status(401).json({ error: 'Google Sheets permission is required. Sign in with Google first.' });
    return;
  }
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  try {
    const result = await exportWarehouseToGoogleSheets(googleToken, title);
    void logAudit(req.authUser!.userId, `EXPORT_GOOGLE_SHEETS:${result.spreadsheetId}`);
    res.status(201).json(result);
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to export analytics to Google Sheets.';
    res.status(502).json({ error: msg });
  }
});

const indexHtmlPath = path.join(wwwDir, 'index.html');
app.use(express.static(wwwDir));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) {
    next();
    return;
  }
  if (!fs.existsSync(indexHtmlPath)) {
    res
      .status(503)
      .type('text/plain')
      .send('Frontend build (www/index.html) not found. Run "npm run build" first, or use "npm run dev:live" and open http://localhost:4200.');
    return;
  }
  res.sendFile(indexHtmlPath);
});

app.listen(port, '0.0.0.0', () => {
  console.log(`SCcured server listening on http://0.0.0.0:${port}`);
});

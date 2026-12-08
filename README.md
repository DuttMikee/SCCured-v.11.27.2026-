# SCcured — unified Ionic system

One Ionic application for students, administrators, and officers in charge. The source projects are unchanged; this directory is the merged application.

## Run

1. Copy `.env.example` to `.env` and fill in your database settings (`SUPABASE_DB_*`, or `SQL_*` for a local PostgreSQL). Sign-in, reservations and records are stored in this database.
2. Install, create the database tables (first time only), and start everything:

```powershell
npm ci
npm run db:init
npm run dev:live
```

   `npm run db:init` creates the database if needed and runs `supabase/init_sccured_supabase.sql` (tables plus sample data). It is safe to run again.

3. Open **http://localhost:4200**.

### Optional: MySQL secondary backup

PostgreSQL is the main database. MySQL holds a backup copy, refreshed by **Sync backup** on the Analytics page.

1. In `.env`, set `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD` and `MYSQL_DATABASE` (default `sccured_backup`).
2. Run `npm run db:init:mysql` once to create the backup database and tables.
3. Restart the API server.

`npm run dev:live` starts two processes together: the API server (`server.ts`, port 3000) and the Angular dev server (port 4200, with live reload). The dev server forwards every `/api` request to the API server through `proxy.conf.json`.

Do not open the app with `ng serve` alone or with a static file server such as Live Server. Without the API server, sign-in fails with "The SCcured server isn't running".

Other commands:

```powershell
npm run dev        # build once, then serve the built app from server.ts at http://localhost:3000
npm start          # serve the existing www build from server.ts at http://localhost:3000
npm run build
npm test -- --watch=false
```

For an Android build, run `npm run build`, `npx cap sync android`, then `npx cap open android` with Android Studio installed.

## Roles

| Role | Demo login | Screens |
| --- | --- | --- |
| Student | Select Student and enter any ID | Home, capstone catalog, duty reservation |
| Admin | Select Admin; username `admin`, password `admin123` | Manage students, manage schedule, service records and PDF export |
| Officer in Charge | Select Officer in Charge and enter any staff ID | Dashboard, duty schedule, photo check-in/check-out |

Use the menu to switch roles or sign out. Reservations retain the original public name-and-section workflow. Admin and officer routes require the corresponding demo session. Reloading the application clears the login session; saved library data remains.

## Shared data and behavior

- All roles use the same `LibraryDataService`. The student/officer `DataService` is a facade over that store.
- Student reservations create or reuse a student by matching name and section, and appear in the admin and officer schedules.
- Admin edits and cancellations update the same records viewed by officers. Deleting a student also removes that student's bookings.
- Capacity is five students per weekday, with no duplicate student/date reservations and no past or weekend bookings.
- Officer attendance requires a photo for each event. Check-out requires check-in. Completed hours use elapsed check-in/check-out time, with no automatic lunch deduction.
- Admin records and PDFs count only checked-out sessions. Existing sample reservations do not count as completed work merely because their dates have passed.
- The calendar uses the current local date instead of the original admin mock date.

## Prototype boundary

Authentication remains a local demonstration. Role guards control navigation, not server security. Data is stored in this browser's localStorage under `plv-library-data-v1`, with an in-memory fallback when storage is unavailable. It is shared when switching roles within this app, not synchronized across devices, origins, or already-open tabs. Existing admin data on the same origin can be read; data from another origin must be migrated separately. The original student app's memory-only records cannot be recovered after its session ends.

A real deployment needs backend authentication, server-side role authorization, a shared database, and protected photo storage. No backend or database was present in the supplied Ionic projects.

## Validation

Production Angular build and automated tests cover role isolation, logout, shared booking/attendance data, capacity, duplicate rejection, date validation, persistence, student edits/deletions, and completed hours. Build warnings from inherited browser targets and jsPDF's CommonJS dependencies remain. Browser visual testing was attempted but the local headless browser could not launch in this environment.

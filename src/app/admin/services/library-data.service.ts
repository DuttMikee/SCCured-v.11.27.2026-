import { Injectable, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { apiUrl } from '../../api-url';
import { AuthService } from '../../auth.service';

export interface Student {
  id: string;
  studentNumber?: string;
  name: string;
  section: string;
}

/** One booked duty day. Completion requires officer check-in and check-out. */
export interface Duty {
  id: string;
  studentId: string;
  date: string; // YYYY-MM-DD
  hours: number;
  in?: string | null;
  out?: string | null;
  inPhoto?: string;
  outPhoto?: string;
  photo?: string;
  attendanceId?: string | null;
}

export const SEATS_PER_SLOT = 5;
export const GOAL_HOURS = 40;
export const SLOT_LABEL = '08:00–17:00';
export const SLOT_RANGE = '08:00 – 5:00 PM';
export const DEFAULT_SLOT_HOURS = 8;

export function toKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

@Injectable({ providedIn: 'root' })
export class LibraryDataService {
  private readonly auth = inject(AuthService);

  readonly revision = signal(0);
  readonly isLoading = signal(false);
  readonly hasLoaded = signal(false);
  readonly error = signal<string | null>(null);

  students: Student[] = [];
  duties: Duty[] = [];
  private seatsByDate: Record<string, number> = {};

  /**
   * Lookup tables rebuilt only when the student/duty arrays are replaced.
   * Without them every calendar cell and table row scanned every record on every render.
   */
  private lookup?: {
    students: Student[];
    duties: Duty[];
    byId: Map<string, Student>;
    byDate: Map<string, Duty[]>;
    booked: Set<string>;
  };

  private index() {
    const l = this.lookup;
    if (l && l.students === this.students && l.duties === this.duties) return l;
    const byId = new Map(this.students.map((s) => [s.id, s] as const));
    const byDate = new Map<string, Duty[]>();
    const booked = new Set<string>();
    for (const d of this.duties) {
      const list = byDate.get(d.date);
      if (list) list.push(d);
      else byDate.set(d.date, [d]);
      booked.add(d.date + '|' + d.studentId);
    }
    this.lookup = { students: this.students, duties: this.duties, byId, byDate, booked };
    return this.lookup;
  }

  private readonly router = inject(Router);
  private lastRefresh = 0;
  private refreshing = false;

  private get isStaff(): boolean {
    const role = this.auth.session()?.role;
    return !!this.auth.getToken() && (role === 'admin' || role === 'officer');
  }

  /**
   * Keeps staff screens current: reservations made by students after an officer/admin
   * signed in previously never appeared until they signed out and in again.
   */
  private refreshIfStale(maxAgeMs: number): void {
    if (!this.isStaff || this.refreshing || Date.now() - this.lastRefresh < maxAgeMs) return;
    void this.refreshFromServer();
    void this.refreshPublicSummary();
  }

  constructor() {
    this.refreshPublicSummary();

    // Opening any staff page reloads data that is more than 5 s old.
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe((e) => {
      const url = (e as NavigationEnd).urlAfterRedirects;
      if (/^\/(admin|officer|analytics)/.test(url)) this.refreshIfStale(5_000);
      else void this.refreshPublicSummary();
    });
    if (typeof window !== 'undefined') {
      // Returning to the tab, and every 30 s while it is visible.
      window.addEventListener('focus', () => this.refreshIfStale(5_000));
      setInterval(() => {
        if (document.visibilityState === 'visible') this.refreshIfStale(25_000);
      }, 30_000);
    }

    effect(() => {
      const session = this.auth.session();
      const token = this.auth.getToken();
      if (session && token && (session.role === 'admin' || session.role === 'officer')) {
        this.refreshFromServer();
      } else {
        this.hasLoaded.set(false);
        this.students = [];
        this.duties = [];
        this.revision.update((n) => n + 1);
      }
    });
  }

  // ---------- dates ----------
  today(): Date {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate());
  }

  /** Only Sunday (0) is closed; library duty runs Monday through Saturday. */
  isClosedDay(d: Date): boolean {
    return d.getDay() === 0;
  }

  isWeekend(d: Date): boolean {
    return d.getDay() === 0 || d.getDay() === 6;
  }

  isPast(d: Date): boolean {
    return d.getTime() < this.today().getTime();
  }

  // ---------- backend sync ----------
  async refreshPublicSummary(): Promise<void> {
    if (typeof fetch !== 'function') return;
    try {
      const res = await fetch(apiUrl('/api/public/summary'));
      if (!res.ok) return;
      const data = (await res.json()) as { seatsByDate?: Record<string, number> };
      if (data.seatsByDate) {
        this.seatsByDate = data.seatsByDate;
        this.revision.update((n) => n + 1);
      }
    } catch {
      // Keep running with current summary if offline
    }
  }

  async refreshFromServer(): Promise<void> {
    if (typeof fetch !== 'function' || !this.auth.getToken()) return;
    this.refreshing = true;
    this.lastRefresh = Date.now();
    this.isLoading.set(true);
    this.error.set(null);
    try {
      const res = await fetch(apiUrl('/api/library/state'), {
        headers: this.auth.authHeaders(),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        this.error.set(body?.error || 'Could not load library records.');
        return;
      }
      const data = (await res.json()) as {
        students: Student[];
        duties: Duty[];
      };
      this.students = data.students ?? [];
      this.duties = data.duties ?? [];
      const counts: Record<string, number> = {};
      for (const d of this.duties) {
        counts[d.date] = (counts[d.date] ?? 0) + 1;
      }
      this.seatsByDate = { ...this.seatsByDate, ...counts };
      this.hasLoaded.set(true);
      this.revision.update((n) => n + 1);
    } catch {
      this.error.set('Unable to reach database server.');
    } finally {
      this.refreshing = false;
      this.isLoading.set(false);
    }
  }

  // ---------- fast UI helpers ----------
  /** Reload server data in the background; the screen has already been updated locally. */
  private refreshInBackground(includeSummary = true): void {
    void this.refreshFromServer();
    if (includeSummary) void this.refreshPublicSummary();
  }

  /** Reload both data sets at the same time (one wait instead of two). */
  private refreshBoth(): Promise<unknown> {
    return Promise.all([this.refreshFromServer(), this.refreshPublicSummary()]);
  }

  /** Apply a local change immediately so the UI responds without waiting for the server. */
  private applyLocal(students: Student[], duties: Duty[]): void {
    const counts: Record<string, number> = {};
    for (const d of this.duties) counts[d.date] = (counts[d.date] ?? 0) - 1;
    for (const d of duties) counts[d.date] = (counts[d.date] ?? 0) + 1;
    const seats = { ...this.seatsByDate };
    for (const [key, delta] of Object.entries(counts)) seats[key] = Math.max(0, (seats[key] ?? 0) + delta);
    this.seatsByDate = seats;
    this.students = students;
    this.duties = duties;
    this.revision.update((n) => n + 1);
  }

  private nowHHMM(): string {
    return new Date().toTimeString().slice(0, 5);
  }

  // ---------- students ----------
  async addStudent(name: string, section: string): Promise<boolean> {
    const cleanName = name.trim();
    const cleanSection = section.trim();
    if (!cleanName || !cleanSection) return false;
    try {
      const res = await fetch(apiUrl('/api/students'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ name: cleanName, section: cleanSection }),
      });
      if (!res.ok) return false;
      await this.refreshFromServer();
      return true;
    } catch {
      return false;
    }
  }

  async updateStudent(id: string, name: string, section: string): Promise<boolean> {
    const before = { students: this.students, duties: this.duties };
    this.applyLocal(
      this.students.map((s) => (s.id === id ? { ...s, name: name.trim(), section: section.trim() } : s)),
      this.duties
    );
    try {
      const res = await fetch(apiUrl(`/api/students/${encodeURIComponent(id)}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ name: name.trim(), section: section.trim() }),
      });
      if (!res.ok) {
        this.applyLocal(before.students, before.duties);
        return false;
      }
      this.refreshInBackground(false);
      return true;
    } catch {
      this.applyLocal(before.students, before.duties);
      return false;
    }
  }

  async removeStudent(id: string): Promise<boolean> {
    const before = { students: this.students, duties: this.duties };
    this.applyLocal(
      this.students.filter((s) => s.id !== id),
      this.duties.filter((d) => d.studentId !== id)
    );
    try {
      const res = await fetch(apiUrl(`/api/students/${encodeURIComponent(id)}`), {
        method: 'DELETE',
        headers: this.auth.authHeaders(),
      });
      if (!res.ok) {
        this.applyLocal(before.students, before.duties);
        return false;
      }
      this.refreshInBackground();
      return true;
    } catch {
      this.applyLocal(before.students, before.duties);
      return false;
    }
  }

  studentById(id: string): Student | undefined {
    return this.index().byId.get(id);
  }

  // ---------- schedule ----------
  dutiesOn(key: string): { duty: Duty; student: Student }[] {
    const { byId, byDate } = this.index();
    const result: { duty: Duty; student: Student }[] = [];
    for (const duty of byDate.get(key) ?? []) {
      const student = byId.get(duty.studentId);
      if (student) result.push({ duty, student });
    }
    return result;
  }

  seatsBooked(key: string): number {
    if (this.duties.length > 0) {
      const localCount = this.dutiesOn(key).length;
      if (localCount > 0) return localCount;
    }
    return this.seatsByDate[key] ?? 0;
  }

  isBooked(key: string, studentId: string): boolean {
    return this.index().booked.has(key + '|' + studentId);
  }

  async addBooking(key: string, studentId: string): Promise<boolean> {
    if (!this.auth.isOfficer()) return false;
    const date = fromKey(key);
    if (
      !Number.isFinite(date.getTime()) ||
      toKey(date) !== key ||
      this.isPast(date) ||
      this.isClosedDay(date) ||
      !this.studentById(studentId)
    ) {
      return false;
    }
    if (this.seatsBooked(key) >= SEATS_PER_SLOT || this.isBooked(key, studentId)) return false;
    try {
      const res = await fetch(apiUrl('/api/reservations'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ dateKey: key, studentId }),
      });
      if (!res.ok) return false;
      await this.refreshBoth();
      return true;
    } catch {
      return false;
    }
  }

  /** Message from the last failed reservation, for the Reserve page. */
  readonly reserveError = signal<string | null>(null);

  /** Books a duty for the signed-in student (their own record is used on the server). */
  async reservePublic(date: Date, name: string, section: string): Promise<boolean> {
    this.reserveError.set(null);
    if (
      !name.trim() ||
      !section.trim() ||
      !Number.isFinite(date.getTime()) ||
      this.isPast(date) ||
      this.isClosedDay(date) ||
      this.seatsBooked(toKey(date)) >= SEATS_PER_SLOT
    ) {
      return false;
    }
    const dateKey = toKey(date);
    try {
      const res = await fetch(apiUrl('/api/me/reserve'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ dateKey }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        this.reserveError.set(
          res.status === 401
            ? 'Your session has ended. Sign in again to reserve.'
            : typeof body?.error === 'string'
              ? body.error
              : 'Reservation unavailable. Choose another date.'
        );
        return false;
      }
      this.seatsByDate = { ...this.seatsByDate, [dateKey]: (this.seatsByDate[dateKey] ?? 0) + 1 };
      this.revision.update((n) => n + 1);
      void this.refreshPublicSummary();
      if (this.auth.getToken()) void this.refreshFromServer();
      return true;
    } catch {
      return false;
    }
  }

  async removeBooking(dutyId: string): Promise<boolean> {
    if (!this.auth.isOfficer()) return false;
    const before = { students: this.students, duties: this.duties };
    this.applyLocal(this.students, this.duties.filter((d) => d.id !== dutyId));
    try {
      const res = await fetch(apiUrl(`/api/reservations/${encodeURIComponent(dutyId)}`), {
        method: 'DELETE',
        headers: this.auth.authHeaders(),
      });
      if (!res.ok) {
        this.applyLocal(before.students, before.duties);
        return false;
      }
      this.refreshInBackground();
      return true;
    } catch {
      this.applyLocal(before.students, before.duties);
      return false;
    }
  }

  async recordAttendance(reservationId: string, kind: 'in' | 'out', photo: string): Promise<boolean> {
    if (!photo) return false;
    try {
      const res = await fetch(apiUrl(`/api/attendance/${encodeURIComponent(reservationId)}/check`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ kind, photo }),
      });
      if (!res.ok) return false;
      const time = this.nowHHMM();
      this.applyLocal(
        this.students,
        this.duties.map((d) =>
          d.id !== reservationId
            ? d
            : kind === 'in'
              ? { ...d, in: time, inPhoto: photo }
              : { ...d, out: time, outPhoto: photo, photo }
        )
      );
      this.refreshInBackground(false);
      return true;
    } catch {
      return false;
    }
  }

  // ---------- records ----------
  private completedCache?: { duties: Duty[]; todayKey: string; byStudent: Map<string, Duty[]>; hours: Map<string, number> };

  /** Completed duties and hours per student, rebuilt only when the data changes. */
  private completedIndex() {
    const todayKey = toKey(this.today());
    const c = this.completedCache;
    if (c && c.duties === this.duties && c.todayKey === todayKey) return c;
    const byStudent = new Map<string, Duty[]>();
    const hours = new Map<string, number>();
    for (const d of this.duties) {
      if (d.date > todayKey || !d.in || !d.out) continue;
      const list = byStudent.get(d.studentId);
      if (list) list.push(d);
      else byStudent.set(d.studentId, [d]);
      hours.set(d.studentId, (hours.get(d.studentId) ?? 0) + d.hours);
    }
    for (const list of byStudent.values()) list.sort((a, b) => (a.date < b.date ? 1 : -1));
    this.completedCache = { duties: this.duties, todayKey, byStudent, hours };
    return this.completedCache;
  }

  completedDuties(studentId: string): Duty[] {
    return this.completedIndex().byStudent.get(studentId) ?? [];
  }

  hoursFor(studentId: string): number {
    return this.completedIndex().hours.get(studentId) ?? 0;
  }

  async setPhoto(dutyId: string, dataUrl: string): Promise<boolean> {
    try {
      const res = await fetch(apiUrl(`/api/proofs/${encodeURIComponent(dutyId)}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ photo: dataUrl }),
      });
      if (!res.ok) return false;
      this.applyLocal(this.students, this.duties.map((d) => (d.id === dutyId ? { ...d, photo: dataUrl } : d)));
      this.refreshInBackground(false);
      return true;
    } catch {
      return false;
    }
  }
}

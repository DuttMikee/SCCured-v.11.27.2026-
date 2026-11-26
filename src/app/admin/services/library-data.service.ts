import { Injectable, effect, inject, signal } from '@angular/core';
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
  readonly error = signal<string | null>(null);

  students: Student[] = [];
  duties: Duty[] = [];
  private seatsByDate: Record<string, number> = {};

  constructor() {
    this.refreshPublicSummary();

    effect(() => {
      const session = this.auth.session();
      const token = this.auth.getToken();
      if (session && token && (session.role === 'admin' || session.role === 'officer')) {
        this.refreshFromServer();
      } else {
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
      const res = await fetch('/api/public/summary');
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
    this.isLoading.set(true);
    this.error.set(null);
    try {
      const res = await fetch('/api/library/state', {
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
      this.revision.update((n) => n + 1);
    } catch {
      this.error.set('Unable to reach database server.');
    } finally {
      this.isLoading.set(false);
    }
  }

  // ---------- students ----------
  async addStudent(name: string, section: string): Promise<boolean> {
    const cleanName = name.trim();
    const cleanSection = section.trim();
    if (!cleanName || !cleanSection) return false;
    try {
      const res = await fetch('/api/students', {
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
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ name: name.trim(), section: section.trim() }),
      });
      if (!res.ok) return false;
      await this.refreshFromServer();
      return true;
    } catch {
      return false;
    }
  }

  async removeStudent(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: this.auth.authHeaders(),
      });
      if (!res.ok) return false;
      await this.refreshFromServer();
      await this.refreshPublicSummary();
      return true;
    } catch {
      return false;
    }
  }

  studentById(id: string): Student | undefined {
    return this.students.find((s) => s.id === id);
  }

  // ---------- schedule ----------
  dutiesOn(key: string): { duty: Duty; student: Student }[] {
    return this.duties
      .filter((d) => d.date === key)
      .map((duty) => ({ duty, student: this.studentById(duty.studentId)! }))
      .filter((x) => !!x.student);
  }

  seatsBooked(key: string): number {
    if (this.duties.length > 0) {
      const localCount = this.dutiesOn(key).length;
      if (localCount > 0) return localCount;
    }
    return this.seatsByDate[key] ?? 0;
  }

  isBooked(key: string, studentId: string): boolean {
    return this.duties.some((d) => d.date === key && d.studentId === studentId);
  }

  async addBooking(key: string, studentId: string): Promise<boolean> {
    const date = fromKey(key);
    if (
      !Number.isFinite(date.getTime()) ||
      toKey(date) !== key ||
      this.isPast(date) ||
      this.isWeekend(date) ||
      !this.studentById(studentId)
    ) {
      return false;
    }
    if (this.seatsBooked(key) >= SEATS_PER_SLOT || this.isBooked(key, studentId)) return false;
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ dateKey: key, studentId }),
      });
      if (!res.ok) return false;
      await this.refreshFromServer();
      await this.refreshPublicSummary();
      return true;
    } catch {
      return false;
    }
  }

  async reservePublic(date: Date, name: string, section: string): Promise<boolean> {
    if (
      !name.trim() ||
      !section.trim() ||
      !Number.isFinite(date.getTime()) ||
      this.isPast(date) ||
      this.isWeekend(date) ||
      this.seatsBooked(toKey(date)) >= SEATS_PER_SLOT
    ) {
      return false;
    }
    const dateKey = toKey(date);
    try {
      const res = await fetch('/api/public/reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dateKey, name: name.trim(), section: section.trim() }),
      });
      if (!res.ok) return false;
      this.seatsByDate = { ...this.seatsByDate, [dateKey]: (this.seatsByDate[dateKey] ?? 0) + 1 };
      this.revision.update((n) => n + 1);
      await this.refreshPublicSummary();
      if (this.auth.getToken()) {
        await this.refreshFromServer();
      }
      return true;
    } catch {
      return false;
    }
  }

  async removeBooking(dutyId: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/reservations/${encodeURIComponent(dutyId)}`, {
        method: 'DELETE',
        headers: this.auth.authHeaders(),
      });
      if (!res.ok) return false;
      await this.refreshFromServer();
      await this.refreshPublicSummary();
      return true;
    } catch {
      return false;
    }
  }

  async recordAttendance(reservationId: string, kind: 'in' | 'out', photo: string): Promise<boolean> {
    if (!photo) return false;
    try {
      const res = await fetch(`/api/attendance/${encodeURIComponent(reservationId)}/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ kind, photo }),
      });
      if (!res.ok) return false;
      await this.refreshFromServer();
      return true;
    } catch {
      return false;
    }
  }

  // ---------- records ----------
  completedDuties(studentId: string): Duty[] {
    const todayKey = toKey(this.today());
    return this.duties
      .filter((d) => d.studentId === studentId && d.date <= todayKey && !!d.in && !!d.out)
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  }

  hoursFor(studentId: string): number {
    return this.completedDuties(studentId).reduce((sum, d) => sum + d.hours, 0);
  }

  async setPhoto(dutyId: string, dataUrl: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/proofs/${encodeURIComponent(dutyId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.auth.authHeaders() },
        body: JSON.stringify({ photo: dataUrl }),
      });
      if (!res.ok) return false;
      await this.refreshFromServer();
      return true;
    } catch {
      return false;
    }
  }
}

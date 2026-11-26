import { Injectable, computed, inject } from '@angular/core';
import { LibraryDataService, toKey } from './admin/services/library-data.service';

export interface Capstone {
  id: number;
  program: string;
  year: number;
  title: string;
  blurb: string;
}

export interface Cell {
  day: number;
  date: Date;
  off: boolean;
  past: boolean;
  booked: number;
}

export interface DutyRecord {
  id: string;
  date: string;
  name: string;
  section: string;
  in: string | null;
  out: string | null;
  inPhoto?: string;
  outPhoto?: string;
}

@Injectable({ providedIn: 'root' })
export class DataService {
  readonly store = inject(LibraryDataService);
  readonly seats = 5;
  readonly slotLabel = '08:00–17:00';

  capstones: Capstone[] = [
    {
      id: 1,
      program: 'BSIT',
      year: 2026,
      title: 'Library Seat Reservation System',
      blurb: 'A sample web-based approach to scheduling shared library spaces.',
    },
    {
      id: 2,
      program: 'BSIT',
      year: 2026,
      title: 'Community Resource Mapping Portal',
      blurb: 'A sample searchable directory for discovering local resources.',
    },
    {
      id: 3,
      program: 'BSIT',
      year: 2026,
      title: 'Learning Resource Inventory',
      blurb: 'A sample tool for tracking the availability of learning materials.',
    },
    {
      id: 4,
      program: 'BSIT',
      year: 2025,
      title: 'Student Project Archive',
      blurb: 'A sample digital archive that makes academic work easier to find.',
    },
    {
      id: 5,
      program: 'BSIT',
      year: 2025,
      title: 'Accessible Campus Wayfinding',
      blurb: 'A sample interface exploring clearer campus navigation.',
    },
    {
      id: 6,
      program: 'BSIT',
      year: 2025,
      title: 'Peer Study Scheduling Tool',
      blurb: 'A sample scheduling concept for collaborative student study.',
    },
  ];

  readonly records = computed<DutyRecord[]>(() => {
    this.store.revision();
    return this.store.duties.flatMap((d) => {
      const s = this.store.studentById(d.studentId);
      return s
        ? [
            {
              id: d.id,
              date: d.date,
              name: s.name,
              section: s.section,
              in: d.in ?? null,
              out: d.out ?? null,
              inPhoto: d.inPhoto,
              outPhoto: d.outPhoto,
            },
          ]
        : [];
    });
  });

  key(d: Date) {
    return toKey(d);
  }

  recordsOn(d: Date) {
    return this.records().filter((r) => r.date === this.key(d));
  }

  bookedOn(d: Date) {
    this.store.revision();
    return this.store.seatsBooked(this.key(d));
  }

  status(r: DutyRecord) {
    return r.out ? 'Done' : r.in ? 'On duty' : 'Absent';
  }

  async recordTime(id: string, kind: 'in' | 'out', photo: string): Promise<boolean> {
    return this.store.recordAttendance(id, kind, photo);
  }

  /** Monday-first grid; nulls are leading blanks */
  monthCells(year: number, month: number): (Cell | null)[] {
    const first = new Date(year, month, 1);
    const days = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const cells: (Cell | null)[] = Array((first.getDay() + 6) % 7).fill(null);
    for (let day = 1; day <= days; day++) {
      const date = new Date(year, month, day);
      const dow = date.getDay();
      cells.push({
        day,
        date,
        off: dow === 0 || dow === 6,
        past: date < today,
        booked: this.bookedOn(date),
      });
    }
    return cells;
  }

  async reserve(date: Date, name = '', section = ''): Promise<boolean> {
    return this.store.reservePublic(date, name, section);
  }
}

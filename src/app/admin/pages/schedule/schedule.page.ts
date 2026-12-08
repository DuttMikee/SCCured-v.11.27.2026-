import { Component, OnInit, effect } from '@angular/core';
import {
  LibraryDataService,
  SEATS_PER_SLOT,
  SLOT_LABEL,
  Student,
  fromKey,
  toKey,
} from '../../services/library-data.service';

interface DayCell {
  date: Date;
  key: string;
  day: number;
  off: boolean;
  past: boolean;
  booked: number;
}

@Component({
  selector: 'app-schedule',
  templateUrl: './schedule.page.html',
  styleUrls: ['./schedule.page.scss'],
  standalone: false,
})
export class SchedulePage implements OnInit {
  readonly seats = SEATS_PER_SLOT;
  readonly slot = SLOT_LABEL;
  readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  month!: Date; // first day of the visible month
  selectedKey = '';
  blanks: number[] = [];
  cells: DayCell[] = [];
  pickedStudentId: string | null = null;
  isAdding = false;

  constructor(public data: LibraryDataService) {
    effect(() => {
      this.data.revision();
      if (this.month) {
        this.build();
      }
    });
  }

  ngOnInit() {
    let start = this.data.today();
    // if today is Sunday (closed), start on the next open duty day
    while (this.data.isClosedDay(start)) {
      start = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    }
    this.selectedKey = toKey(start);
    this.month = new Date(start.getFullYear(), start.getMonth(), 1);
    this.build();
  }

  ionViewWillEnter() {
    if (this.month) this.build();
  }

  // ----- calendar -----
  build() {
    const y = this.month.getFullYear();
    const m = this.month.getMonth();
    const firstWeekday = (new Date(y, m, 1).getDay() + 6) % 7; // Monday-first
    const count = new Date(y, m + 1, 0).getDate();

    this.blanks = Array.from({ length: firstWeekday }, (_, i) => i);
    this.cells = Array.from({ length: count }, (_, i) => {
      const date = new Date(y, m, i + 1);
      const key = toKey(date);
      return {
        date,
        key,
        day: i + 1,
        off: this.data.isClosedDay(date),
        past: this.data.isPast(date),
        booked: this.data.seatsBooked(key),
      };
    });
  }

  changeMonth(delta: number) {
    this.month = new Date(this.month.getFullYear(), this.month.getMonth() + delta, 1);
    this.build();
  }

  select(c: DayCell) {
    if (c.off || c.past) return;
    this.selectedKey = c.key;
    if (this.pickedStudentId !== null && this.data.isBooked(c.key, this.pickedStudentId)) {
      this.pickedStudentId = null;
    }
  }

  // ----- selected day panel -----
  get selectedDate(): Date {
    return fromKey(this.selectedKey);
  }

  get booked() {
    return this.data.dutiesOn(this.selectedKey);
  }

  get bookedCount(): number {
    return this.booked.length;
  }

  get free(): number {
    return this.seats - this.bookedCount;
  }

  private availableCache?: { key: string; students: Student[]; list: Student[] };

  /** Students not yet booked on the selected day (cached until the day or data changes). */
  get available(): Student[] {
    const key = this.selectedKey + '|' + this.data.revision();
    const c = this.availableCache;
    if (c && c.key === key && c.students === this.data.students) return c.list;
    const list = this.data.students.filter((s) => !this.data.isBooked(this.selectedKey, s.id));
    this.availableCache = { key, students: this.data.students, list };
    return list;
  }

  async addStudent() {
    if (this.isAdding || this.pickedStudentId == null) return;
    this.isAdding = true;
    try {
      if (await this.data.addBooking(this.selectedKey, this.pickedStudentId)) {
        this.pickedStudentId = null;
        this.build();
      }
    } finally {
      this.isAdding = false;
    }
  }

  async removeBooking(dutyId: string) {
    await this.data.removeBooking(dutyId);
    this.build();
  }

  trackByStudent(_: number, s: { id: string }) {
    return s.id;
  }

  initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
  }

  trackByKey(_: number, c: DayCell) {
    return c.key;
  }
}
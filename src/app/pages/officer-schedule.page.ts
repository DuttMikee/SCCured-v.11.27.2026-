import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Student } from '../admin/services/library-data.service';
import { DataService } from '../data.service';

@Component({
  selector: 'app-officer-schedule',
  standalone: false,
  styles: [`
    .date-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .date-input { width: 200px; }
    .spacer { flex: 1; }
    .add-box { display: flex; flex-direction: column; gap: 10px; }
    .add-box .field-label { margin: 0; }
  `],
  template: `
  <app-header title="Duty schedule"></app-header>
  <ion-content>
    <div class="page-wrap">
      <section class="page">
        <a class="back-link" routerLink="/officer/dashboard"><ion-icon name="arrow-back"></ion-icon>Dashboard</a>
        <div class="page-head">
          <div class="head-text">
            <p class="eyebrow">Officer in Charge</p>
            <h1 class="page-title">Duty schedule</h1>
            <p class="page-sub">Review daily reservations and assign students to open duty slots (Mon–Sat).</p>
          </div>
        </div>

        <app-officer-duty-alert [showScheduleLink]="false"></app-officer-duty-alert>

        <div class="split">
          <div class="card">
            <div class="date-bar">
              <button type="button" class="icon-btn" aria-label="Previous day" (click)="shiftDay(-1)"><ion-icon name="chevron-back"></ion-icon></button>
              <div class="form-group date-input">
                <label for="schedule-date" class="sr-only">Duty date</label>
                <input id="schedule-date" class="field" type="date" [(ngModel)]="date" (ngModelChange)="onDateChange()" />
              </div>
              <button type="button" class="icon-btn" aria-label="Next day" (click)="shiftDay(1)"><ion-icon name="chevron-forward"></ion-icon></button>
              <ion-button fill="clear" size="small" (click)="setDate(ds.key(today))">Today</ion-button>
              <ion-button fill="clear" size="small" (click)="setDate(ds.key(tomorrow))">Tomorrow</ion-button>
              <span class="spacer"></span>
              @if (isSundaySelected) {
                <span class="chip gray">Sunday · Closed</span>
              } @else {
                <span class="chip" [class.danger]="booked === 0 || booked >= ds.seats" [class.warn]="booked > 0 && booked < ds.seats">
                  {{ booked }} / {{ ds.seats }} seats booked
                </span>
              }
            </div>
            <p class="muted">{{ date ? (date | date:'EEEE, d MMMM y') : 'Choose a date' }} · {{ ds.slotLabel }}</p>

            <div class="table-scroll">
              <table class="duty-table">
                <thead>
                  <tr><th>Student</th><th>Section</th><th>Status</th><th aria-label="Actions"></th></tr>
                </thead>
                <tbody>
                  @for (r of records; track r.id) {
                    <tr>
                      <td>
                        <div class="person">
                          <span class="avatar" aria-hidden="true">{{ ds.initials(r.name) }}</span>
                          <b>{{ r.name }}</b>
                        </div>
                      </td>
                      <td>{{ r.section }}</td>
                      <td><span class="chip" [class.ok]="!!r.out" [class.gray]="!r.in"><span class="dot"></span>{{ ds.status(r) }}</span></td>
                      <td>
                        @if (!r.in) {
                          <button type="button" class="icon-btn danger"
                                  [attr.aria-label]="'Remove ' + r.name + ' from this day'"
                                  title="Remove booking"
                                  (click)="removeBooking(r.id)">
                            <ion-icon name="close"></ion-icon>
                          </button>
                        }
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="4">
                      <div class="empty-state">
                        <ion-icon name="calendar-clear-outline"></ion-icon>
                        <strong>No reservations for this date</strong>
                        <span>Use the panel to assign students or arrows to check other days.</span>
                      </div>
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>

          <aside class="card sticky">
            <div class="card-head">
              <div>
                <span class="eyebrow">Assign student</span>
                <h2>Add to duty</h2>
                <p class="muted">{{ date ? (date | date:'EEE, d MMM y') : 'Choose a date' }}</p>
              </div>
              <span class="chip" [class.danger]="free === 0" [class.ok]="free > 0 && !isSundaySelected && !isPastSelected">
                {{ isSundaySelected ? 'Closed' : isPastSelected ? 'Past' : free === 0 ? 'Full' : free + ' open' }}
              </span>
            </div>

            <div class="add-box">
              <label class="field-label" for="oic-add-student">Student</label>
              <app-student-search
                inputId="oic-add-student"
                ariaLabel="Search for a student to add"
                placeholder="Search by name or section"
                [disabledPlaceholder]="disabledReason"
                [students]="available"
                [disabled]="!canAdd"
                [(value)]="pickedStudentId"
              ></app-student-search>

              @if (feedback()) {
                <div class="alert" [class.error]="feedbackError()" [class.success]="!feedbackError()" role="status">
                  <ion-icon [name]="feedbackError() ? 'alert-circle-outline' : 'checkmark-circle-outline'"></ion-icon>
                  <div>{{ feedback() }}</div>
                </div>
              }

              <ion-button expand="block" [disabled]="isAdding() || !canAdd || pickedStudentId === null" (click)="addStudent()">
                <ion-icon slot="start" name="add"></ion-icon>
                {{ isAdding() ? 'Adding…' : 'Add to ' + (date | date: 'd MMM') }}
              </ion-button>
            </div>
          </aside>
        </div>
      </section>
      <app-footer></app-footer>
    </div>
  </ion-content>`,
})
export class OfficerSchedulePage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  ds = inject(DataService);
  date = this.ds.key(new Date());
  pickedStudentId: string | null = null;
  isAdding = signal(false);
  feedback = signal('');
  feedbackError = signal(false);

  private availableCache?: { key: string; students: Student[]; list: Student[] };

  ngOnInit() {
    this.route.queryParamMap.subscribe((params) => {
      const requested = params.get('date');
      if (requested && /^\d{4}-\d{2}-\d{2}$/.test(requested)) {
        this.setDate(requested);
      }
    });
  }

  get today() {
    return new Date();
  }
  get tomorrow() {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return t;
  }
  get selectedDateObj() {
    return this.date ? new Date(this.date + 'T00:00:00') : null;
  }
  get isSundaySelected() {
    const d = this.selectedDateObj;
    return !!d && d.getDay() === 0;
  }
  get isPastSelected() {
    const d = this.selectedDateObj;
    return !!d && this.ds.store.isPast(d);
  }
  get free() {
    return Math.max(0, this.ds.seats - this.booked);
  }
  get canAdd() {
    return !!this.date && !this.isSundaySelected && !this.isPastSelected && this.free > 0;
  }
  get disabledReason() {
    if (this.isSundaySelected) return 'Library closed on Sundays';
    if (this.isPastSelected) return 'Past dates cannot be booked';
    if (this.free === 0) return 'This day is full';
    return 'Select an open date';
  }
  get available(): Student[] {
    const key = this.date + '|' + this.ds.store.revision();
    const c = this.availableCache;
    if (c && c.key === key && c.students === this.ds.store.students) return c.list;
    const list = this.ds.store.students.filter((s) => !this.ds.store.isBooked(this.date, s.id));
    this.availableCache = { key, students: this.ds.store.students, list };
    return list;
  }
  onDateChange() {
    this.feedback.set('');
    if (this.pickedStudentId && this.ds.store.isBooked(this.date, this.pickedStudentId)) {
      this.pickedStudentId = null;
    }
  }
  setDate(dateKey: string) {
    this.date = dateKey;
    this.onDateChange();
  }
  shiftDay(n: number) {
    const base = this.date ? new Date(this.date + 'T00:00:00') : new Date();
    base.setDate(base.getDate() + n);
    this.setDate(this.ds.key(base));
  }
  get records() {
    return this.ds.records().filter((r) => r.date === this.date);
  }
  get booked() {
    return this.date ? this.ds.bookedOn(new Date(this.date + 'T00:00:00')) : 0;
  }

  async addStudent() {
    if (this.isAdding() || !this.canAdd || this.pickedStudentId == null) return;
    this.isAdding.set(true);
    this.feedback.set('');
    this.feedbackError.set(false);
    try {
      const ok = await this.ds.store.addBooking(this.date, this.pickedStudentId);
      if (ok) {
        this.pickedStudentId = null;
        this.feedback.set('Student added to the duty schedule.');
      } else {
        this.feedbackError.set(true);
        this.feedback.set('Could not add student. Check date rules or seat capacity.');
      }
    } finally {
      this.isAdding.set(false);
    }
  }

  async removeBooking(dutyId: string) {
    this.feedback.set('');
    this.feedbackError.set(false);
    const ok = await this.ds.store.removeBooking(dutyId);
    if (!ok) {
      this.feedbackError.set(true);
      this.feedback.set('Could not remove reservation.');
    }
  }
}

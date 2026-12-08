import { Component, inject } from '@angular/core';
import { DataService } from '../data.service';

@Component({
  selector: 'app-officer-schedule',
  standalone: false,
  styles: [`
    .date-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .date-input { width: 200px; }
    .spacer { flex: 1; }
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
            <p class="page-sub">See who is booked for any duty date.</p>
          </div>
        </div>

        <div class="card">
          <div class="date-bar">
            <button type="button" class="icon-btn" aria-label="Previous day" (click)="shiftDay(-1)"><ion-icon name="chevron-back"></ion-icon></button>
            <div class="form-group date-input">
              <label for="schedule-date" class="sr-only">Duty date</label>
              <input id="schedule-date" class="field" type="date" [(ngModel)]="date" />
            </div>
            <button type="button" class="icon-btn" aria-label="Next day" (click)="shiftDay(1)"><ion-icon name="chevron-forward"></ion-icon></button>
            <ion-button fill="clear" size="small" (click)="date = ds.key(today)">Today</ion-button>
            <span class="spacer"></span>
            <span class="chip" [class.danger]="booked >= ds.seats">{{ booked }} / {{ ds.seats }} seats booked</span>
          </div>
          <p class="muted">{{ date ? (date | date:'EEEE, d MMMM y') : 'Choose a date' }} · {{ ds.slotLabel }}</p>

          <div class="table-scroll">
            <table class="duty-table">
              <thead>
                <tr><th>Student</th><th>Section</th><th>Status</th></tr>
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
                  </tr>
                } @empty {
                  <tr><td colspan="3">
                    <div class="empty-state">
                      <ion-icon name="calendar-clear-outline"></ion-icon>
                      <strong>No reservations for this date</strong>
                      <span>Use the arrows to check other days.</span>
                    </div>
                  </td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <app-footer></app-footer>
    </div>
  </ion-content>`,
})
export class OfficerSchedulePage {
  ds = inject(DataService);
  date = this.ds.key(new Date());
  get today() {
    return new Date();
  }
  shiftDay(n: number) {
    const base = this.date ? new Date(this.date + 'T00:00:00') : new Date();
    base.setDate(base.getDate() + n);
    this.date = this.ds.key(base);
  }
  get records() {
    return this.ds.records().filter((r) => r.date === this.date);
  }
  get booked() {
    return this.date ? this.ds.bookedOn(new Date(this.date + 'T00:00:00')) : 0;
  }
}

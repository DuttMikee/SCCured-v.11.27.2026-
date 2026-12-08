import { Component, inject } from '@angular/core';
import { DataService } from '../data.service';

@Component({
  selector: 'app-officer-dashboard',
  standalone: false,
  styles: [`
    .next { display: flex; align-items: center; gap: 14px; }
    .next b { color: var(--plv-navy-text); }
    .date-badge { width: 56px; flex: none; border-radius: 12px; overflow: hidden; text-align: center; border: 1px solid var(--plv-border); }
    .date-badge span { display: block; background: var(--plv-blue); color: #fff; font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 3px 0; }
    .date-badge b { display: block; font-size: 22px; padding: 4px 0; }
  `],
  template: `
  <app-header title="Officer dashboard"></app-header>
  <ion-content>
    <div class="page-wrap">
      <section class="page">
        <div class="page-head">
          <div class="head-text">
            <p class="eyebrow">Officer in Charge · {{ today | date: 'EEEE, d MMMM y' }}</p>
            <h1 class="page-title">Today's library duty</h1>
            <p class="demo-label"><ion-icon name="sync-outline"></ion-icon>Live from the library database · updates every 30 seconds.</p>
          </div>
          <div class="head-actions">
            <ion-button routerLink="/officer/attendance"><ion-icon slot="start" name="camera-outline"></ion-icon>Record attendance</ion-button>
          </div>
        </div>

        <app-officer-duty-alert></app-officer-duty-alert>

        <div class="officer-stats">
          <div class="card stat">
            <span class="stat-icon"><ion-icon name="people-outline"></ion-icon></span>
            <div class="stat-body">
              <span class="stat-label">Scheduled today</span>
              <strong class="stat-value">{{ scheduled }}</strong>
              <span class="stat-hint">of {{ ds.seats }} seats booked</span>
            </div>
          </div>
          <div class="card stat">
            <span class="stat-icon green"><ion-icon name="log-in-outline"></ion-icon></span>
            <div class="stat-body">
              <span class="stat-label">Checked in</span>
              <strong class="stat-value">{{ checkedIn }}</strong>
              <span class="stat-hint">{{ onDuty }} on duty now · {{ checkedIn - onDuty }} completed</span>
            </div>
          </div>
          <div class="card stat">
            <span class="stat-icon amber"><ion-icon name="time-outline"></ion-icon></span>
            <div class="stat-body">
              <span class="stat-label">Not yet checked in</span>
              <strong class="stat-value">{{ scheduled - checkedIn }}</strong>
              <span class="stat-hint">{{ available }} seat{{ available === 1 ? '' : 's' }} still open</span>
            </div>
          </div>
        </div>

        <div class="officer-grid">
          <div class="card">
            <div class="card-head">
              <div>
                <h2>Today's attendance</h2>
                <p class="muted">{{ ds.slotLabel }}</p>
              </div>
              <a class="back-link" routerLink="/officer/attendance">Manage <ion-icon name="arrow-forward"></ion-icon></a>
            </div>
            <div class="table-scroll">
              <table class="duty-table">
                <thead>
                  <tr><th>Student</th><th>Time in</th><th>Time out</th><th>Status</th></tr>
                </thead>
                <tbody>
                  @for (r of ds.recordsOn(today); track r.id) {
                    <tr>
                      <td>
                        <div class="person">
                          <span class="avatar" aria-hidden="true">{{ ds.initials(r.name) }}</span>
                          <div><b>{{ r.name }}</b><small>{{ r.section }}</small></div>
                        </div>
                      </td>
                      <td>{{ r.in ?? '—' }}</td>
                      <td>{{ r.out ?? '—' }}</td>
                      <td>
                        <span class="chip" [class.ok]="!!r.out" [class.gray]="!r.in"><span class="dot"></span>{{ ds.status(r) }}</span>
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="4">
                      <div class="empty-state">
                        <ion-icon name="calendar-clear-outline"></ion-icon>
                        <strong>No students scheduled today</strong>
                        <span>Reservations made on the student site will appear here.</span>
                      </div>
                    </td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>

          <div class="stack">
            <div class="card">
              <div class="card-head">
                <h2>Slot capacity</h2>
                <span class="chip" [class.danger]="available === 0" [class.ok]="available > 0">{{ available === 0 ? 'Full' : available + ' open' }}</span>
              </div>
              <div class="meta-row"><span>{{ ds.slotLabel }}</span><b>{{ scheduled }} / {{ ds.seats }}</b></div>
              <div class="progress" [class.full]="available === 0" role="progressbar"
                   [attr.aria-valuenow]="scheduled" aria-valuemin="0" [attr.aria-valuemax]="ds.seats" aria-label="Booked seats">
                <span [style.width.%]="(scheduled / ds.seats) * 100"></span>
              </div>
            </div>

            <div class="card">
              <h2>Next on the schedule</h2>
              @if (next; as duty) {
                <div class="next">
                  <div class="date-badge">
                    <span>{{ duty.date | date: 'MMM' }}</span>
                    <b>{{ duty.date | date: 'd' }}</b>
                  </div>
                  <div>
                    <b>{{ duty.date | date: 'EEEE' }}</b>
                    <p class="muted">{{ countOn(duty.date) }} reservation{{ countOn(duty.date) === 1 ? '' : 's' }} · {{ ds.slotLabel }}</p>
                  </div>
                </div>
              } @else {
                <p class="muted">No upcoming reservations.</p>
              }
              <ion-button fill="outline" expand="block" routerLink="/officer/schedule">View duty schedule</ion-button>
            </div>
          </div>
        </div>
      </section>
      <app-footer></app-footer>
    </div>
  </ion-content>`,
})
export class OfficerDashboardPage {
  ds = inject(DataService);
  get today() {
    return new Date();
  }
  get scheduled() {
    return this.ds.bookedOn(this.today);
  }
  get checkedIn() {
    return this.ds.recordsOn(this.today).filter((r) => r.in).length;
  }
  get onDuty() {
    return this.ds.recordsOn(this.today).filter((r) => r.in && !r.out).length;
  }
  get available() {
    return Math.max(0, this.ds.seats - this.scheduled);
  }
  get next() {
    return this.ds
      .records()
      .filter((r) => r.date > this.ds.key(this.today))
      .sort((a, b) => a.date.localeCompare(b.date))[0];
  }
  countOn(date: string) {
    return this.ds.records().filter((r) => r.date === date).length;
  }
}

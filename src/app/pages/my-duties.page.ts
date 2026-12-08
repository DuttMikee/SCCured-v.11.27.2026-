import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../auth.service';
import { DataService } from '../data.service';
import { GOAL_HOURS } from '../admin/services/library-data.service';

/** A signed-in student's own duty bookings and recorded hours. */
@Component({
  selector: 'app-my-duties',
  standalone: false,
  styles: [`
    .me-head { display: flex; align-items: center; gap: 16px; }
    .me-head .avatar { width: 56px; height: 56px; font-size: 19px; }
    .big-hours { font-size: 44px; font-weight: 800; line-height: 1.1; color: var(--plv-navy-text); }
    .big-hours span { font-size: 16px; font-weight: 600; color: var(--plv-muted); }
    .duty-list { list-style: none; margin: 0; padding: 0; }
    .duty-list li { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--plv-border); }
    .duty-list li:last-child { border-bottom: 0; }
    .date-badge { width: 52px; flex: none; border-radius: 12px; overflow: hidden; text-align: center; border: 1px solid var(--plv-border); }
    .date-badge span { display: block; background: var(--plv-blue); color: #fff; font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 2px 0; }
    .date-badge b { display: block; font-size: 19px; padding: 3px 0; color: var(--plv-navy-text); }
    .what { flex: 1; min-width: 0; }
    .what b { display: block; color: var(--plv-navy-text); }
    .what small { color: var(--plv-muted); }
  `],
  template: `
  <app-header title="My duties"></app-header>
  <ion-content>
    <div class="page-wrap">
      <section class="page">
        @if (auth.profile(); as me) {
          <div class="page-head">
            <div class="me-head">
              <span class="avatar" aria-hidden="true">{{ ds.initials(me.name) }}</span>
              <div class="head-text">
                <p class="eyebrow">{{ me.studentNumber }} · {{ me.section }}</p>
                <h1 class="page-title">Hi, {{ firstName() }}</h1>
              </div>
            </div>
            <div class="head-actions">
              <ion-button routerLink="/reserve"><ion-icon slot="start" name="calendar-outline"></ion-icon>Reserve a duty</ion-button>
            </div>
          </div>

          <div class="split">
            <div class="stack">
              <div class="card">
                <div class="card-head">
                  <h2>Upcoming duties</h2>
                  <span class="chip">{{ upcoming().length }}</span>
                </div>
                @if (upcoming().length) {
                  <ul class="duty-list">
                    @for (d of upcoming(); track d.id) {
                      <li>
                        <div class="date-badge"><span>{{ d.date | date: 'MMM' }}</span><b>{{ d.date | date: 'd' }}</b></div>
                        <div class="what">
                          <b>{{ d.date | date: 'EEEE, d MMMM y' }}</b>
                          <small>{{ ds.slotLabel }} · Library duty</small>
                        </div>
                        @if (d.date === todayKey) {
                          <span class="chip" [class.ok]="!!d.in">{{ d.in ? 'Checked in ' + d.in : 'Today' }}</span>
                        } @else {
                          <span class="chip gray">Booked</span>
                        }
                      </li>
                    }
                  </ul>
                } @else {
                  <div class="empty-state">
                    <ion-icon name="calendar-clear-outline"></ion-icon>
                    <strong>No upcoming duties</strong>
                    <span>Reserve a duty slot (Mon–Sat) to continue your hours.</span>
                  </div>
                }
              </div>

              <div class="card">
                <div class="card-head">
                  <div>
                    <h2>Completed duties</h2>
                    <p class="muted">Counted after the Officer in Charge records your time out.</p>
                  </div>
                </div>
                @if (completed().length) {
                  <ul class="duty-list">
                    @for (d of completed(); track d.id) {
                      <li>
                        <div class="date-badge"><span>{{ d.date | date: 'MMM' }}</span><b>{{ d.date | date: 'd' }}</b></div>
                        <div class="what">
                          <b>{{ d.date | date: 'EEEE, d MMMM y' }}</b>
                          <small>{{ d.in }} – {{ d.out }}</small>
                        </div>
                        <span class="chip ok">{{ d.hours }} h</span>
                      </li>
                    }
                  </ul>
                } @else {
                  <div class="empty-state">
                    <ion-icon name="time-outline"></ion-icon>
                    <span>No completed duties yet.</span>
                  </div>
                }
              </div>
            </div>

            <aside class="card sticky">
              <h2>Your hours</h2>
              <div class="big-hours">{{ hours() }}<span> / {{ goal }} hours</span></div>
              <div class="progress" [class.done]="percent() >= 100" role="progressbar"
                   [attr.aria-valuenow]="percent()" aria-valuemin="0" aria-valuemax="100" aria-label="Hours goal progress">
                <span [style.width.%]="percent()"></span>
              </div>
              <div class="meta-row">
                <span class="chip" [class.ok]="percent() >= 100">{{ percent() }}% complete</span>
                <span>{{ remaining() }} h to go</span>
              </div>
              <ul class="summary">
                <li><span>Completed sessions</span><b>{{ completed().length }}</b></li>
                <li><span>Upcoming</span><b>{{ upcoming().length }}</b></li>
                @if (missed().length) { <li><span>Missed (no check-in)</span><b>{{ missed().length }}</b></li> }
              </ul>
              <p class="hint">The {{ goal }}-hour goal is sample content, not an official PLV requirement.</p>
            </aside>
          </div>
        } @else {
          <div class="card empty-state">
            <ion-icon name="person-circle-outline"></ion-icon>
            <strong>We couldn't find your student record</strong>
            <span>Your student number isn't in the library records yet. You can still reserve with your name and section.</span>
            <ion-button routerLink="/reserve">Reserve a duty</ion-button>
          </div>
        }
      </section>
      <app-footer></app-footer>
    </div>
  </ion-content>`,
})
export class MyDutiesPage {
  auth = inject(AuthService);
  ds = inject(DataService);
  readonly goal = GOAL_HOURS;
  readonly todayKey = this.ds.key(new Date());

  readonly firstName = computed(() => this.auth.profile()?.name.split(/\s+/)[0] ?? '');
  readonly upcoming = computed(() =>
    this.auth.myDuties().filter((d) => d.date >= this.todayKey && !d.out).sort((a, b) => a.date.localeCompare(b.date))
  );
  readonly completed = computed(() => this.auth.myDuties().filter((d) => !!d.out));
  readonly missed = computed(() => this.auth.myDuties().filter((d) => d.date < this.todayKey && !d.out));
  readonly hours = computed(() => Math.round(this.completed().reduce((s, d) => s + d.hours, 0) * 100) / 100);
  readonly percent = computed(() => Math.min(100, Math.round((this.hours() / this.goal) * 100)));
  readonly remaining = computed(() => Math.max(0, Math.round((this.goal - this.hours()) * 100) / 100));

  ionViewWillEnter() {
    void this.auth.loadMyRecords();
  }
}

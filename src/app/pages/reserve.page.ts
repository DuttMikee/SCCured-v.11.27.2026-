import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DataService, Cell } from '../data.service';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-reserve',
  standalone: false,
  styles: [`
    .me-box { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 14px; border-radius: 12px; background: var(--plv-surface-2); border: 1px solid var(--plv-border); }
    .me-box > div { flex: 1; min-width: 160px; }
    .me-box b { display: block; color: var(--plv-navy-text); }
    .me-box small { color: var(--plv-muted); }
  `],
  template: `
  <app-header title="Reserve duty"></app-header>
  <ion-content>
    <div class="page-wrap">
      <section class="page">
        @if (done()) {
          <div class="card success-panel" role="status" aria-live="polite">
            <ion-icon name="checkmark-circle" class="ok" aria-hidden="true"></ion-icon>
            <h1>Your duty slot is reserved</h1>
            <p class="muted">Keep these details for your scheduled library duty.</p>
            <ul class="summary">
              <li><span>Name</span><b>{{ name }}</b></li>
              <li><span>Section</span><b>{{ section }}</b></li>
              <li><span>Date</span><b>{{ selected | date:'EEEE, d MMMM y' }}</b></li>
              <li><span>Time</span><b>{{ ds.slotLabel }}</b></li>
              <li><span>Seats booked</span><b>{{ ds.bookedOn(selected!) }} / {{ ds.seats }}</b></li>
            </ul>
            <div class="btn-row">
              <ion-button (click)="router.navigateByUrl('/home')">Back to home</ion-button>
              <ion-button fill="outline" (click)="startOver()">Make another reservation</ion-button>
            </div>
          </div>
        } @else {
          <div class="page-head">
            <div class="head-text">
              <p class="eyebrow">Student Library Duty Social Contract</p>
              <h1 class="page-title">Reserve a duty slot</h1>
              <p class="page-sub">Pick an open day (Mon–Sat). The booking is saved to your student record.</p>
            </div>
          </div>

          <div class="split">
            <div class="stack">
              <div class="card">
                <div class="step-title" [class.done]="detailsDone"><span class="num">@if (detailsDone) { <ion-icon name="checkmark"></ion-icon> } @else { 1 }</span><h2>Your student record</h2></div>
                @if (auth.profile(); as me) {
                  <div class="me-box">
                    <span class="avatar" aria-hidden="true">{{ ds.initials(me.name) }}</span>
                    <div>
                      <b>{{ me.name }}</b>
                      <small>{{ me.section }} · {{ me.studentNumber }}</small>
                    </div>
                    <span class="chip ok"><ion-icon name="lock-closed-outline"></ion-icon>Signed in</span>
                  </div>
                } @else {
                  <div class="alert warn" role="alert">
                    <ion-icon name="alert-circle-outline"></ion-icon>
                    <div><strong>Your student number isn't in the library records.</strong>Ask the library to add you, then sign in again to reserve.</div>
                  </div>
                }
              </div>

              <div class="card">
                <div class="step-title" [class.done]="!!selected"><span class="num">@if (selected) { <ion-icon name="checkmark"></ion-icon> } @else { 2 }</span><h2>Choose a date</h2></div>
                <div class="monthbar">
                  <h3>{{ monthDate | date:'MMMM y' }}</h3>
                  <div class="nav">
                    <button type="button" class="icon-btn" aria-label="Previous month" (click)="shift(-1)"><ion-icon name="chevron-back"></ion-icon></button>
                    <button type="button" class="icon-btn" aria-label="Next month" (click)="shift(1)"><ion-icon name="chevron-forward"></ion-icon></button>
                  </div>
                </div>
                <div class="cal" role="grid" aria-label="Duty calendar">
                  @for (h of weekdays; track h) { <div class="dow" aria-hidden="true">{{ h }}</div> }
                  @for (c of cells; track $index) {
                    @if (c) {
                      <button type="button" class="day"
                              [class.off]="c.off" [class.sel]="isSel(c)" [class.today]="isToday(c)"
                              [class.few]="!c.off && !c.past && ds.seats - c.booked === 1"
                              [class.full]="!c.off && !c.past && c.booked >= ds.seats"
                              [disabled]="c.off || c.past"
                              [attr.aria-label]="(c.date | date:'EEEE d MMMM') + ', ' + dayStatus(c)"
                              [attr.aria-pressed]="isSel(c)"
                              (click)="pick(c)">
                        {{ c.day }}<small>{{ c.off ? 'Off' : c.past ? '—' : c.booked >= ds.seats ? 'Full' : (ds.seats - c.booked) + ' left' }}</small>
                      </button>
                    } @else { <div></div> }
                  }
                </div>
                <div class="legend">
                  <span><i></i>Open</span>
                  <span><i class="few"></i>1 seat left</span>
                  <span><i class="full"></i>Full</span>
                  <span><i class="off"></i>Sunday / past</span>
                  <span><i class="sel"></i>Selected</span>
                </div>
              </div>
            </div>

            <aside class="card sticky">
              <div class="step-title"><span class="num">3</span><h2>Review &amp; confirm</h2></div>
              @if (selected) {
                <ul class="summary">
                  <li><span>Name</span><b>{{ name.trim() || '—' }}</b></li>
                  <li><span>Section</span><b>{{ section.trim() || '—' }}</b></li>
                  <li><span>Date</span><b>{{ selected | date:'EEE, d MMM y' }}</b></li>
                  <li><span>Time</span><b>{{ ds.slotLabel }}</b></li>
                  <li><span>Availability</span>
                    <b><span class="chip" [class.ok]="!full" [class.danger]="full">{{ full ? 'Full' : (ds.seats - ds.bookedOn(selected)) + ' of ' + ds.seats + ' open' }}</span></b>
                  </li>
                </ul>
              } @else {
                <div class="empty-state">
                  <ion-icon name="calendar-outline"></ion-icon>
                  <strong>No date selected</strong>
                  <span>Pick an open day (Mon–Sat) on the calendar.</span>
                </div>
              }

              @if (error) {
                <div class="alert error" role="alert"><ion-icon name="alert-circle-outline"></ion-icon><div>{{ error }}</div></div>
              }


              <ion-button expand="block" [disabled]="isSubmitting || done() || !canConfirm" (click)="confirm()">
                {{ isSubmitting ? 'Reserving…' : 'Confirm reservation' }}
              </ion-button>
              <div class="info-box">
                <ion-icon name="information-circle-outline"></ion-icon>
                <div><strong>Schedule rules</strong>Monday–Saturday · {{ ds.seats }} seats per day · one booking per student per date.</div>
              </div>
            </aside>
          </div>
        }
      </section>
      <app-footer></app-footer>
    </div>
  </ion-content>`,
})
export class ReservePage {
  ds = inject(DataService);
  auth = inject(AuthService);
  router = inject(Router);
  section = '';
  name = '';
  selected: Date | null = null;
  done = signal(false);
  error = '';
  isSubmitting = false;
  monthDate = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  readonly weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  get detailsDone() { return !!this.section.trim() && !!this.name.trim(); }
  isToday(c: Cell) { return this.ds.key(c.date) === this.ds.key(new Date()); }
  dayStatus(c: Cell) {
    if (c.off) return 'Sunday, unavailable';
    if (c.past) return 'past date, unavailable';
    const left = this.ds.seats - c.booked;
    return left <= 0 ? 'full' : left + (left === 1 ? ' seat' : ' seats') + ' available';
  }

  constructor() {
    this.useProfile();
  }

  /** Signed-in students reserve under their own record. */
  private useProfile() {
    const me = this.auth.profile();
    if (me) {
      this.name = me.name;
      this.section = me.section;
    }
  }

  startOver() {
    this.done.set(false);
    this.selected = null;
    this.section = '';
    this.name = '';
    this.error = '';
    this.useProfile();
  }

  get cells() { return this.ds.monthCells(this.monthDate.getFullYear(), this.monthDate.getMonth()); }
  get full() { return !!this.selected && this.ds.bookedOn(this.selected) >= this.ds.seats; }
  get canConfirm() { return !!this.auth.profile() && !!this.selected && !this.full; }
  isSel(c: Cell) { return !!this.selected && this.ds.key(c.date) === this.ds.key(this.selected); }

  onFieldChange() {
    if (this.done()) this.done.set(false);
    this.error = '';
  }

  pick(c: Cell) {
    this.selected = c.date;
    this.done.set(false);
    this.error = '';
  }

  shift(n: number) {
    this.monthDate = new Date(this.monthDate.getFullYear(), this.monthDate.getMonth() + n, 1);
  }

  async confirm() {
    if (this.isSubmitting || this.done() || !this.canConfirm) return;
    this.isSubmitting = true;
    this.error = '';
    try {
      const ok = await this.ds.reserve(this.selected!, this.name, this.section);
      if (ok) {
        this.done.set(true);
        void this.auth.loadMyRecords();
      } else {
        this.error = this.ds.store.reserveError() ?? 'Reservation unavailable. Choose another date.';
      }
    } finally {
      this.isSubmitting = false;
    }
  }
}
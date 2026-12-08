import { Component, inject } from '@angular/core';
import { DataService } from '../data.service';
import { AuthService } from '../auth.service';

@Component({
  selector: 'app-home',
  standalone: false,
  styles: [`
    .hero-grid { display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(280px, 1fr); gap: 20px; }
    .hero h1 { font-size: 34px; max-width: 520px; }
    .hero .lead { font-size: 16px; max-width: 520px; }
    .hero .btn-row { margin-top: 8px; }
    .today-card .stat-value { font-size: 40px; }
    .capstone { text-decoration: none; color: inherit; }
    .capstone h3 { font-size: 17px; }
    .capstone .muted { flex: 1; }
    .read-more { display: inline-flex; align-items: center; gap: 6px; color: var(--plv-blue); font-weight: 600; font-size: 14px; }
    @media (max-width: 960px) { .hero-grid { grid-template-columns: 1fr; } }
    @media (max-width: 640px) { .hero h1 { font-size: 27px; } .card.hero { padding: 24px; } }
  `],
  template: `
  <app-header title="Home"></app-header>
  <ion-content>
    <div class="page-wrap">
      <section class="page">
        <div class="hero-grid">
          <div class="card hero">
            <span class="chip"><ion-icon name="library-outline"></ion-icon>PLV Library · Student services</span>
            <h1>Make time for the library.</h1>
            <p class="muted lead">Sign in with your student number to reserve a Student Library Duty Social Contract slot and track your hours.</p>
            <div class="btn-row">
              <ion-button routerLink="/reserve">
                <ion-icon slot="start" name="calendar-outline"></ion-icon>{{ auth.isStudent() ? 'Reserve duty' : 'Sign in to reserve' }}
              </ion-button>
              <ion-button fill="outline" routerLink="/capstones">Browse capstones</ion-button>
            </div>
          </div>

          <div class="card today-card">
            <div class="card-head">
              <div>
                <p class="eyebrow">Today</p>
                <h2>{{ today | date:'EEEE, d MMMM' }}</h2>
              </div>
              <span class="chip" [class.ok]="left > 1" [class.warn]="left === 1" [class.danger]="left === 0">
                <span class="dot"></span>{{ left === 0 ? 'Full' : 'Open' }}
              </span>
            </div>
            <div>
              <span class="stat-value">{{ left }}</span>
              <span class="muted"> of {{ ds.seats }} seats available</span>
            </div>
            <div class="progress" [class.full]="left === 0" role="progressbar"
                 [attr.aria-valuenow]="booked" aria-valuemin="0" [attr.aria-valuemax]="ds.seats"
                 aria-label="Seats booked today">
              <span [style.width.%]="(booked / ds.seats) * 100"></span>
            </div>
            <div class="meta-row"><span>Duty slot</span><b>{{ ds.slotLabel }}</b></div>
            <ion-button fill="outline" expand="block" routerLink="/reserve">Pick a date</ion-button>
          </div>
        </div>

        <div class="section-title"><h2>Reserve in three simple steps</h2></div>
        <div class="grid-3">
          @for (s of steps; track s.n) {
            <div class="card step">
              <b class="num">{{ s.n }}</b>
              <div><h3>{{ s.t }}</h3><p class="muted">{{ s.d }}</p></div>
            </div>
          }
        </div>

        <div class="section-title">
          <h2>Featured capstones</h2>
          <a class="back-link" routerLink="/capstones">View catalog <ion-icon name="arrow-forward"></ion-icon></a>
        </div>
        <div class="grid-3">
          @for (c of ds.capstones.slice(0, 3); track c.id) {
            <a class="card link-card capstone" routerLink="/capstones">
              <span class="chip">{{ c.program }} · {{ c.year }}</span>
              <h3>{{ c.title }}</h3>
              <p class="muted">{{ c.blurb }}</p>
              <span class="read-more">Read abstract <ion-icon name="arrow-forward"></ion-icon></span>
            </a>
          }
        </div>
      </section>
      <app-footer></app-footer>
    </div>
  </ion-content>`,
})
export class HomePage {
  ds = inject(DataService);
  auth = inject(AuthService);
  today = new Date();
  get booked() { return this.ds.bookedOn(this.today); }
  get left() { return Math.max(0, this.ds.seats - this.booked); }
  steps = [
    { n: 1, t: 'Sign in', d: 'Use your student number. Your name and section come from your record.' },
    { n: 2, t: 'Choose a duty day', d: 'See open seats on the calendar (Mon–Sat) and pick a date that works for you.' },
    { n: 3, t: 'Confirm your reservation', d: 'Review your details and keep your confirmation for duty day.' },
  ];
}

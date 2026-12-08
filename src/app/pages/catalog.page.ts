import { Component, HostListener, inject, signal } from '@angular/core';
import { Capstone, DataService } from '../data.service';

@Component({
  selector: 'app-catalog',
  standalone: false,
  styles: [`
    .filters { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 12px; padding: 16px; }
    .filters ion-select.field { width: 180px; flex: none; }
    .result-count { color: var(--plv-muted); font-size: 14px; }
    .result-count b { color: var(--plv-navy-text); }
    .capstone h3 { font-size: 18px; }
    .capstone .muted { flex: 1; }
    .abstract { padding: 8px 4px; }
    .abstract h2 { font-size: 22px; }
    @media (max-width: 640px) { .filters ion-select.field { width: auto; flex: 1 1 140px; } }
  `],
  template: `
  <app-header title="Capstone catalog"></app-header>
  <ion-content>
    <div class="page-wrap">
      <section class="page">
        <div class="page-head">
          <div class="head-text">
            <p class="eyebrow">Student research</p>
            <h1 class="page-title">Capstone catalog</h1>
            <p class="page-sub">Explore student research. All titles and abstracts shown here are sample content.</p>
          </div>
        </div>

        <div class="card filters">
          <div class="search-field">
            <ion-icon name="search-outline" aria-hidden="true"></ion-icon>
            <ion-input class="field" aria-label="Search research" placeholder="Search by title or keyword"
                       [(ngModel)]="q" [clearInput]="true"></ion-input>
          </div>
          <ion-select class="field" aria-label="Program" [(ngModel)]="program" interface="popover" placeholder="All programs">
            <ion-select-option value="">All programs</ion-select-option>
            <ion-select-option value="BSIT">BSIT</ion-select-option>
          </ion-select>
          <ion-select class="field" aria-label="Year" [(ngModel)]="year" interface="popover" placeholder="All years">
            <ion-select-option value="">All years</ion-select-option>
            <ion-select-option value="2026">2026</ion-select-option>
            <ion-select-option value="2025">2025</ion-select-option>
          </ion-select>
        </div>

        <div class="row between">
          <p class="result-count" aria-live="polite"><b>{{ list.length }}</b> capstone{{ list.length === 1 ? '' : 's' }} · newest first</p>
          @if (q || program || year) {
            <ion-button fill="clear" size="small" (click)="q = ''; program = ''; year = ''">Clear filters</ion-button>
          }
        </div>

        <div class="grid-2">
          @for (c of list; track c.id) {
            <article class="card capstone">
              <span class="chip">{{ c.program }} · {{ c.year }}</span>
              <h3>{{ c.title }}</h3>
              <p class="muted">{{ c.blurb }}</p>
              <ion-button fill="outline" class="fit-button" (click)="activeCapstone.set(c)">
                <ion-icon name="document-text-outline" slot="start"></ion-icon>Read abstract
              </ion-button>
            </article>
          }
        </div>

        @if (list.length === 0) {
          <div class="card empty-state">
            <ion-icon name="search-outline"></ion-icon>
            <strong>No capstones match your search</strong>
            <span>Try a different keyword or clear the filters.</span>
          </div>
        }
      </section>
      <app-footer></app-footer>
    </div>

    <ion-modal [isOpen]="!!activeCapstone()" [backdropDismiss]="true" (didDismiss)="activeCapstone.set(null)">
      <ng-template>
        @if (activeCapstone(); as c) {
          <ion-header class="app-header ion-no-border">
            <ion-toolbar>
              <div class="titles"><span class="t1">{{ c.program }} · {{ c.year }}</span></div>
              <ion-buttons slot="end">
                <ion-button (click)="activeCapstone.set(null)">Close</ion-button>
              </ion-buttons>
            </ion-toolbar>
          </ion-header>
          <ion-content class="ion-padding">
            <div class="stack abstract">
              <p class="eyebrow">Abstract · sample content</p>
              <h2>{{ c.title }}</h2>
              <p>{{ c.blurb }}</p>
            </div>
          </ion-content>
        }
      </ng-template>
    </ion-modal>
  </ion-content>`,
})
export class CatalogPage {
  ds = inject(DataService);
  q = '';
  program = '';
  year = '';
  activeCapstone = signal<Capstone | null>(null);

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.activeCapstone()) {
      this.activeCapstone.set(null);
    }
  }

  get list() {
    const q = (this.q ?? '').toLowerCase();
    return this.ds.capstones
      .filter(c => (!q || (c.title + c.blurb).toLowerCase().includes(q))
        && (!this.program || c.program === this.program)
        && (!this.year || String(c.year) === this.year))
      .sort((a, b) => b.year - a.year);
  }
}
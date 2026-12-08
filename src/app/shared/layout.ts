import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-header',
  standalone: false,
  template: `
  <ion-header class="app-header ion-no-border">
    <ion-toolbar>
      <ion-buttons slot="start">
        <ion-menu-button aria-label="Open menu"></ion-menu-button>
      </ion-buttons>
      <div class="titles">
        <span class="t1">{{ title }}</span>
        <span class="t2">PLV · Student Library Duty Social Contract</span>
      </div>
      <div slot="end" class="logos">
        <img src="assets/icon/sccured-128.png" alt="SCcured logo" />
        <img src="assets/plvlogo-128.png" alt="Pamantasan ng Lungsod ng Valenzuela seal" />
      </div>
    </ion-toolbar>
  </ion-header>`,
})
export class AppHeader { @Input() title = ''; }

@Component({
  selector: 'app-footer',
  standalone: false,
  template: `
  <footer class="plv-footer">
    <div class="brand">
      <img src="assets/plvlogo-128.png" alt="" />
      <div>
        <strong>Pamantasan ng Lungsod ng Valenzuela</strong>
        <span>University Library · Student Library Duty Social Contract</span>
      </div>
    </div>
    <a routerLink="/reserve">Reserve a duty slot</a>
  </footer>`,
})
export class AppFooter {}

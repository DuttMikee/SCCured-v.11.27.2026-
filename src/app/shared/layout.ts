import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-header',
  standalone: false,
  template: `
  <ion-header class="plv-header">
    <ion-toolbar>
      <ion-menu-button slot="start"></ion-menu-button>
      <ion-title>{{ title }}</ion-title>
      <div slot="end" class="logos">
        <img src="assets/logo.png" alt="" onerror="this.style.display='none'" />
        <img src="assets/icon/favicon.png" alt="PLV seal" class="seal" />
      </div>
    </ion-toolbar>
    <div class="sub">PLV • Student Library Duty Social Contract</div>
  </ion-header>`,
})
export class AppHeader { @Input() title = ''; }

@Component({
  selector: 'app-footer',
  standalone: false,
  template: `
  <footer class="plv-footer">
    <div class="row">
      <img src="assets/icon/favicon.png" alt="PLV seal" class="seal" />
      <strong>Pamantasan ng Lungsod ng Valenzuela</strong>
    </div>
    <p>PLV • Student Library Duty Social Contract</p>
    <a routerLink="/login">Student services</a>
  </footer>`,
})
export class AppFooter {}
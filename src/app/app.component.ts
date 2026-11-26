import { Component, HostListener, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonMenu } from '@ionic/angular/lazy';
import { AuthService } from './auth.service';

@Component({
  selector: 'app-root',
  standalone: false,
  template: `
  <ion-app>
    <ion-menu #mainMenu contentId="main">
      <ion-content>
        <ion-list lines="none">
          @if (auth.session(); as session) {
            <ion-item><ion-label>{{ auth.isAdmin() ? 'Admin' : auth.isOfficer() ? 'Officer in Charge' : 'Student' }} · {{ session.id }}</ion-label></ion-item>
          }
          @for (l of links; track l.url) {
            <ion-menu-toggle auto-hide="false">
              <ion-item [routerLink]="l.url" routerDirection="root" detail="false" (click)="closeMenu()">
                <ion-label>{{ l.title }}</ion-label>
              </ion-item>
            </ion-menu-toggle>
          }
          @if (auth.session()) {
            <ion-menu-toggle>
              <ion-item button (click)="signOut()"><ion-label>Sign out</ion-label></ion-item>
            </ion-menu-toggle>
          }
        </ion-list>
      </ion-content>
    </ion-menu>
    <ion-router-outlet id="main"></ion-router-outlet>
  </ion-app>`,
})
export class AppComponent {
  @ViewChild('mainMenu') mainMenu?: IonMenu;
  auth = inject(AuthService);
  router = inject(Router);

  @HostListener('document:keydown.escape')
  async onEscape() {
    if (await this.mainMenu?.isOpen()) {
      await this.mainMenu?.close();
    }
  }

  async closeMenu() {
    await this.mainMenu?.close();
  }

  async signOut() {
    await this.closeMenu();
    this.auth.signOut();
    this.router.navigateByUrl('/login');
  }

  get links() {
    return [
      { title: 'Home', url: '/home' },
      { title: 'Reserve duty', url: '/reserve' },
      { title: 'Capstone catalog', url: '/capstones' },
      ...(this.auth.isAdmin() ? [
        { title: 'Manage students', url: '/admin/students' },
        { title: 'Manage schedule', url: '/admin/schedule' },
        { title: 'Service records', url: '/admin/records' },
        { title: 'Analytics & Google Sheets', url: '/analytics' },
      ] : []),
      ...(this.auth.isOfficer() ? [
        { title: 'Officer dashboard', url: '/officer/dashboard' },
        { title: 'Manage attendance', url: '/attendance' },
        { title: 'Duty schedule', url: '/officer/schedule' },
        { title: 'Analytics & Google Sheets', url: '/analytics' },
      ] : []),
      { title: 'Log-in / Switch role', url: '/login' },
    ];
  }
}
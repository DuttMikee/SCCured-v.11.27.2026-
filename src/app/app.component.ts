import { Component, HostListener, ViewChild, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonMenu, ToastController } from '@ionic/angular/lazy';
import { AuthService } from './auth.service';
import { DataService } from './data.service';

interface NavLink {
  title: string;
  url: string;
  icon: string;
  badge?: string;
  badgeTone?: 'danger' | 'warn';
}

interface NavGroup {
  label: string;
  links: NavLink[];
}

@Component({
  selector: 'app-root',
  standalone: false,
  template: `
  <ion-app>
    <ion-split-pane contentId="main" when="lg">
      <ion-menu #mainMenu contentId="main" class="app-menu" type="overlay">
        <ion-content>
          <nav class="menu-inner" aria-label="Main navigation">
            <div class="menu-brand">
              <img src="assets/icon/sccured-128.png" alt="" />
              <div>
                <strong>SCcured</strong>
                <span>PLV Library Duty</span>
              </div>
            </div>

            @if (auth.session(); as session) {
              <div class="menu-user">
                <span class="avatar" aria-hidden="true">{{ initials(auth.profile()?.name ?? session.id) }}</span>
                <div>
                  <strong>{{ auth.profile()?.name ?? session.id }}</strong>
                  <span>{{ roleLabel }}{{ auth.profile() ? ' · ' + auth.profile()!.studentNumber : '' }}</span>
                </div>
              </div>
            }

            @for (group of groups; track group.label) {
              <div class="menu-section">{{ group.label }}</div>
              @for (l of group.links; track l.url) {
                <a class="menu-link"
                   [routerLink]="l.url"
                   routerLinkActive="active"
                   [routerLinkActiveOptions]="{ exact: true }"
                   ariaCurrentWhenActive="page"
                   routerDirection="root"
                   (click)="closeMenu()">
                  <ion-icon [name]="l.icon" aria-hidden="true"></ion-icon>
                  <span>{{ l.title }}</span>
                  @if (l.badge) {
                    <span class="chip" style="margin-left: auto; padding: 2px 8px; font-size: 11px;"
                          [class.danger]="l.badgeTone === 'danger'" [class.warn]="l.badgeTone === 'warn'">
                      {{ l.badge }}
                    </span>
                  }
                </a>
              }
            }

            <div class="menu-spacer"></div>

            <div class="menu-foot">
              @if (auth.session()) {
                <a class="menu-link" routerLink="/login" routerLinkActive="active" (click)="closeMenu()">
                  <ion-icon name="swap-horizontal-outline" aria-hidden="true"></ion-icon>
                  <span>Switch role</span>
                </a>
                <button type="button" class="menu-link danger" (click)="signOut()">
                  <ion-icon name="log-out-outline" aria-hidden="true"></ion-icon>
                  <span>Sign out</span>
                </button>
              } @else {
                <a class="menu-link" routerLink="/login" routerLinkActive="active" (click)="closeMenu()">
                  <ion-icon name="log-in-outline" aria-hidden="true"></ion-icon>
                  <span>Sign in</span>
                </a>
              }
            </div>
          </nav>
        </ion-content>
      </ion-menu>
      <ion-router-outlet id="main"></ion-router-outlet>
    </ion-split-pane>
  </ion-app>`,
})
export class AppComponent {
  @ViewChild('mainMenu') mainMenu?: IonMenu;
  auth = inject(AuthService);
  router = inject(Router);
  private readonly ds = inject(DataService);
  private readonly toastCtrl = inject(ToastController);
  private lastAlertKey = '';

  constructor() {
    effect(() => {
      if (!this.auth.isOfficer()) {
        this.lastAlertKey = '';
        return;
      }
      const alert = this.ds.tomorrowCoverageAlert();
      if (!alert) {
        this.lastAlertKey = '';
        return;
      }
      const key = `${alert.dateKey}:${alert.booked}`;
      if (key === this.lastAlertKey) return;
      this.lastAlertKey = key;
      void this.notifyOfficerShortage(alert.title, alert.message, alert.dateKey, alert.status === 'none' ? 'danger' : 'warning');
    });
  }

  private async notifyOfficerShortage(
    header: string,
    message: string,
    dateKey: string,
    color: 'danger' | 'warning'
  ) {
    try {
      const toast = await this.toastCtrl.create({
        header,
        message,
        color,
        position: 'top',
        duration: 8000,
        buttons: [
          {
            text: 'Schedule',
            handler: () => {
              void this.router.navigate(['/officer/schedule'], { queryParams: { date: dateKey } });
            },
          },
          { text: 'Dismiss', role: 'cancel' },
        ],
      });
      await toast.present();
    } catch {
      // Ignore in non-browser/test environments without overlay host.
    }
  }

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

  get roleLabel() {
    return this.auth.isAdmin() ? 'Administrator' : this.auth.isOfficer() ? 'Officer in Charge' : 'Student';
  }

  initials(id: string) {
    const parts = id.trim().split(/[\s._@-]+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
  }

  /** Navigation is grouped by role so each user sees their own workspace first. */
  get groups(): NavGroup[] {
    const student: NavGroup = {
      label: this.auth.isAdmin() || this.auth.isOfficer() ? 'Student site' : 'Library duty',
      links: [
        { title: 'Home', url: '/home', icon: 'home-outline' },
        ...(this.auth.isStudent() ? [{ title: 'My duties', url: '/my-duties', icon: 'person-outline' }] : []),
        { title: 'Reserve duty', url: '/reserve', icon: 'calendar-outline' },
        { title: 'Capstone catalog', url: '/capstones', icon: 'library-outline' },
      ],
    };

    if (this.auth.isAdmin()) {
      return [
        {
          label: 'Administration',
          links: [
            { title: 'Students', url: '/admin/students', icon: 'people-outline' },
            { title: 'Schedule', url: '/admin/schedule', icon: 'calendar-number-outline' },
            { title: 'Service records', url: '/admin/records', icon: 'ribbon-outline' },
            { title: 'Analytics', url: '/analytics', icon: 'bar-chart-outline' },
          ],
        },
        student,
      ];
    }

    if (this.auth.isOfficer()) {
      const alert = this.ds.tomorrowCoverageAlert();
      return [
        {
          label: 'Officer in Charge',
          links: [
            { title: 'Dashboard', url: '/officer/dashboard', icon: 'grid-outline' },
            { title: 'Attendance', url: '/officer/attendance', icon: 'camera-outline' },
            {
              title: 'Duty schedule',
              url: '/officer/schedule',
              icon: 'calendar-number-outline',
              ...(alert
                ? {
                    badge: `${alert.booked}/${alert.required}`,
                    badgeTone: alert.status === 'none' ? ('danger' as const) : ('warn' as const),
                  }
                : {}),
            },
            { title: 'Analytics', url: '/analytics', icon: 'bar-chart-outline' },
          ],
        },
        student,
      ];
    }

    return [student];
  }
}

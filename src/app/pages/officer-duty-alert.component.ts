import { Component, Input, inject } from '@angular/core';
import { DataService } from '../data.service';

@Component({
  selector: 'app-officer-duty-alert',
  standalone: false,
  styles: [`
    .duty-alert { justify-content: space-between; align-items: center; flex-wrap: wrap; }
    .duty-alert-main { display: flex; gap: 12px; align-items: flex-start; flex: 1; min-width: 220px; }
    .duty-alert-main p { margin: 2px 0 0; }
    .duty-alert-link {
      display: inline-flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px;
      color: inherit; text-decoration: none; white-space: nowrap;
      padding: 6px 12px; border-radius: 999px; border: 1px solid currentColor;
    }
    .duty-alert-link:hover { opacity: 0.85; }
  `],
  template: `
    @if (ds.tomorrowCoverageAlert(); as alert) {
      <div class="alert duty-alert" [class.error]="alert.status === 'none'" [class.warn]="alert.status === 'insufficient'" role="alert">
        <div class="duty-alert-main">
          <ion-icon [name]="alert.status === 'none' ? 'alert-circle-outline' : 'warning-outline'" aria-hidden="true"></ion-icon>
          <div>
            <strong>{{ alert.title }}</strong>
            <p>{{ alert.message }}</p>
          </div>
        </div>
        @if (showScheduleLink) {
          <a class="duty-alert-link" routerLink="/officer/schedule" [queryParams]="{ date: alert.dateKey }">
            Check schedule <ion-icon name="arrow-forward"></ion-icon>
          </a>
        }
      </div>
    }
  `,
})
export class OfficerDutyAlertComponent {
  @Input() showScheduleLink = true;
  ds = inject(DataService);
}

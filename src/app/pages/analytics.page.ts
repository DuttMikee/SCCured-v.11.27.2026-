import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { AuthService } from '../auth.service';

interface WarehouseSectionRow {
  section: string;
  students: number;
  completedSessions: number;
  totalHours: number;
}

interface WarehouseStudentRow {
  studentId: string;
  studentNumber: string;
  fullName: string;
  section: string;
  totalSessions: number;
  completedSessions: number;
  totalHours: number;
  goalProgressPct: number;
}

interface WarehouseScheduleRow {
  scheduleId: string;
  dutyDate: string;
  maxCapacity: number;
  totalBookings: number;
  completedBookings: number;
  utilizationPct: number;
}

interface AnalyticsOverviewResponse {
  warehouse: {
    totals: {
      totalFacts: number;
      completedFacts: number;
      totalHours: number;
      totalProofs: number;
    };
    latestRun: {
      runId: string;
      recordsExtracted: number;
      recordsLoaded: number;
      status: string;
      completedAt: string;
    } | null;
    sectionBreakdown: WarehouseSectionRow[];
    topStudents: WarehouseStudentRow[];
    recentSchedules: WarehouseScheduleRow[];
  };
  sync: {
    topology: {
      activeRoute: string;
      primary: { engine: string; connected: boolean };
      secondary: { engine: string; configured: boolean; connected: boolean };
    };
    totalSyncEvents: number;
  };
}

interface SheetsExportResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  rowsExported: number;
}

@Component({
  selector: 'app-analytics',
  standalone: false,
  template: `
  <app-header title="Analytics & Reporting"></app-header>
  <ion-content>
    <section class="page officer-page">
      <p class="eyebrow">DATA WAREHOUSE &amp; GOOGLE SHEETS REPORTING</p>
      <h1>Analytics Dashboard</h1>
      <p class="muted">Processed duty metrics from the PostgreSQL reporting schema, backup replication, and Google Sheets chart export.</p>

      @if (error()) {
        <div class="card" role="alert">
          <p class="muted">{{ error() }}</p>
        </div>
      }

      @if (statusMessage()) {
        <div class="note" role="status">
          <ion-icon name="checkmark-circle-outline"></ion-icon>
          <div>{{ statusMessage() }}</div>
        </div>
      }

      @if (overview(); as data) {
        <div class="officer-stats">
          <div class="card">
            <span class="muted">Total rendered hours</span>
            <strong class="metric">{{ data.warehouse.totals.totalHours | number:'1.0-1' }} h</strong>
            <small class="muted">{{ data.warehouse.totals.completedFacts }} completed duties</small>
          </div>
          <div class="card">
            <span class="muted">Warehouse fact rows</span>
            <strong class="metric">{{ data.warehouse.totals.totalFacts }}</strong>
            <small class="muted">{{ data.warehouse.totals.totalProofs }} service proof records</small>
          </div>
          <div class="card">
            <span class="muted">Active sections</span>
            <strong class="metric">{{ data.warehouse.sectionBreakdown.length }}</strong>
            <small class="muted">{{ data.sync.totalSyncEvents }} replication checkpoints</small>
          </div>
        </div>

        <div class="card">
          <h2>Warehouse ETL &amp; Backup Synchronization</h2>
          <p class="muted">
            @if (data.warehouse.latestRun; as run) {
              Last ETL refresh loaded {{ run.recordsLoaded }} reporting rows ({{ run.completedAt | date:'medium' }}).
            } @else {
              Refresh the reporting schema from operational records or synchronize backup storage.
            }
          </p>
          <div class="photo-actions">
            <ion-button [disabled]="isRunningEtl()" (click)="runEtl()">
              {{ isRunningEtl() ? 'Running ETL...' : 'Run ETL pipeline' }}
            </ion-button>
            <ion-button fill="outline" [disabled]="isRunningSync()" (click)="runSync()">
              {{ isRunningSync() ? 'Syncing...' : 'Sync backup database' }}
            </ion-button>
          </div>
        </div>

        <div class="card">
          <h2>Google Sheets Visualization &amp; Export</h2>
          <p class="muted">Create a formatted Google Sheets workbook with Section Analytics, Student Warehouse, Schedule Utilization, and an embedded column chart.</p>

          @if (!auth.hasGoogleSheetsAccess()) {
            <p class="muted">Grant Google Sheets permission to export processed reports and charts.</p>
            <button type="button" class="gsi-material-button" (click)="connectSheets()">
              <div class="gsi-material-button-state"></div>
              <div class="gsi-material-button-content-wrapper">
                <div class="gsi-material-button-icon">
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display: block; width: 20px; height: 20px;">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                    <path fill="none" d="M0 0h48v48H0z"></path>
                  </svg>
                </div>
                <span class="gsi-material-button-contents">Sign in with Google</span>
              </div>
            </button>
          }

          <form [formGroup]="exportForm" (ngSubmit)="openExportConfirm()">
            <label for="sheet-title">Spreadsheet title</label>
            <input id="sheet-title" class="field" formControlName="title" placeholder="PLV SCcured Duty Analytics" />
            <div class="photo-actions" style="margin-top: 12px;">
              <ion-button type="submit" [disabled]="!auth.hasGoogleSheetsAccess() || isExporting()">
                {{ isExporting() ? 'Exporting to Google Sheets...' : 'Export report & chart to Google Sheets' }}
              </ion-button>
            </div>
          </form>

          @if (exportResult(); as exported) {
            <div class="card tint">
              <strong>{{ exported.title }}</strong>
              <p class="muted">Exported {{ exported.rowsExported }} reporting rows with an embedded Google Sheets chart.</p>
              <a [href]="exported.spreadsheetUrl" target="_blank" rel="noopener noreferrer">
                Open Google Sheet
              </a>
            </div>
          }
        </div>

        <div class="card">
          <h2>Section Performance (Reporting Schema)</h2>
          <div class="table-scroll">
            <table class="duty-table">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Students</th>
                  <th>Completed Sessions</th>
                  <th>Total Hours</th>
                </tr>
              </thead>
              <tbody>
                @for (sec of data.warehouse.sectionBreakdown; track sec.section) {
                  <tr>
                    <td><b>{{ sec.section }}</b></td>
                    <td>{{ sec.students }}</td>
                    <td>{{ sec.completedSessions }}</td>
                    <td>{{ sec.totalHours | number:'1.0-2' }} h</td>
                  </tr>
                } @empty {
                  <tr><td colspan="4">No reporting section rows yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <h2>Top Student Progress (dim_students)</h2>
          <div class="table-scroll">
            <table class="duty-table">
              <thead>
                <tr>
                  <th>Student No.</th>
                  <th>Name</th>
                  <th>Section</th>
                  <th>Completed</th>
                  <th>Hours</th>
                  <th>Goal %</th>
                </tr>
              </thead>
              <tbody>
                @for (st of data.warehouse.topStudents; track st.studentId) {
                  <tr>
                    <td>{{ st.studentNumber }}</td>
                    <td><b>{{ st.fullName }}</b></td>
                    <td>{{ st.section }}</td>
                    <td>{{ st.completedSessions }} / {{ st.totalSessions }}</td>
                    <td>{{ st.totalHours | number:'1.0-2' }} h</td>
                    <td><span class="chip">{{ st.goalProgressPct }}%</span></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      } @else if (isLoading()) {
        <div class="card"><p class="muted">Loading reporting warehouse...</p></div>
      }

      <ion-modal [isOpen]="showConfirmModal()" [backdropDismiss]="true" (didDismiss)="showConfirmModal.set(false)">
        <ng-template>
          <ion-header>
            <ion-toolbar>
              <ion-title>Confirm Google Sheets Export</ion-title>
            </ion-toolbar>
          </ion-header>
          <ion-content class="ion-padding">
            <p>
              Create a new Google Sheets spreadsheet titled
              <strong>{{ exportForm.controls.title.value || 'PLV SCcured Duty Analytics' }}</strong>?
            </p>
            <p class="muted">
              This will write {{ plannedExportRowCount() }} warehouse rows across 3 tabs (Section Analytics, Student Warehouse, Schedule Utilization) and add a column chart to your Google account.
            </p>
            <div class="attendance-actions" style="margin-top: 20px;">
              <ion-button fill="outline" (click)="showConfirmModal.set(false)">Cancel</ion-button>
              <ion-button [disabled]="isExporting()" (click)="confirmExportSheets()">Confirm export</ion-button>
            </div>
          </ion-content>
        </ng-template>
      </ion-modal>
    </section>
    <app-footer></app-footer>
  </ion-content>`,
})
export class AnalyticsPage implements OnInit {
  auth = inject(AuthService);

  overview = signal<AnalyticsOverviewResponse | null>(null);
  isLoading = signal(false);
  isRunningEtl = signal(false);
  isRunningSync = signal(false);
  isExporting = signal(false);
  showConfirmModal = signal(false);
  error = signal('');
  statusMessage = signal('');
  exportResult = signal<SheetsExportResult | null>(null);

  exportForm = new FormGroup({
    title: new FormControl(`PLV SCcured Duty Analytics (${new Date().toISOString().slice(0, 10)})`, {
      nonNullable: true,
      validators: [Validators.required],
    }),
  });

  async ngOnInit() {
    await this.loadOverview();
  }

  plannedExportRowCount(): number {
    const data = this.overview();
    if (!data) return 0;
    return (
      data.warehouse.sectionBreakdown.length +
      data.warehouse.topStudents.length +
      data.warehouse.recentSchedules.length
    );
  }

  async loadOverview() {
    this.isLoading.set(true);
    this.error.set('');
    try {
      const res = await fetch('/api/analytics/overview', {
        headers: this.auth.authHeaders(),
      });
      const body = await res.json();
      if (!res.ok) {
        this.error.set(body?.error || 'Could not load analytics warehouse.');
        return;
      }
      this.overview.set(body as AnalyticsOverviewResponse);
    } catch {
      this.error.set('Unable to reach analytics service.');
    } finally {
      this.isLoading.set(false);
    }
  }

  async runEtl() {
    if (this.isRunningEtl()) return;
    this.isRunningEtl.set(true);
    this.error.set('');
    this.statusMessage.set('');
    try {
      const res = await fetch('/api/analytics/etl', {
        method: 'POST',
        headers: this.auth.authHeaders(),
      });
      const body = await res.json();
      if (!res.ok) {
        this.error.set(body?.error || 'ETL pipeline failed.');
        return;
      }
      const current = this.overview();
      if (current && body.warehouse) {
        this.overview.set({ ...current, warehouse: body.warehouse });
      }
      this.statusMessage.set(`Reporting warehouse refreshed (${body.run?.recordsLoaded ?? 0} rows loaded).`);
    } catch {
      this.error.set('ETL pipeline request failed.');
    } finally {
      this.isRunningEtl.set(false);
    }
  }

  async runSync() {
    if (this.isRunningSync()) return;
    this.isRunningSync.set(true);
    this.error.set('');
    this.statusMessage.set('');
    try {
      const res = await fetch('/api/analytics/sync', {
        method: 'POST',
        headers: this.auth.authHeaders(),
      });
      const body = await res.json();
      if (!res.ok) {
        this.error.set(body?.error || 'Synchronization failed.');
        return;
      }
      const current = this.overview();
      if (current && body.syncOverview) {
        this.overview.set({ ...current, sync: body.syncOverview });
      }
      this.statusMessage.set(body.syncResult?.message || 'Synchronization checkpoint completed.');
    } catch {
      this.error.set('Synchronization request failed.');
    } finally {
      this.isRunningSync.set(false);
    }
  }

  async connectSheets() {
    this.error.set('');
    const res = await this.auth.connectGoogleSheets();
    if (!res.ok) {
      this.error.set(res.error || 'Could not authorize Google Sheets.');
      return;
    }
    this.statusMessage.set('Google Sheets access enabled for this session.');
  }

  openExportConfirm() {
    if (!this.auth.hasGoogleSheetsAccess() || this.isExporting()) return;
    this.showConfirmModal.set(true);
  }

  async confirmExportSheets() {
    const googleToken = this.auth.getGoogleAccessToken();
    if (!googleToken || this.isExporting()) return;
    this.showConfirmModal.set(false);
    this.isExporting.set(true);
    this.error.set('');
    this.statusMessage.set('');
    try {
      const res = await fetch('/api/analytics/export-sheets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.auth.authHeaders(),
          'X-Google-Access-Token': googleToken,
        },
        body: JSON.stringify({ title: this.exportForm.controls.title.value.trim() }),
      });
      const body = await res.json();
      if (!res.ok) {
        this.error.set(body?.error || 'Failed to export Google Sheet.');
        return;
      }
      this.exportResult.set(body as SheetsExportResult);
      this.statusMessage.set('Google Sheet and chart created successfully.');
    } catch {
      this.error.set('Could not reach Google Sheets export service.');
    } finally {
      this.isExporting.set(false);
    }
  }
}

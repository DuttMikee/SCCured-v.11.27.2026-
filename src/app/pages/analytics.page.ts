import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { apiUrl } from '../api-url';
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
  styles: [`
    .goal { min-width: 140px; }
    .goal .progress { display: inline-block; width: 90px; vertical-align: middle; margin-right: 8px; }
    .goal small { color: var(--plv-muted); font-weight: 600; }
    .skeleton { min-height: 96px; background: linear-gradient(90deg, #eef1f6 25%, #f6f8fb 50%, #eef1f6 75%); background-size: 200% 100%; animation: shimmer 1.4s infinite; border: 0; }
    .skeleton.tall { min-height: 240px; }
    @keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
  `],
  template: `
  <app-header title="Analytics"></app-header>
  <ion-content>
    <div class="page-wrap">
      <section class="page">
        <div class="page-head">
          <div class="head-text">
            <p class="eyebrow">Reporting</p>
            <h1 class="page-title">Duty analytics</h1>
            <p class="page-sub">Completed duty hours by section and student, with backup sync and Google Sheets export.</p>
          </div>
          <div class="head-actions">
            <ion-button fill="outline" [disabled]="isLoading()" (click)="loadOverview()">
              <ion-icon slot="start" name="refresh-outline"></ion-icon>Refresh
            </ion-button>
          </div>
        </div>

        @if (error()) {
          <div class="alert error" role="alert"><ion-icon name="alert-circle-outline"></ion-icon><div>{{ error() }}</div></div>
        }
        @if (statusMessage()) {
          <div class="alert success" role="status"><ion-icon name="checkmark-circle-outline"></ion-icon><div>{{ statusMessage() }}</div></div>
        }

        @if (overview(); as data) {
          <div class="officer-stats">
            <div class="card stat">
              <span class="stat-icon"><ion-icon name="time-outline"></ion-icon></span>
              <div class="stat-body">
                <span class="stat-label">Total rendered hours</span>
                <strong class="stat-value">{{ data.warehouse.totals.totalHours | number:'1.0-1' }} h</strong>
                <span class="stat-hint">{{ data.warehouse.totals.completedFacts }} completed duties</span>
              </div>
            </div>
            <div class="card stat">
              <span class="stat-icon green"><ion-icon name="document-text-outline"></ion-icon></span>
              <div class="stat-body">
                <span class="stat-label">Duty records</span>
                <strong class="stat-value">{{ data.warehouse.totals.totalFacts }}</strong>
                <span class="stat-hint">{{ data.warehouse.totals.totalProofs }} with photo proof</span>
              </div>
            </div>
            <div class="card stat">
              <span class="stat-icon amber"><ion-icon name="people-outline"></ion-icon></span>
              <div class="stat-body">
                <span class="stat-label">Active sections</span>
                <strong class="stat-value">{{ data.warehouse.sectionBreakdown.length }}</strong>
                <span class="stat-hint">{{ data.sync.totalSyncEvents }} backup checkpoints</span>
              </div>
            </div>
          </div>

          <div class="grid-2">
            <div class="card">
              <div class="card-head">
                <div>
                  <h2><ion-icon name="server-outline"></ion-icon>Data refresh &amp; backup</h2>
                  <p class="muted">
                    @if (data.warehouse.latestRun; as run) {
                      Last refresh loaded {{ run.recordsLoaded }} rows · {{ run.completedAt | date:'medium' }}
                    } @else {
                      Rebuild the reports from the latest duty records, or copy data to the backup database.
                    }
                  </p>
                </div>
              </div>
              <div class="btn-row">
                <ion-button [disabled]="isRunningEtl()" (click)="runEtl()">
                  <ion-icon slot="start" name="sync-outline"></ion-icon>{{ isRunningEtl() ? 'Refreshing…' : 'Refresh reports' }}
                </ion-button>
                <ion-button fill="outline" [disabled]="isRunningSync()" (click)="runSync()">
                  <ion-icon slot="start" name="cloud-upload-outline"></ion-icon>{{ isRunningSync() ? 'Syncing…' : 'Sync backup' }}
                </ion-button>
              </div>
            </div>

            <div class="card">
              <div class="card-head">
                <div>
                  <h2><ion-icon name="grid-outline"></ion-icon>Export to Google Sheets</h2>
                  <p class="muted">Creates a workbook with section, student and schedule tabs plus a column chart.</p>
                </div>
              </div>

              @if (!auth.hasGoogleSheetsAccess()) {
                <button type="button" class="gsi-material-button" (click)="connectSheets()">
                  <div class="gsi-material-button-content-wrapper">
                    <div class="gsi-material-button-icon"><svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display: block; width: 20px; height: 20px;" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                    <path fill="none" d="M0 0h48v48H0z"></path>
                  </svg></div>
                    <span class="gsi-material-button-contents">Connect Google Sheets</span>
                  </div>
                </button>
              } @else {
                <form [formGroup]="exportForm" (ngSubmit)="openExportConfirm()" class="stack">
                  <div class="form-group">
                    <label for="sheet-title">Spreadsheet title</label>
                    <input id="sheet-title" class="field" formControlName="title" placeholder="PLV SCcured Duty Analytics" />
                  </div>
                  <ion-button type="submit" class="fit-button" [disabled]="isExporting()">
                    <ion-icon slot="start" name="share-outline"></ion-icon>{{ isExporting() ? 'Exporting…' : 'Export report & chart' }}
                  </ion-button>
                </form>
              }

              @if (exportResult(); as exported) {
                <div class="alert success">
                  <ion-icon name="checkmark-circle-outline"></ion-icon>
                  <div>
                    <strong>{{ exported.title }}</strong>
                    Exported {{ exported.rowsExported }} rows with a chart.
                    <a [href]="exported.spreadsheetUrl" target="_blank" rel="noopener noreferrer">Open Google Sheet</a>
                  </div>
                </div>
              }
            </div>
          </div>

          <div class="card">
            <h2>Section performance</h2>
            <div class="table-scroll">
              <table class="duty-table">
                <thead>
                  <tr><th>Section</th><th class="num">Students</th><th class="num">Completed sessions</th><th class="num">Total hours</th></tr>
                </thead>
                <tbody>
                  @for (sec of data.warehouse.sectionBreakdown; track sec.section) {
                    <tr>
                      <td><b>{{ sec.section }}</b></td>
                      <td class="num">{{ sec.students }}</td>
                      <td class="num">{{ sec.completedSessions }}</td>
                      <td class="num">{{ sec.totalHours | number:'1.0-2' }} h</td>
                    </tr>
                  } @empty {
                    <tr><td colspan="4" class="empty">No section data yet. Run “Refresh reports”.</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>

          <div class="card">
            <h2>Top student progress</h2>
            <div class="table-scroll">
              <table class="duty-table">
                <thead>
                  <tr><th>Student</th><th>Section</th><th class="num">Sessions</th><th class="num">Hours</th><th>Goal</th></tr>
                </thead>
                <tbody>
                  @for (st of data.warehouse.topStudents; track st.studentId) {
                    <tr>
                      <td><div class="person"><span class="avatar" aria-hidden="true">{{ initials(st.fullName) }}</span><div><b>{{ st.fullName }}</b><small>{{ st.studentNumber }}</small></div></div></td>
                      <td>{{ st.section }}</td>
                      <td class="num">{{ st.completedSessions }} / {{ st.totalSessions }}</td>
                      <td class="num">{{ st.totalHours | number:'1.0-2' }} h</td>
                      <td class="goal">
                        <div class="progress" [class.done]="st.goalProgressPct >= 100"><span [style.width.%]="st.goalProgressPct > 100 ? 100 : st.goalProgressPct"></span></div>
                        <small>{{ st.goalProgressPct }}%</small>
                      </td>
                    </tr>
                  } @empty {
                    <tr><td colspan="5" class="empty">No student data yet.</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        } @else if (isLoading()) {
          <div class="officer-stats">
            <div class="card skeleton"></div><div class="card skeleton"></div><div class="card skeleton"></div>
          </div>
          <div class="card skeleton tall"></div>
        }

        <ion-modal [isOpen]="showConfirmModal()" [backdropDismiss]="true" (didDismiss)="showConfirmModal.set(false)">
          <ng-template>
            <ion-header class="app-header ion-no-border">
              <ion-toolbar><div class="titles"><span class="t1">Confirm export</span></div></ion-toolbar>
            </ion-header>
            <ion-content class="ion-padding">
              <div class="stack">
                <p>Create a new Google Sheets spreadsheet titled
                  <strong>{{ exportForm.controls.title.value || 'PLV SCcured Duty Analytics' }}</strong>?</p>
                <p class="muted">This writes {{ plannedExportRowCount() }} rows across 3 tabs (Section Analytics, Student Warehouse, Schedule Utilization) and adds a column chart to your Google account.</p>
                <div class="attendance-actions">
                  <ion-button fill="outline" (click)="showConfirmModal.set(false)">Cancel</ion-button>
                  <ion-button [disabled]="isExporting()" (click)="confirmExportSheets()">Confirm export</ion-button>
                </div>
              </div>
            </ion-content>
          </ng-template>
        </ion-modal>
      </section>
      <app-footer></app-footer>
    </div>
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

  initials(name: string) {
    const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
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
      const res = await fetch(apiUrl('/api/analytics/overview'), {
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
      const res = await fetch(apiUrl('/api/analytics/etl'), {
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
      const res = await fetch(apiUrl('/api/analytics/sync'), {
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
      const res = await fetch(apiUrl('/api/analytics/export-sheets'), {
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

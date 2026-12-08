import { Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from '../auth.service';
import { DataService } from '../data.service';

@Component({
  selector: 'app-attendance',
  standalone: false,
  template: `
  <app-header title="Attendance"></app-header>
  <ion-content>
    <div class="page-wrap">
      <section class="page">
        <a class="back-link" routerLink="/officer/dashboard"><ion-icon name="arrow-back"></ion-icon>Dashboard</a>
        <div class="page-head">
          <div class="head-text">
            <p class="eyebrow">Officer in Charge</p>
            <h1 class="page-title">Record attendance</h1>
            <p class="page-sub">Select a student, attach a duty photo, then record their time in or time out.</p>
          </div>
        </div>

        <div class="attendance-grid">
          <div class="card">
            <div class="step-title" [class.done]="!!current"><span class="num">1</span><h2>Select student</h2></div>
            @if (records.length) {
              <select id="student" class="field" aria-label="Select student" [(ngModel)]="selectedId" (ngModelChange)="resetPhoto()">
                @for (r of records; track r.id) {
                  <option [ngValue]="r.id">{{ r.name }} · {{ r.section }} — {{ ds.status(r) }}</option>
                }
              </select>
              @if (current; as r) {
                <div class="row">
                  <span class="chip" [class.ok]="!!r.out" [class.gray]="!r.in"><span class="dot"></span>{{ ds.status(r) }}</span>
                  @if (r.in) { <span class="subtle">In {{ r.in }}</span> }
                  @if (r.out) { <span class="subtle">· Out {{ r.out }}</span> }
                </div>
              }
            } @else {
              <div class="alert"><ion-icon name="information-circle-outline"></ion-icon><div>No students are scheduled today.</div></div>
            }

            <div class="step-title" [class.done]="!!photo()"><span class="num">2</span><h2>Attach duty photo</h2></div>
            <div class="drop duty-photo" [class.has]="!!photo()">
              @if (photo()) {
                <img [src]="photo()" alt="Selected duty documentation" />
              } @else {
                <div>
                  <ion-icon name="camera-outline" aria-hidden="true"></ion-icon>
                  <p><b>A photo is required</b></p>
                  <p class="subtle">JPG or PNG, up to 5 MB</p>
                </div>
              }
            </div>
            <input #cam type="file" accept="image/png,image/jpeg" capture="environment" hidden (change)="onFile($event)" />
            <input #upload type="file" accept="image/png,image/jpeg" hidden (change)="onFile($event)" />
            <div class="photo-actions">
              <ion-button fill="outline" [disabled]="isReadingFile() || !current" (click)="cam.click()">
                <ion-icon slot="start" name="camera-outline"></ion-icon>Take photo
              </ion-button>
              <ion-button fill="outline" [disabled]="isReadingFile() || !current" (click)="upload.click()">
                <ion-icon slot="start" name="image-outline"></ion-icon>Upload photo
              </ion-button>
              @if (photo()) {
                <ion-button fill="clear" color="danger" (click)="resetPhoto()">Remove</ion-button>
              }
            </div>

            <div class="step-title"><span class="num">3</span><h2>Record time</h2></div>
            <div class="attendance-actions">
              <ion-button [fill]="current && !current.in ? 'solid' : 'outline'"
                          [disabled]="isSubmitting() || isReadingFile() || !photo() || !current || !!current.in" (click)="record('in')">
                <ion-icon slot="start" name="log-in-outline"></ion-icon>Time in
              </ion-button>
              <ion-button [fill]="current?.in && !current.out ? 'solid' : 'outline'"
                          [disabled]="isSubmitting() || isReadingFile() || !photo() || !current || !current.in || !!current.out" (click)="record('out')">
                <ion-icon slot="start" name="log-out-outline"></ion-icon>Time out
              </ion-button>
            </div>
            @if (current?.out) {
              <p class="hint">This student has completed today's duty.</p>
            } @else if (current && !photo()) {
              <p class="hint">Attach a photo to enable {{ current.in ? 'Time out' : 'Time in' }}.</p>
            }
            @if (message()) {
              <div class="alert" [class.success]="isSuccess()" [class.error]="!isSuccess()" role="status" aria-live="polite">
                <ion-icon [name]="isSuccess() ? 'checkmark-circle-outline' : 'alert-circle-outline'"></ion-icon>
                <div>{{ message() }}</div>
              </div>
            }
          </div>

          <div class="stack">
            <app-live-clock></app-live-clock>
            <div class="card">
              <h2>Today so far</h2>
              <ul class="summary">
                <li><span>Scheduled</span><b>{{ records.length }}</b></li>
                <li><span>Checked in</span><b>{{ checkedIn }}</b></li>
                <li><span>Not yet checked in</span><b>{{ records.length - checkedIn }}</b></li>
              </ul>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2>Daily log · {{ today() | date:'d MMMM y' }}</h2>
          </div>
          <div class="table-scroll">
            <table class="duty-table">
              <thead>
                <tr><th>Student</th><th>Time in</th><th>Time out</th><th>Status</th><th>Photos</th></tr>
              </thead>
              <tbody>
                @for (r of records; track r.id) {
                  <tr>
                    <td>
                      <div class="person">
                        <span class="avatar" aria-hidden="true">{{ ds.initials(r.name) }}</span>
                        <div><b>{{ r.name }}</b><small>{{ r.section }}</small></div>
                      </div>
                    </td>
                    <td>{{ r.in ?? '—' }}</td>
                    <td>{{ r.out ?? '—' }}</td>
                    <td><span class="chip" [class.ok]="!!r.out" [class.gray]="!r.in"><span class="dot"></span>{{ ds.status(r) }}</span></td>
                    <td>
                      <div class="evidence">
                        @if (r.inPhoto) {
                          <a [href]="r.inPhoto" [download]="'time-in-' + r.id + '.jpg'" title="Download time-in photo"><img [src]="r.inPhoto" alt="Time in photo" /></a>
                        }
                        @if (r.outPhoto) {
                          <a [href]="r.outPhoto" [download]="'time-out-' + r.id + '.jpg'" title="Download time-out photo"><img [src]="r.outPhoto" alt="Time out photo" /></a>
                        }
                        @if (!r.inPhoto && !r.outPhoto) { <span class="subtle">—</span> }
                      </div>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="5">
                    <div class="empty-state">
                      <ion-icon name="calendar-clear-outline"></ion-icon>
                      <strong>No students scheduled today</strong>
                    </div>
                  </td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      </section>
      <app-footer></app-footer>
    </div>
  </ion-content>`,
})
export class AttendancePage implements OnDestroy {
  ds = inject(DataService);
  auth = inject(AuthService);
  /** Changes only when the date changes (checked once a minute), not every second. */
  today = signal(new Date());
  private timer = setInterval(() => {
    const d = new Date();
    if (d.toDateString() !== this.today().toDateString()) this.today.set(d);
  }, 60_000);
  private readonly todayRecords = computed(() => this.ds.recordsOn(this.today()));
  selectedId = '';
  photo = signal<string | null>(null);
  message = signal('');
  isSuccess = signal(false);
  isReadingFile = signal(false);
  isSubmitting = signal(false);
  private fileVersion = 0;

  constructor() {
    effect(() => {
      this.ds.store.revision();
      const recs = this.records;
      if (recs.length > 0 && !recs.some((r) => r.id === this.selectedId)) {
        this.selectedId = (recs.find((r) => !r.out) ?? recs[0]).id;
      }
    });
  }

  get records() { return this.todayRecords(); }
  get current() { return this.records.find(r => r.id === this.selectedId); }
  get checkedIn() { return this.records.filter(r => r.in).length; }

  ngOnDestroy() {
    clearInterval(this.timer);
    this.fileVersion++;
  }

  resetPhoto() {
    this.fileVersion++;
    this.isReadingFile.set(false);
    this.photo.set(null);
    this.message.set('');
    this.isSuccess.set(false);
  }

  async record(kind: 'in' | 'out') {
    if (this.isSubmitting() || !this.auth.isOfficer() || !this.photo()) return;
    this.isSubmitting.set(true);
    try {
      const ok = await this.ds.recordTime(this.selectedId, kind, this.photo()!);
      if (ok) {
        this.resetPhoto();
        this.isSuccess.set(true);
        this.message.set(kind === 'in' ? 'Time in recorded with duty photo.' : 'Time out recorded with duty photo.');
      } else {
        this.message.set('Unable to record attendance. Check the student and current status.');
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  /**
   * Shrinks a photo to at most 1280px on its longest side (JPEG, ~150 KB).
   * Full-size phone photos (several MB each) were stored and re-downloaded on every refresh.
   */
  private downscale(img: HTMLImageElement, maxSide = 1280): string {
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return img.src;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  }

  onFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.isSuccess.set(false);

    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      this.message.set('Choose a JPG or PNG image up to 5 MB.');
      return;
    }

    this.fileVersion++;
    const version = this.fileVersion;
    this.isReadingFile.set(true);
    this.message.set('');

    const reader = new FileReader();
    reader.onerror = () => {
      if (version === this.fileVersion) {
        this.isReadingFile.set(false);
        this.message.set('Could not read the photo. Try another file.');
      }
    };
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        if (version === this.fileVersion) {
          this.isReadingFile.set(false);
          this.photo.set(this.downscale(image));
        }
      };
      image.onerror = () => {
        if (version === this.fileVersion) {
          this.isReadingFile.set(false);
          this.message.set('This file is not a readable image.');
        }
      };
      image.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  }
}
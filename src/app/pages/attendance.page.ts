import { Component, OnDestroy, effect, inject, signal } from '@angular/core';
import { AuthService } from '../auth.service';
import { DataService } from '../data.service';

@Component({
  selector: 'app-attendance',
  standalone: false,
  template: `
  <app-header title="Student’s Attendance"></app-header>
  <ion-content>
    <section class="page officer-page">
      <p class="eyebrow">OFFICER IN CHARGE</p>
      <h1>Attendance</h1>
      <p class="muted">Record library duty time and attach a duty photo for the selected student.</p>
      <a routerLink="/officer/dashboard">Back to dashboard</a>
      <div class="attendance-grid">
        <div class="card">
          <h2>STUDENT</h2>
          <label for="student">Select student</label>
          <select id="student" class="field" [(ngModel)]="selectedId" (ngModelChange)="resetPhoto()">
            @for (r of records; track r.id) {
              <option [ngValue]="r.id">{{ r.name }} · {{ r.section }}</option>
            }
          </select>
          @if (current; as r) {
            <small class="muted">{{ ds.status(r) }} · {{ r.section }}</small>
          }
          <div class="drop duty-photo">
            @if (photo()) {
              <img [src]="photo()" alt="Selected duty documentation" />
            } @else {
              <div>
                <ion-icon name="camera-outline"></ion-icon>
                <p class="muted">Documentation required</p>
              </div>
            }
          </div>
          <input #cam type="file" accept="image/png,image/jpeg" capture="environment" hidden (change)="onFile($event)" />
          <input #upload type="file" accept="image/png,image/jpeg" hidden (change)="onFile($event)" />
          <div class="photo-actions">
            <ion-button fill="outline" [disabled]="isReadingFile()" (click)="upload.click()">Upload photo</ion-button>
            <ion-button fill="outline" [disabled]="isReadingFile()" (click)="cam.click()">Open camera</ion-button>
            <small class="muted">JPG or PNG, up to 5 MB.</small>
          </div>
          <div class="attendance-actions">
            <ion-button [disabled]="isSubmitting() || isReadingFile() || !photo() || !current || !current.in || !!current.out" (click)="record('out')">Time out</ion-button>
            <ion-button fill="outline" [disabled]="isSubmitting() || isReadingFile() || !photo() || !current || !!current.in" (click)="record('in')">Time in</ion-button>
          </div>
          <p role="status" aria-live="polite" class="muted">{{ message() }}</p>
        </div>
        <div class="clock">
          <div class="time">{{ now() | date:'HH:mm:ss' }}</div>
          <span>{{ now() | date:'EEEE, d MMMM y' }}</span>
        </div>
      </div>
      <div class="card">
        <h2>Daily log · {{ now() | date:'d MMMM y' }}</h2>
        <div class="table-scroll">
          <table class="duty-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Time in</th>
                <th>Time out</th>
                <th>Status</th>
                <th>Documentation</th>
              </tr>
            </thead>
            <tbody>
              @for (r of records; track r.id) {
                <tr>
                  <td><b>{{ r.name }}</b><small class="student-section">{{ r.section }}</small></td>
                  <td>{{ r.in ?? '—' }}</td>
                  <td>{{ r.out ?? '—' }}</td>
                  <td><span class="chip" [class.gray]="!r.in">{{ ds.status(r) }}</span></td>
                  <td>
                    <div class="evidence">
                      @if (r.inPhoto) {
                        <a [href]="r.inPhoto" [download]="'time-in-' + r.id + '.jpg'"><img [src]="r.inPhoto" alt="Time in photo" /></a>
                      }
                      @if (r.outPhoto) {
                        <a [href]="r.outPhoto" [download]="'time-out-' + r.id + '.jpg'"><img [src]="r.outPhoto" alt="Time out photo" /></a>
                      }
                      @if (!r.inPhoto && !r.outPhoto) {
                        <span>—</span>
                      }
                    </div>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5">No students scheduled today.</td></tr>
              }
            </tbody>
          </table>
        </div>
        <small class="muted">Library duty · {{ checkedIn }} checked in, {{ records.length - checkedIn }} expected.</small>
      </div>
    </section>
    <app-footer></app-footer>
  </ion-content>`,
})
export class AttendancePage implements OnDestroy {
  ds = inject(DataService);
  auth = inject(AuthService);
  now = signal(new Date());
  private timer = setInterval(() => this.now.set(new Date()), 1000);
  selectedId = '';
  photo = signal<string | null>(null);
  message = signal('');
  isReadingFile = signal(false);
  isSubmitting = signal(false);
  private fileVersion = 0;

  constructor() {
    effect(() => {
      this.ds.store.revision();
      const recs = this.records;
      if (recs.length > 0 && !recs.some((r) => r.id === this.selectedId)) {
        this.selectedId = (recs[1] ?? recs[0]).id;
      }
    });
  }

  get records() { return this.ds.recordsOn(this.now()); }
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
  }

  async record(kind: 'in' | 'out') {
    if (this.isSubmitting() || !this.auth.isOfficer() || !this.photo()) return;
    this.isSubmitting.set(true);
    try {
      const ok = await this.ds.recordTime(this.selectedId, kind, this.photo()!);
      if (ok) {
        this.resetPhoto();
        this.message.set(kind === 'in' ? 'Time in recorded with duty photo.' : 'Time out recorded with duty photo.');
      } else {
        this.message.set('Unable to record attendance. Check the student and current status.');
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }

  onFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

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
          this.photo.set(reader.result as string);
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
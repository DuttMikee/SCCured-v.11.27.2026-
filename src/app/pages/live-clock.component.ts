import { ChangeDetectionStrategy, Component, OnDestroy, signal } from '@angular/core';

/**
 * Ticking clock isolated in its own OnPush component, so the once-a-second update
 * redraws only this box instead of the whole Attendance page.
 */
@Component({
  selector: 'app-live-clock',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="clock">
      <span>Current time</span>
      <div class="time">{{ now() | date: 'HH:mm:ss' }}</div>
      <span>{{ now() | date: 'EEEE, d MMMM y' }}</span>
    </div>
  `,
})
export class LiveClockComponent implements OnDestroy {
  readonly now = signal(new Date());
  private readonly timer = setInterval(() => this.now.set(new Date()), 1000);

  ngOnDestroy() {
    clearInterval(this.timer);
  }
}

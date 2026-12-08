import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  computed,
  signal,
  viewChild,
} from '@angular/core';

export interface StudentOption {
  id: string;
  name: string;
  section: string;
}

let nextId = 0;

/**
 * Type-to-search student picker (accessible combobox).
 * Usage: <app-student-search [students]="list" [(value)]="selectedId"></app-student-search>
 */
@Component({
  selector: 'app-student-search',
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ss" [class.open]="open()" [class.disabled]="disabled">
      <ion-icon name="search-outline" class="ss-icon" aria-hidden="true"></ion-icon>
      <input
        #box
        class="field ss-input"
        type="text"
        role="combobox"
        autocomplete="off"
        spellcheck="false"
        [id]="inputId"
        [attr.aria-label]="ariaLabel"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="listId"
        [attr.aria-activedescendant]="open() && results().length ? optionId(active()) : null"
        [placeholder]="disabled ? disabledPlaceholder : placeholder"
        [disabled]="disabled"
        [value]="open() ? query() : selectedLabel()"
        (focus)="onFocus()"
        (input)="onInput($event)"
        (keydown)="onKey($event)"
        (blur)="close()"
      />
      @if (value && !disabled && !open()) {
        <button type="button" class="ss-clear" aria-label="Clear selection" (mousedown)="$event.preventDefault()" (click)="clear()">
          <ion-icon name="close-circle" aria-hidden="true"></ion-icon>
        </button>
      }

      @if (open()) {
        <ul class="ss-list" role="listbox" [id]="listId">
          @for (s of results(); track s.id; let i = $index) {
            <li
              role="option"
              [id]="optionId(i)"
              [class.active]="i === active()"
              [class.selected]="s.id === value"
              [attr.aria-selected]="s.id === value"
              (mousedown)="$event.preventDefault()"
              (mouseenter)="active.set(i)"
              (click)="choose(s)"
            >
              <span class="ss-avatar" aria-hidden="true">{{ initials(s.name) }}</span>
              <span class="ss-text"><b>{{ s.name }}</b><small>{{ s.section }}</small></span>
              @if (s.id === value) { <ion-icon name="checkmark" class="ss-check" aria-hidden="true"></ion-icon> }
            </li>
          } @empty {
            <li class="ss-empty">No students match “{{ query() }}”.</li>
          }
          @if (moreCount() > 0) {
            <li class="ss-more">{{ moreCount() }} more — keep typing to narrow the list.</li>
          }
        </ul>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .ss { position: relative; }
    .ss-icon { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); font-size: 18px; color: var(--plv-subtle); pointer-events: none; }
    .ss-input { padding-left: 42px !important; padding-right: 40px !important; cursor: text; }
    .ss-input:disabled { background: var(--plv-surface-2); cursor: not-allowed; }
    .ss-clear { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); border: 0; background: none; padding: 6px; cursor: pointer; color: var(--plv-subtle); display: grid; place-items: center; }
    .ss-clear ion-icon { font-size: 18px; }
    .ss-clear:hover { color: var(--plv-navy-text); }
    .ss-list {
      position: absolute; z-index: 50; left: 0; right: 0; top: calc(100% + 6px);
      margin: 0; padding: 6px; list-style: none; max-height: 320px; overflow-y: auto;
      background: #fff; border: 1px solid var(--plv-border); border-radius: 12px; box-shadow: var(--plv-shadow);
    }
    .ss-list li[role='option'] { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; cursor: pointer; }
    .ss-list li.active { background: var(--plv-tint); }
    .ss-list li.selected b { color: var(--plv-blue); }
    .ss-avatar { width: 30px; height: 30px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--plv-tint); color: var(--plv-blue); font-size: 12px; font-weight: 700; }
    .ss-list li.active .ss-avatar { background: #fff; }
    .ss-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .ss-text b { font-size: 14px; color: var(--plv-navy-text); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ss-text small { font-size: 12px; color: var(--plv-muted); }
    .ss-check { color: var(--plv-blue); font-size: 18px; }
    .ss-empty, .ss-more { padding: 10px; font-size: 13px; color: var(--plv-muted); }
    .ss-more { border-top: 1px solid var(--plv-border); margin-top: 4px; }
  `],
})
export class StudentSearchComponent {
  /** How many matches to draw at once; typing narrows the list further. */
  private static readonly MAX_RESULTS = 8;

  private readonly list = signal<StudentOption[]>([]);
  @Input() set students(v: StudentOption[] | null | undefined) {
    const next = v ?? [];
    const cur = this.list();
    // Ignore new arrays with the same items so the parent can pass a getter.
    if (next.length === cur.length && next.every((s, i) => s === cur[i])) return;
    this.list.set(next);
  }

  private readonly selected = signal<string | null>(null);
  @Input() set value(v: string | null | undefined) { this.selected.set(v ?? null); }
  get value(): string | null { return this.selected(); }
  @Output() valueChange = new EventEmitter<string | null>();

  @Input() placeholder = 'Search by name or section';
  @Input() disabledPlaceholder = 'Not available';
  @Input() disabled = false;
  @Input() ariaLabel = 'Search students';
  @Input() inputId = `student-search-${nextId++}`;
  readonly listId = `${this.inputId}-list`;

  readonly open = signal(false);
  readonly query = signal('');
  readonly active = signal(0);
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');

  readonly selectedLabel = computed(() => {
    const id = this.selected();
    const s = id ? this.list().find((x) => x.id === id) : undefined;
    return s ? `${s.name} · ${s.section}` : '';
  });

  private readonly matches = computed(() => {
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = this.list();
    if (!words.length) return all;
    return all.filter((s) => {
      const hay = `${s.name} ${s.section}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  });
  readonly results = computed(() => this.matches().slice(0, StudentSearchComponent.MAX_RESULTS));
  readonly moreCount = computed(() => Math.max(0, this.matches().length - StudentSearchComponent.MAX_RESULTS));

  optionId(i: number) {
    return `${this.listId}-opt-${i}`;
  }

  initials(name: string) {
    const p = name.trim().split(/\s+/).filter(Boolean);
    return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?';
  }

  onFocus() {
    if (this.disabled) return;
    this.query.set('');
    this.active.set(0);
    this.open.set(true);
  }

  onInput(e: Event) {
    this.query.set((e.target as HTMLInputElement).value);
    this.active.set(0);
    this.open.set(true);
  }

  onKey(e: KeyboardEvent) {
    const n = this.results().length;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!this.open()) this.onFocus();
        else if (n) this.active.set((this.active() + 1) % n);
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (n) this.active.set((this.active() - 1 + n) % n);
        break;
      case 'Enter': {
        const s = this.results()[this.active()];
        if (this.open() && s) {
          e.preventDefault();
          this.choose(s);
        }
        break;
      }
      case 'Escape':
        if (this.open()) {
          e.preventDefault();
          this.close();
          this.box()?.nativeElement.blur();
        }
        break;
    }
  }

  choose(s: StudentOption) {
    this.selected.set(s.id);
    this.valueChange.emit(s.id);
    this.close();
    this.box()?.nativeElement.blur();
  }

  clear() {
    this.selected.set(null);
    this.valueChange.emit(null);
    this.box()?.nativeElement.focus();
  }

  close() {
    this.open.set(false);
    this.query.set('');
  }
}

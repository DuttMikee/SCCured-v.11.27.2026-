import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { apiUrl, getConfiguredApiBaseUrl, isNativeApp, setConfiguredApiBaseUrl } from '../api-url';
import { AuthService, Role } from '../auth.service';

@Component({
  selector: 'app-login',
  standalone: false,
  styles: [`
    .login-page { padding-top: 40px; }
    .login-brand { display: flex; align-items: center; gap: 16px; }
    .login-brand img { width: 64px; height: 64px; flex: none; }
    .login-brand h1 { font-size: 26px; margin: 2px 0 4px; }
    .role-picker { border: 0; padding: 0; margin: 0; }
    .role-options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
    .role-option {
      display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px 6px;
      border: 1.5px solid var(--plv-border); border-radius: 12px; background: #fff; cursor: pointer;
      font: inherit; font-size: 13px; font-weight: 600; color: var(--plv-muted); text-align: center;
      transition: border-color .15s, background .15s, color .15s;
    }
    .role-option ion-icon { font-size: 24px; }
    .role-option:hover { border-color: var(--plv-border-strong); color: var(--plv-navy-text); }
    .role-option.selected { border-color: var(--plv-blue); background: var(--plv-tint); color: var(--plv-blue); }
    .text-btn { background: none; border: 0; color: var(--plv-blue); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; padding: 4px; }
    .center { text-align: center; }
    .small { font-size: 14px; }
    @media (max-width: 400px) { .role-option span { font-size: 12px; } }
  `],
  template: `
  <app-header title="Sign in"></app-header>
  <ion-content>
    <div class="page-wrap">
      <section class="page narrow login-page">
        <div class="login-brand">
          <img src="assets/icon/sccured-128.png" alt="" />
          <div>
            <p class="eyebrow">PLV University Library</p>
            <h1>Welcome to SCcured</h1>
            <p class="muted">Sign in to reserve library duty, record attendance or manage service records.</p>
          </div>
        </div>

        @if (selectedRole() === 'admin' && needsClaim()) {
          <form class="card" [formGroup]="claimForm" (ngSubmit)="claimAdmin()">
            <div class="card-head">
              <div>
                <h2><ion-icon name="shield-checkmark-outline" aria-hidden="true"></ion-icon>Set up administrator password</h2>
                <p class="muted">No administrator password is configured yet. Create one to secure admin access.</p>
              </div>
            </div>
            <div class="form-group">
              <label for="claim-password">New admin password</label>
              <input id="claim-password" formControlName="claimPassword" class="field" type="password"
                     placeholder="At least 6 characters" autocomplete="new-password" />
              <p class="hint">Use at least 6 characters. You will use this to sign in as Admin.</p>
            </div>
            @if (error()) {
              <div class="alert error" role="alert"><ion-icon name="alert-circle-outline"></ion-icon><div>{{ error() }}</div></div>
            }
            <ion-button type="submit" expand="block" [disabled]="claimForm.controls.claimPassword.value.trim().length < 6 || isSigningIn()">
              {{ isSigningIn() ? 'Saving…' : 'Set password & continue' }}
            </ion-button>
            <button type="button" class="text-btn" (click)="setRole('student')">Not an admin? Sign in as Student or Officer</button>
          </form>
        } @else {
          <form class="card" [formGroup]="loginForm" (ngSubmit)="signIn()">
            <fieldset class="role-picker">
              <legend class="field-label">I am signing in as</legend>
              <div class="role-options">
                @for (r of roles; track r.value) {
                  <button type="button" class="role-option" [class.selected]="selectedRole() === r.value"
                          [attr.aria-pressed]="selectedRole() === r.value" (click)="setRole(r.value)">
                    <ion-icon [name]="r.icon" aria-hidden="true"></ion-icon>
                    <span>{{ r.label }}</span>
                  </button>
                }
              </div>
              <p class="hint">{{ roleHelp }}</p>
            </fieldset>

            <div class="form-group">
              <label for="identity">{{ identityLabel }}</label>
              <input id="identity" formControlName="identity" class="field" [placeholder]="identityPlaceholder"
                     [attr.autocomplete]="selectedRole() === 'admin' ? 'username' : 'off'" />
            </div>

            @if (selectedRole() === 'admin') {
              <div class="form-group">
                <label for="password">Password</label>
                <input id="password" formControlName="password" class="field" type="password" autocomplete="current-password" />
              </div>
            }

            @if (error()) {
              <div class="alert error" role="alert"><ion-icon name="alert-circle-outline"></ion-icon><div>{{ error() }}</div></div>
            }

            <ion-button type="submit" expand="block" [disabled]="!loginForm.controls.identity.value.trim() || isSigningIn()">
              {{ isSigningIn() ? 'Signing in…' : 'Continue as ' + roleName }}
              @if (!isSigningIn()) { <ion-icon slot="end" name="arrow-forward"></ion-icon> }
            </ion-button>

            @if (selectedRole() !== 'student') {
              <div class="divider">or</div>

              <button type="button" class="gsi-material-button" [disabled]="isSigningIn()" (click)="signInGoogle()">
                <div class="gsi-material-button-content-wrapper">
                  <div class="gsi-material-button-icon">
                    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style="display: block; width: 20px; height: 20px;" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                      <path fill="none" d="M0 0h48v48H0z"></path>
                    </svg>
                  </div>
                  <span class="gsi-material-button-contents">Continue with Google</span>
                </div>
              </button>
              <p class="hint center">Google sign-in is restricted to authorized {{ roleName }} accounts and enables Google Sheets reporting.</p>
            }
          </form>
        }

        <p class="muted center small">Students: sign in with your student number to reserve a duty slot.</p>

        @if (nativeApp) {
          <form class="card" [formGroup]="serverForm" (ngSubmit)="saveServerUrl()">
            <div class="form-group">
              <label for="api-server-url">API server URL (Android app)</label>
              <input id="api-server-url" formControlName="apiUrl" class="field" type="url"
                     placeholder="http://192.168.1.244:3000" autocomplete="off" />
              <p class="hint">Emulator default: http://10.0.2.2:3000 · Real phone: http://&lt;PC-IP&gt;:3000 or https://your-api-url</p>
            </div>
            @if (serverSaved()) {
              <div class="alert success" role="status"><ion-icon name="checkmark-circle-outline"></ion-icon><div>{{ serverSaved() }}</div></div>
            }
            <ion-button type="submit" fill="outline" expand="block">Save &amp; connect</ion-button>
          </form>
        }
      </section>
      <app-footer></app-footer>
    </div>
  </ion-content>`,
})
export class LoginPage implements OnInit {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly requestedRole = this.query.get('role');
  /** Page that sent the user here (e.g. /reserve); only same-app paths are honoured. */
  private readonly returnUrl = (() => {
    const u = this.query.get('returnUrl') ?? '';
    return u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/login') ? u : null;
  })();
  private readonly initialRole: Role =
    this.requestedRole === 'admin' || this.requestedRole === 'officer' ? this.requestedRole : 'student';

  selectedRole = signal<Role>(this.initialRole);
  error = signal('');
  isSigningIn = signal(false);
  needsClaim = signal(false);
  nativeApp = isNativeApp();
  serverSaved = signal('');

  serverForm = new FormGroup({
    apiUrl: new FormControl(getConfiguredApiBaseUrl() || (isNativeApp() ? apiUrl('') : ''), { nonNullable: true }),
  });

  loginForm = new FormGroup({
    role: new FormControl<Role>(this.initialRole, { nonNullable: true }),
    identity: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    password: new FormControl('', { nonNullable: true }),
  });

  claimForm = new FormGroup({
    claimPassword: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  async ngOnInit() {
    await this.checkServer();
  }

  async checkServer() {
    this.error.set('');
    try {
      const status = await this.auth.getBootstrapStatus();
      this.needsClaim.set(!status.adminClaimed);
    } catch (err: unknown) {
      this.needsClaim.set(false);
      if (err instanceof Error && err.message) {
        this.error.set(err.message);
      }
    }
  }

  async saveServerUrl() {
    this.serverSaved.set('');
    setConfiguredApiBaseUrl(this.serverForm.controls.apiUrl.value);
    await this.checkServer();
    if (!this.error()) {
      this.serverSaved.set(`Connected to ${apiUrl('')}`);
    }
  }

  readonly roles: { value: Role; label: string; icon: string }[] = [
    { value: 'student', label: 'Student', icon: 'school-outline' },
    { value: 'officer', label: 'Officer in Charge', icon: 'id-card-outline' },
    { value: 'admin', label: 'Admin', icon: 'shield-checkmark-outline' },
  ];

  get roleName() {
    const r = this.selectedRole();
    return r === 'admin' ? 'Admin' : r === 'officer' ? 'Officer in Charge' : 'Student';
  }

  get identityLabel() {
    const r = this.selectedRole();
    return r === 'admin' ? 'Username' : r === 'officer' ? 'Staff ID' : 'Student number';
  }

  get identityPlaceholder() {
    const r = this.selectedRole();
    return r === 'admin' ? 'admin' : r === 'officer' ? 'e.g. officer_01' : 'e.g. 2026-0007';
  }

  get roleHelp() {
    const r = this.selectedRole();
    return r === 'admin'
      ? 'Manage students, duty schedules and printable service records.'
      : r === 'officer'
        ? 'Review today\'s duty schedule and record photo check-ins and check-outs.'
        : 'Reserve library duty and browse student research.';
  }

  setRole(role: Role) {
    this.loginForm.controls.role.setValue(role);
    this.onRoleChange();
  }

  onRoleChange() {
    const nextRole = this.loginForm.controls.role.value;
    this.selectedRole.set(nextRole);
    this.error.set('');
    if (nextRole !== 'admin') {
      this.loginForm.controls.password.setValue('');
    }
  }

  private routeForRole(r: Role) {
    if (r === 'student' && this.returnUrl) return this.returnUrl;
    return r === 'admin' ? '/admin/students' : r === 'officer' ? '/officer/dashboard' : '/my-duties';
  }

  async signInGoogle() {
    const role = this.selectedRole();
    if (role === 'student' || this.isSigningIn()) return;
    this.isSigningIn.set(true);
    this.error.set('');
    try {
      const res = await this.auth.signInWithGoogle(role);
      if (!res.ok) {
        this.error.set(res.error || 'Google sign-in failed.');
        return;
      }
      await this.router.navigateByUrl(this.routeForRole(res.role ?? role));
    } finally {
      this.isSigningIn.set(false);
    }
  }

  async claimAdmin() {
    const pwd = this.claimForm.controls.claimPassword.value.trim();
    if (pwd.length < 6 || this.isSigningIn()) return;
    this.isSigningIn.set(true);
    this.error.set('');
    try {
      const res = await this.auth.claimAdminPassword(pwd);
      if (!res.ok) {
        this.error.set(res.error || 'Could not claim admin password.');
        return;
      }
      this.needsClaim.set(false);
      await this.router.navigateByUrl('/admin/students');
    } catch {
      this.error.set('Could not reach the authentication server.');
    } finally {
      this.isSigningIn.set(false);
    }
  }

  async signIn() {
    const role = this.loginForm.controls.role.value;
    const identity = this.loginForm.controls.identity.value.trim();
    const password = this.loginForm.controls.password.value;
    this.selectedRole.set(role);
    if (!identity || this.isSigningIn()) return;
    this.isSigningIn.set(true);
    this.error.set('');
    try {
      const res = await this.auth.login(role, identity, password);
      if (!res.ok) {
        this.error.set(res.error || 'Invalid credentials.');
        return;
      }
      await this.router.navigateByUrl(this.routeForRole(role));
    } catch {
      this.error.set('Could not reach the authentication server.');
    } finally {
      this.isSigningIn.set(false);
    }
  }
}
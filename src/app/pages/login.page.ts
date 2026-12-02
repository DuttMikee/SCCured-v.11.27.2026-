import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, Role } from '../auth.service';

@Component({
  selector: 'app-login',
  standalone: false,
  template: `
  <app-header title="Log-in"></app-header>
  <ion-content>
    <section class="page login-page">
      <p class="eyebrow">LIBRARY ADMINISTRATION</p>
      <h1>Library access</h1>

      <div class="card">
        <h2>Google Sign-In</h2>
        <p class="muted">Sign in with your Google account for verified library access and Google Sheets reporting.</p>
        <button type="button" class="gsi-material-button" [disabled]="isSigningIn()" (click)="signInGoogle()">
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
      </div>

      @if (selectedRole() === 'admin' && needsClaim()) {
        <form class="card" [formGroup]="claimForm" (ngSubmit)="claimAdmin()">
          <h2>Set up administrator password</h2>
          <p class="muted">No administrator password is configured yet. Create one to secure admin access.</p>
          <label for="claim-password">New admin password</label>
          <input
            id="claim-password"
            formControlName="claimPassword"
            class="field"
            type="password"
            placeholder="At least 6 characters"
            autocomplete="new-password"
          />
          @if (error()) { <p role="alert">{{ error() }}</p> }
          <ion-button type="submit" [disabled]="claimForm.controls.claimPassword.value.trim().length < 6 || isSigningIn()">
            Set admin password &amp; continue
          </ion-button>
        </form>
      } @else {
        <form class="card" [formGroup]="loginForm" (ngSubmit)="signIn()">
          <h2>{{ selectedRole() === 'admin' ? 'Admin' : selectedRole() === 'officer' ? 'Officer in Charge' : 'Student' }} access</h2>
          <label for="role">Role</label>
          <select id="role" formControlName="role" class="field" (change)="onRoleChange()">
            <option value="admin">Admin</option>
            <option value="student">Student</option>
            <option value="officer">Officer in Charge</option>
          </select>
          <label for="identity">{{ selectedRole() === 'admin' ? 'Username' : selectedRole() === 'officer' ? 'Staff ID' : 'Student number' }}</label>
          <input id="identity" formControlName="identity" class="field" placeholder="Enter your ID" />
          @if (selectedRole() === 'admin') {
            <label for="password">Password</label>
            <input id="password" formControlName="password" class="field" type="password" autocomplete="current-password" />
          }
          @if (error()) { <p role="alert">{{ error() }}</p> }
          <p class="muted">{{ selectedRole() === 'officer' ? 'Review library duty schedules and record student attendance.' : 'Reserve library duty and browse student research.' }}</p>
          <ion-button type="submit" [disabled]="!loginForm.controls.identity.value.trim() || isSigningIn()">
            Continue as {{ selectedRole() === 'admin' ? 'Admin' : selectedRole() === 'officer' ? 'Officer in Charge' : 'Student' }}
          </ion-button>
        </form>
      }
    </section>
    <app-footer></app-footer>
  </ion-content>`,
})
export class LoginPage implements OnInit {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly requestedRole = inject(ActivatedRoute).snapshot.queryParamMap.get('role');
  private readonly initialRole: Role =
    this.requestedRole === 'admin' || this.requestedRole === 'officer' ? this.requestedRole : 'student';

  selectedRole = signal<Role>(this.initialRole);
  error = signal('');
  isSigningIn = signal(false);
  needsClaim = signal(false);

  loginForm = new FormGroup({
    role: new FormControl<Role>(this.initialRole, { nonNullable: true }),
    identity: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    password: new FormControl('', { nonNullable: true }),
  });

  claimForm = new FormGroup({
    claimPassword: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  async ngOnInit() {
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

  onRoleChange() {
    const nextRole = this.loginForm.controls.role.value;
    this.selectedRole.set(nextRole);
    this.error.set('');
    if (nextRole !== 'admin') {
      this.loginForm.controls.password.setValue('');
    }
  }

  private routeForRole(r: Role) {
    return r === 'admin' ? '/admin/students' : r === 'officer' ? '/officer/dashboard' : '/home';
  }

  async signInGoogle() {
    if (this.isSigningIn()) return;
    this.isSigningIn.set(true);
    this.error.set('');
    try {
      const res = await this.auth.signInWithGoogle();
      if (!res.ok) {
        this.error.set(res.error || 'Google sign-in failed.');
        return;
      }
      await this.router.navigateByUrl(this.routeForRole(res.role ?? 'student'));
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
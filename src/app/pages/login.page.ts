import { Component, OnInit, inject, signal } from '@angular/core';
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

      @if (role === 'admin' && needsClaim()) {
        <form class="card" (ngSubmit)="claimAdmin()">
          <h2>Set up administrator password</h2>
          <p class="muted">No administrator password is configured yet. Create one to secure admin access.</p>
          <label for="claim-password">New admin password</label>
          <input
            id="claim-password"
            name="claimPassword"
            class="field"
            type="password"
            [(ngModel)]="claimPassword"
            placeholder="At least 6 characters"
            autocomplete="new-password"
          />
          @if (error()) { <p role="alert">{{ error() }}</p> }
          <ion-button type="submit" [disabled]="claimPassword.trim().length < 6 || isSigningIn()">
            Set admin password &amp; continue
          </ion-button>
        </form>
      } @else {
        <form class="card" (ngSubmit)="signIn()">
          <h2>{{ role === 'admin' ? 'Admin' : role === 'officer' ? 'Officer in Charge' : 'Student' }} access</h2>
          <label for="role">Role</label>
          <select id="role" name="role" class="field" [(ngModel)]="role" (ngModelChange)="onRoleChange()">
            <option value="admin">Admin</option>
            <option value="student">Student</option>
            <option value="officer">Officer in Charge</option>
          </select>
          <label for="identity">{{ role === 'admin' ? 'Username' : role === 'officer' ? 'Staff ID' : 'Student number' }}</label>
          <input id="identity" name="identity" class="field" [(ngModel)]="identity" placeholder="Enter your ID" />
          @if (role === 'admin') {
            <label for="password">Password</label>
            <input id="password" name="password" class="field" type="password" [(ngModel)]="password" autocomplete="current-password" />
          }
          @if (error()) { <p role="alert">{{ error() }}</p> }
          <p class="muted">{{ role === 'officer' ? 'Review library duty schedules and record student attendance.' : 'Reserve library duty and browse student research.' }}</p>
          <ion-button type="submit" [disabled]="!identity.trim() || isSigningIn()">
            Continue as {{ role === 'admin' ? 'Admin' : role === 'officer' ? 'Officer in Charge' : 'Student' }}
          </ion-button>
        </form>
      }
    </section>
    <app-footer></app-footer>
  </ion-content>`,
})
export class LoginPage implements OnInit {
  router = inject(Router);
  auth = inject(AuthService);
  requestedRole = inject(ActivatedRoute).snapshot.queryParamMap.get('role');
  role: Role = this.requestedRole === 'admin' || this.requestedRole === 'officer' ? this.requestedRole : 'student';
  password = '';
  claimPassword = '';
  identity = '';
  error = signal('');
  isSigningIn = signal(false);
  needsClaim = signal(false);

  async ngOnInit() {
    try {
      const status = await this.auth.getBootstrapStatus();
      this.needsClaim.set(!status.adminClaimed);
    } catch {
      this.needsClaim.set(false);
    }
  }

  onRoleChange() {
    this.error.set('');
    if (this.role !== 'admin') this.password = '';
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
    if (this.claimPassword.trim().length < 6 || this.isSigningIn()) return;
    this.isSigningIn.set(true);
    this.error.set('');
    try {
      const res = await this.auth.claimAdminPassword(this.claimPassword.trim());
      if (!res.ok) {
        this.error.set(res.error || 'Could not claim admin password.');
        return;
      }
      this.needsClaim.set(false);
      await this.router.navigateByUrl('/admin/students');
    } finally {
      this.isSigningIn.set(false);
    }
  }

  async signIn() {
    if (!this.identity.trim() || this.isSigningIn()) return;
    this.isSigningIn.set(true);
    this.error.set('');
    try {
      const res = await this.auth.login(this.role, this.identity, this.password);
      if (!res.ok) {
        this.error.set(res.error || 'Invalid credentials.');
        return;
      }
      await this.router.navigateByUrl(this.routeForRole(this.role));
    } finally {
      this.isSigningIn.set(false);
    }
  }
}
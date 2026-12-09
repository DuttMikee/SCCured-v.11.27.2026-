import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { apiUrl, isNativeApp } from './api-url';
import { auth, googleAuthProvider } from './firebase';

export type Role = 'student' | 'officer' | 'admin';

export interface StudentProfile {
  id: string;
  studentNumber: string;
  name: string;
  section: string;
}

export interface StudentDuty {
  id: string;
  date: string;
  in: string | null;
  out: string | null;
  hours: number;
}

export interface SessionState {
  id: string;
  role: Role;
  userId?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly session = signal<SessionState | null>(null);
  /** The signed-in student's own record (null for staff or when not found). */
  readonly profile = signal<StudentProfile | null>(null);
  readonly myDuties = signal<StudentDuty[]>([]);
  readonly isStudent = () => this.session()?.role === 'student';
  private readonly tokenSignal = signal<string | null>(null);
  private readonly googleAccessTokenSignal = signal<string | null>(null);

  readonly isAdmin = () => this.session()?.role === 'admin';
  readonly isOfficer = () => this.session()?.role === 'officer';
  readonly hasGoogleSheetsAccess = () => Boolean(this.googleAccessTokenSignal());

  constructor() {
    if (typeof window !== 'undefined') {
      onAuthStateChanged(auth, (user) => {
        if (!user) {
          this.googleAccessTokenSignal.set(null);
        }
      });
    }
  }

  getToken(): string | null {
    return this.tokenSignal();
  }

  getGoogleAccessToken(): string | null {
    return this.googleAccessTokenSignal();
  }

  authHeaders(): Record<string, string> {
    const token = this.tokenSignal();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  signInDemo(id: string, role: Exclude<Role, 'admin'>) {
    if (id.trim()) {
      this.session.set({ id: id.trim(), role });
    }
  }

  private unreachableError(): string {
    return isNativeApp()
      ? `Can't reach the SCcured API server at ${apiUrl('')}. Start "npm run api" on your server and set its address below.`
      : 'Can\'t reach the SCcured server. Make sure "npm run dev:live" is running, then try again.';
  }

  private async readErrorMessage(res: Response, fallback: string): Promise<string> {
    if (res.status === 404) {
      return isNativeApp()
        ? `The SCcured API was not found at ${apiUrl('')}. Check the API server address below.`
        : 'The SCcured server isn\'t running. In the project folder run "npm run dev:live", then open http://localhost:4200.';
    }
    const data = await res.json().catch(() => null);
    if (data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string') {
      return (data as { error: string }).error;
    }
    // No JSON error body: the dev server answered for an API server that is not running or crashed.
    if (res.status >= 500 || data === null) {
      return isNativeApp()
        ? `The SCcured API server at ${apiUrl('')} is not responding.`
        : 'The SCcured API server is not responding. Start it with "npm run api" (or use "npm run dev:live") and check that terminal for errors.';
    }
    return fallback;
  }

  async getBootstrapStatus(): Promise<{ adminClaimed: boolean; usesEnvPasscode: boolean }> {
    try {
      const res = await fetch(apiUrl('/api/auth/bootstrap'));
      if (!res.ok) {
        throw new Error(await this.readErrorMessage(res, 'Unable to check admin setup status.'));
      }
      return res.json();
    } catch (err: unknown) {
      if (err instanceof TypeError) {
        throw new Error(this.unreachableError());
      }
      throw err;
    }
  }

  async claimAdminPassword(password: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(apiUrl('/api/auth/claim-admin'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        return { ok: false, error: await this.readErrorMessage(res, 'Could not set admin password.') };
      }
      const data = await res.json();
      this.tokenSignal.set(data.token);
      this.session.set({ id: data.user.username, role: data.user.role, userId: data.user.userId });
      return { ok: true };
    } catch {
      return { ok: false, error: this.unreachableError() };
    }
  }

  async login(
    role: Role,
    identity: string,
    password = ''
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, identity, password }),
      });
      if (!res.ok) {
        return { ok: false, error: await this.readErrorMessage(res, 'Invalid credentials.') };
      }
      const data = await res.json();
      this.tokenSignal.set(data.token);
      this.session.set({ id: data.user.username, role: data.user.role, userId: data.user.userId });
      if (data.user.role === 'student') await this.loadMyRecords();
      return { ok: true };
    } catch {
      return { ok: false, error: this.unreachableError() };
    }
  }

  /** Loads the signed-in student's own record and duty history. */
  async loadMyRecords(): Promise<void> {
    if (!this.isStudent() || !this.tokenSignal()) return;
    try {
      const res = await fetch(apiUrl('/api/me'), { headers: this.authHeaders() });
      if (!res.ok) return;
      const data = (await res.json()) as { student: StudentProfile | null; duties: StudentDuty[] };
      this.profile.set(data.student);
      this.myDuties.set(data.duties ?? []);
    } catch {
      // Keep the session; the pages show the details form instead.
    }
  }

  async signInWithGoogle(role: Role = 'officer'): Promise<{ ok: boolean; role?: Role; error?: string }> {
    if (role === 'student') {
      return {
        ok: false,
        error: 'Google sign-in is disabled for students. Sign in with your student number.',
      };
    }
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      const idToken = await cred.user.getIdToken();
      const res = await fetch(apiUrl('/api/auth/firebase'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        await firebaseSignOut(auth).catch(() => {});
        return {
          ok: false,
          error: await this.readErrorMessage(res, 'Google sign-in verification failed.'),
        };
      }
      const data = await res.json();
      this.tokenSignal.set(idToken);
      this.googleAccessTokenSignal.set(oauthCred?.accessToken ?? null);
      this.session.set({
        id: data.user.username,
        role: data.user.role,
        userId: data.user.userId,
      });
      return { ok: true, role: data.user.role };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (isNativeApp() && (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')) {
        return {
          ok: false,
          error: 'Google sign-in popup is blocked in the Android WebView. Sign in with your Staff ID or Admin password instead.',
        };
      }
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled or failed.';
      return { ok: false, error: msg };
    }
  }

  async connectGoogleSheets(): Promise<{ ok: boolean; error?: string }> {
    const currentRole = this.session()?.role;
    if (currentRole !== 'admin' && currentRole !== 'officer') {
      return { ok: false, error: 'Google Sheets access is restricted to authorized staff.' };
    }
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      if (!oauthCred?.accessToken) {
        return { ok: false, error: 'Google Sheets permission was not granted.' };
      }
      const idToken = await cred.user.getIdToken();
      const res = await fetch(apiUrl('/api/auth/firebase'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: currentRole }),
      });
      if (!res.ok) {
        await firebaseSignOut(auth).catch(() => {});
        return {
          ok: false,
          error: await this.readErrorMessage(res, 'This Google account is not authorized for Google Sheets access.'),
        };
      }
      this.googleAccessTokenSignal.set(oauthCred.accessToken);
      return { ok: true };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (isNativeApp() && (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')) {
        return {
          ok: false,
          error: 'Google sign-in popup is blocked in the Android WebView. Sign in with your Staff ID or Admin password instead.',
        };
      }
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled or failed.';
      return { ok: false, error: msg };
    }
  }

  signOut() {
    this.profile.set(null);
    this.myDuties.set([]);
    this.tokenSignal.set(null);
    this.googleAccessTokenSignal.set(null);
    this.session.set(null);
    firebaseSignOut(auth).catch(() => {});
  }
}

/** Student-only pages; signed-out visitors sign in first and come back afterwards. */
export const studentGuard: CanActivateFn = (_route, state) =>
  inject(AuthService).isStudent() ||
  inject(Router).createUrlTree(['/login'], { queryParams: { role: 'student', returnUrl: state.url } });

export const officerGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  return (
    authService.isOfficer() ||
    inject(Router).createUrlTree(['/login'], { queryParams: { role: 'officer' } })
  );
};

export const adminGuard: CanActivateFn = () =>
  inject(AuthService).isAdmin() ||
  inject(Router).createUrlTree(['/login'], { queryParams: { role: 'admin' } });

export const officerOrAdminGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  return (
    authService.isAdmin() ||
    authService.isOfficer() ||
    inject(Router).createUrlTree(['/login'], { queryParams: { role: 'admin' } })
  );
};

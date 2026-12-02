import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from './firebase';

export type Role = 'student' | 'officer' | 'admin';

export interface SessionState {
  id: string;
  role: Role;
  userId?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly session = signal<SessionState | null>(null);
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

  private async readErrorMessage(res: Response, fallback: string): Promise<string> {
    if (res.status === 404) {
      return 'Authentication API not found. Start the full app locally with "npm run dev" or "npm start".';
    }
    const data = await res.json().catch(() => null);
    if (data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string') {
      return (data as { error: string }).error;
    }
    return fallback;
  }

  async getBootstrapStatus(): Promise<{ adminClaimed: boolean; usesEnvPasscode: boolean }> {
    const res = await fetch('/api/auth/bootstrap');
    if (!res.ok) {
      throw new Error(await this.readErrorMessage(res, 'Unable to check admin setup status.'));
    }
    return res.json();
  }

  async claimAdminPassword(password: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch('/api/auth/claim-admin', {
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
      return { ok: false, error: 'Unable to reach the authentication server.' };
    }
  }

  async login(
    role: Role,
    identity: string,
    password = ''
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch('/api/auth/login', {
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
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to reach the authentication server.' };
    }
  }

  async signInWithGoogle(): Promise<{ ok: boolean; role?: Role; error?: string }> {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      const idToken = await cred.user.getIdToken();
      const res = await fetch('/api/auth/firebase', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!res.ok) {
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
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled or failed.';
      return { ok: false, error: msg };
    }
  }

  async connectGoogleSheets(): Promise<{ ok: boolean; error?: string }> {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
      if (!oauthCred?.accessToken) {
        return { ok: false, error: 'Google Sheets permission was not granted.' };
      }
      this.googleAccessTokenSignal.set(oauthCred.accessToken);
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled or failed.';
      return { ok: false, error: msg };
    }
  }

  signOut() {
    this.tokenSignal.set(null);
    this.googleAccessTokenSignal.set(null);
    this.session.set(null);
    firebaseSignOut(auth).catch(() => {});
  }
}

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

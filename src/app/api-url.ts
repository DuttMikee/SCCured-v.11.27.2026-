import { Capacitor } from '@capacitor/core';
import { environment } from '../environments/environment';

const STORAGE_KEY = 'sccured_api_url';

export function normalizeApiBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getConfiguredApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && saved.trim()) return normalizeApiBaseUrl(saved);
    } catch {
      // Ignore storage failures in restricted contexts.
    }
  }
  const envUrl = (environment as { apiUrl?: string }).apiUrl;
  return envUrl ? normalizeApiBaseUrl(envUrl) : '';
}

export function setConfiguredApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = normalizeApiBaseUrl(url);
    if (clean) window.localStorage.setItem(STORAGE_KEY, clean);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function apiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = getConfiguredApiBaseUrl();
  if (base) return `${base}${cleanPath}`;
  if (isNativeApp()) {
    // Default Android Emulator host loopback when no custom server URL is set.
    return `http://10.0.2.2:3000${cleanPath}`;
  }
  return cleanPath;
}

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

function getSavedApiBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved && saved.trim() ? normalizeApiBaseUrl(saved) : '';
  } catch {
    return '';
  }
}

export function getConfiguredApiBaseUrl(): string {
  const saved = getSavedApiBaseUrl();
  if (saved) return saved;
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
  const saved = getSavedApiBaseUrl();
  if (saved) return `${saved}${cleanPath}`;
  if (isNativeApp()) {
    const envUrl = getConfiguredApiBaseUrl();
    return `${envUrl || 'http://10.0.2.2:3000'}${cleanPath}`;
  }
  return cleanPath;
}

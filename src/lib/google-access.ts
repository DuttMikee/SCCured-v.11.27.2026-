export type StaffRole = 'admin' | 'officer';

const DEFAULT_ADMIN_EMAILS = [
  'jmromanillos34@gmail.com',
  'francescamargaretteguial@gmail.com',
];

const DEFAULT_OFFICER_EMAILS = [
  'agustinesimpao@gmail.com',
];

export function parseAllowedEmails(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.includes('@'))
  );
}

export function resolveAllowedGoogleRole(
  email: string | undefined,
  env: Record<string, string | undefined> = process.env
): StaffRole | null {
  const cleanEmail = (email ?? '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) return null;

  const adminRaw = env['ADMIN_EMAIL'];
  const adminEmails =
    adminRaw === undefined || adminRaw.trim().toLowerCase() === 'admin'
      ? new Set(DEFAULT_ADMIN_EMAILS)
      : parseAllowedEmails(adminRaw);
  if (adminEmails.has(cleanEmail)) return 'admin';

  const officerRaw = env['OFFICER_EMAILS'];
  const officerEmails =
    officerRaw === undefined
      ? new Set(DEFAULT_OFFICER_EMAILS)
      : parseAllowedEmails(officerRaw);
  if (officerEmails.has(cleanEmail)) return 'officer';

  return null;
}

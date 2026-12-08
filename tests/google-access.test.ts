import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenGoogleError, getOrCreateFirebaseUser } from '../src/db/queries.ts';
import { resolveAllowedGoogleRole } from '../src/lib/google-access.ts';

test('resolveAllowedGoogleRole restricts admin and officer Google access to configured emails', () => {
  assert.equal(resolveAllowedGoogleRole('jmromanillos34@gmail.com', {}), 'admin');
  assert.equal(resolveAllowedGoogleRole('  FRANCESCAMARGARETTEGUIAL@GMAIL.COM ', {}), 'admin');
  assert.equal(resolveAllowedGoogleRole('agustinesimpao@gmail.com', {}), 'officer');

  // Legacy placeholder ADMIN_EMAIL=admin still falls back safely without granting 'admin'
  assert.equal(resolveAllowedGoogleRole('admin', { ADMIN_EMAIL: 'admin' }), null);
  assert.equal(resolveAllowedGoogleRole('jmromanillos34@gmail.com', { ADMIN_EMAIL: 'admin' }), 'admin');

  // Unauthorized accounts are rejected
  assert.equal(resolveAllowedGoogleRole('damndolla34@gmail.com', {}), null);
  assert.equal(resolveAllowedGoogleRole('student@plv.edu.ph', {}), null);
  assert.equal(resolveAllowedGoogleRole('', {}), null);
  assert.equal(resolveAllowedGoogleRole(undefined, {}), null);
});

test('getOrCreateFirebaseUser blocks students, unauthorized Google users, and role mismatches', async () => {
  await assert.rejects(
    () => getOrCreateFirebaseUser('uid-1', 'agustinesimpao@gmail.com', 'student'),
    (err: unknown) => err instanceof ForbiddenGoogleError && err.status === 403
  );

  await assert.rejects(
    () => getOrCreateFirebaseUser('uid-2', 'random.student@gmail.com', 'officer'),
    (err: unknown) => err instanceof ForbiddenGoogleError && err.status === 403
  );

  await assert.rejects(
    () => getOrCreateFirebaseUser('uid-3', 'agustinesimpao@gmail.com', 'admin'),
    (err: unknown) => err instanceof ForbiddenGoogleError && err.status === 403
  );

  await assert.rejects(
    () => getOrCreateFirebaseUser('uid-4', 'jmromanillos34@gmail.com', 'officer'),
    (err: unknown) => err instanceof ForbiddenGoogleError && err.status === 403
  );
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionToken } from '../src/middleware/auth.ts';

test('createSessionToken produces verifiable signed payload', () => {
  const token = createSessionToken({
    userId: '11111111-1111-1111-1111-111111111111',
    username: 'admin',
    role: 'admin',
  });
  const parts = token.split('.');
  assert.equal(parts.length, 2);
  const decoded = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  assert.equal(decoded.username, 'admin');
  assert.equal(decoded.role, 'admin');
  assert.ok(decoded.exp > Date.now());
});

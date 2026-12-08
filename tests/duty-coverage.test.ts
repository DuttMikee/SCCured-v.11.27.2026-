import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTomorrowCoverageAlert } from '../src/app/duty-coverage.ts';
import { isClosedDayKey } from '../src/db/queries.ts';

test('isClosedDayKey allows Monday through Saturday and closes only Sunday', () => {
  // 2026-12-07 is Monday .. 2026-12-12 is Saturday, 2026-12-13 is Sunday
  assert.equal(isClosedDayKey('2026-12-07'), false);
  assert.equal(isClosedDayKey('2026-12-12'), false); // Saturday is open
  assert.equal(isClosedDayKey('2026-12-13'), true);  // Sunday is closed
  assert.equal(isClosedDayKey('invalid'), true);
});

test('buildTomorrowCoverageAlert flags 0 students and insufficient (<5) students, including Saturday', () => {
  // Friday 2026-12-11 -> tomorrow is Saturday 2026-12-12
  const friday = new Date(2026, 11, 11);

  const noneAlert = buildTomorrowCoverageAlert(() => 0, 5, friday);
  assert.ok(noneAlert);
  assert.equal(noneAlert.dateKey, '2026-12-12');
  assert.equal(noneAlert.status, 'none');
  assert.equal(noneAlert.isNextOpenDay, false);
  assert.equal(noneAlert.shortfall, 5);

  const lowAlert = buildTomorrowCoverageAlert(() => 2, 5, friday);
  assert.ok(lowAlert);
  assert.equal(lowAlert.dateKey, '2026-12-12');
  assert.equal(lowAlert.status, 'insufficient');
  assert.equal(lowAlert.booked, 2);
  assert.equal(lowAlert.shortfall, 3);

  const fullAlert = buildTomorrowCoverageAlert(() => 5, 5, friday);
  assert.equal(fullAlert, null);
});

test('buildTomorrowCoverageAlert checks Monday when today is Saturday', () => {
  // Saturday 2026-12-12 -> tomorrow is Sunday (closed), so checks Monday 2026-12-14
  const saturday = new Date(2026, 11, 12);
  const mondayAlert = buildTomorrowCoverageAlert((key) => (key === '2026-12-14' ? 1 : 0), 5, saturday);
  assert.ok(mondayAlert);
  assert.equal(mondayAlert.dateKey, '2026-12-14');
  assert.equal(mondayAlert.isNextOpenDay, true);
  assert.equal(mondayAlert.status, 'insufficient');
  assert.equal(mondayAlert.booked, 1);
  assert.equal(mondayAlert.shortfall, 4);
});

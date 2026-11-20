import assert from 'node:assert/strict';
import test from 'node:test';
import { FREE_LAUNCH_PRESETS, freeLaunchExpiry, freeLaunchStatus, validateFreeLaunchInput } from '../../src/lib/billing/free-launch.mjs';

test('Free Launch supports the requested presets and custom bounded duration', () => {
  assert.deepEqual(FREE_LAUNCH_PRESETS, [7, 14, 30, 60]);
  assert.equal(freeLaunchExpiry('2026-11-20T12:00:00.000Z', 30), '2026-12-20T12:00:00.000Z');
  assert.equal(freeLaunchExpiry('2026-11-20T12:00:00.000Z', 365), '2027-11-20T12:00:00.000Z');
  assert.equal(freeLaunchExpiry('2026-11-20T12:00:00.000Z', 0), null);
  assert.equal(freeLaunchExpiry('not-a-date', 30), null);
});

test('campaign duration edits stay anchored to the saved start date', () => {
  const start = '2026-11-01T10:30:00+05:30';
  assert.equal(freeLaunchExpiry(start, 30), '2026-12-01T05:00:00.000Z');
  assert.equal(freeLaunchExpiry(start, 45), '2026-12-16T05:00:00.000Z');
});

test('Free Launch status is computed from server time and never trusts client status', () => {
  const campaign = { enabled: true, starts_at: '2026-11-20T00:00:00.000Z', expires_at: '2026-12-20T00:00:00.000Z' };
  assert.equal(freeLaunchStatus(campaign, Date.parse('2026-11-19T23:59:59.000Z')), 'Scheduled');
  assert.equal(freeLaunchStatus(campaign, Date.parse('2026-11-20T00:00:00.000Z')), 'Active');
  assert.equal(freeLaunchStatus(campaign, Date.parse('2026-12-20T00:00:00.000Z')), 'Expired');
  assert.equal(freeLaunchStatus({ ...campaign, enabled: false }, Date.parse('2026-11-21')), 'Disabled');
});

test('only valid admin campaign configuration is accepted; activation requires a start', () => {
  assert.equal(validateFreeLaunchInput({ title: 'LOCKD.IN Free Launch', description: '', startsAt: null,
    durationDays: 30, enabled: false }).enabled, false);
  assert.equal(validateFreeLaunchInput({ title: 'LOCKD.IN Free Launch', description: '', startsAt: null,
    durationDays: 30, enabled: true }), null);
  assert.equal(validateFreeLaunchInput({ title: ' ', description: '', startsAt: '2026-11-20T00:00:00Z',
    durationDays: 30, enabled: true }), null);
  assert.equal(validateFreeLaunchInput({ title: 'Launch', description: '', startsAt: '2026-11-20T00:00:00Z',
    durationDays: 366, enabled: true }), null);
  assert.equal(validateFreeLaunchInput({ title: 'Launch', description: '', startsAt: '2026-11-20',
    durationDays: 30, enabled: true }), null);
  assert.equal(validateFreeLaunchInput({ title: 'Launch', description: '', startsAt: '2026-11-20T00:00:00',
    durationDays: 30, enabled: true }), null);
});

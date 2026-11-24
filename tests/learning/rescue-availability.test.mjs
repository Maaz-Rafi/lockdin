import assert from 'node:assert/strict';
import test from 'node:test';
import { rescuePortalStatus } from '../../src/lib/rescue/availability.mjs';

const now = Date.parse('2026-11-24T12:00:00.000Z');
const settings = {
  enabled: true,
  override: 'schedule',
  opens_at: '2026-11-24T10:00:00.000Z',
  closes_at: '2026-11-24T14:00:00.000Z',
};

test('portal requires an enabled, valid dated window', () => {
  assert.equal(rescuePortalStatus(null, [], now), 'Disabled');
  assert.equal(rescuePortalStatus({ ...settings, enabled: false }, [], now), 'Disabled');
  assert.equal(rescuePortalStatus({ ...settings, opens_at: null }, [], now), 'Needs dated schedule');
  assert.equal(rescuePortalStatus({ ...settings, closes_at: settings.opens_at }, [], now), 'Needs dated schedule');
  assert.equal(rescuePortalStatus({ ...settings, opens_at: '2026-11-24T13:00:00.000Z' }, [], now), 'Scheduled');
  assert.equal(rescuePortalStatus({ ...settings, closes_at: '2026-11-24T11:00:00.000Z' }, [], now), 'Closed');
});

test('an active global window is not labeled open without an eligible published subject', () => {
  assert.equal(rescuePortalStatus(settings, [], now), 'No eligible published subject content');
  assert.equal(rescuePortalStatus(settings, [{ enabled: false, published: {} }], now), 'No eligible published subject content');
  assert.equal(rescuePortalStatus(settings, [{ enabled: true, published: null }], now), 'No eligible published subject content');
  assert.equal(rescuePortalStatus(settings, [{ enabled: true, published: {}, opens_at: '2026-11-24T13:00:00.000Z' }], now), 'No eligible published subject content');
  assert.equal(rescuePortalStatus(settings, [{ enabled: true, published: {}, closes_at: '2026-11-24T11:00:00.000Z' }], now), 'No eligible published subject content');
  assert.equal(rescuePortalStatus(settings, [{ enabled: true, published: {} }], now), 'Open');
});

test('legacy permanent-open state is surfaced for administrator correction', () => {
  assert.equal(rescuePortalStatus({ enabled: true, override: 'open' }, [], now), 'Legacy open override · action required');
});

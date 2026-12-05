import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activeEntitlement,
  canPreview,
  examCountdown,
  extractionRequest,
  hasLongCopy,
} from '../../src/lib/learning/policy.mjs';
test('entitlements are time-bounded and revocable, not implied by approval', () => {
  const now = Date.parse('2026-11-10T00:00:00Z'),
    grant = {
      starts_at: '2026-11-09T00:00:00Z',
      expires_at: '2026-11-11T00:00:00Z',
      revoked_at: null,
    };
  assert.equal(activeEntitlement(grant, now), true);
  assert.equal(activeEntitlement(null, now), false);
  assert.equal(
    activeEntitlement({ ...grant, revoked_at: '2026-11-09T01:00:00Z' }, now),
    false,
  );
  assert.equal(
    activeEntitlement({ ...grant, starts_at: '2026-11-12T00:00:00Z' }, now),
    false,
  );
  assert.equal(activeEntitlement(grant, Date.parse(grant.expires_at)), false);
  assert.equal(
    activeEntitlement({ ...grant, expires_at: 'broken' }, now),
    false,
  );
});
test('only approved-for-distribution teacher PPTs can be free previews', () => {
  const r = {
    status: 'published',
    preview_enabled: true,
    distribution_approved: true,
    active_version_id: 'version',
    category: 'premium',
    file_kind: 'pdf',
    requires_subscription: true,
  };
  assert.equal(canPreview(r, false), false);
  assert.equal(canPreview(r, true), true);
  assert.equal(
    canPreview(
      {
        ...r,
        category: 'teacher',
        file_kind: 'pptx',
        requires_subscription: false,
      },
      false,
    ),
    true,
  );
  for (const change of [
    { status: 'draft' },
    { preview_enabled: false },
    { distribution_approved: false },
    { active_version_id: null },
  ])
    assert.equal(canPreview({ ...r, ...change }, true), false);
  assert.equal(canPreview(r, true, false), false);
  assert.equal(
    canPreview(
      {
        ...r,
        category: 'teacher',
        file_kind: 'pdf',
        requires_subscription: false,
      },
      false,
    ),
    false,
  );
});
test('date-only exam countdown uses Kolkata dates, not invented start times', () => {
  const event = {
    start_date: '2026-12-07',
    start_time: null,
    end_date: null,
    timezone: 'Asia/Kolkata',
  };
  assert.equal(examCountdown(event, new Date('2026-12-06T18:29:59Z')).days, 1);
  assert.equal(
    examCountdown(event, new Date('2026-12-06T18:30:00Z')).label,
    'Starts today',
  );
  assert.equal(
    examCountdown(event, new Date('2026-12-08T12:00:00Z')).label,
    'Started',
  );
  assert.equal(
    examCountdown(
      { ...event, end_date: '2026-12-08' },
      new Date('2026-12-09T00:00:00Z'),
    ).label,
    'Completed',
  );
  assert.equal(
    examCountdown(
      { ...event, start_time: '09:00:00' },
      new Date('2026-12-07T04:00:00Z'),
    ).label,
    'Started',
  );
  assert.equal(examCountdown(null).days, null);
});
test('bulk-copy requests and long source reproductions are rejected', () => {
  assert.equal(extractionRequest('Please export the document'), true);
  assert.equal(extractionRequest('Reproduce the whole PDF'), true);
  assert.equal(
    extractionRequest('Explain marginal revenue with an example'),
    false,
  );
  assert.equal(
    extractionRequest('Make complete notes covering all slides in the presentation in simple language'),
    false,
  );
  const source = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
  assert.equal(hasLongCopy(source, source), true);
  assert.equal(hasLongCopy('An original short explanation.', source), false);
});

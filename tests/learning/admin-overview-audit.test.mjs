import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildAdminOverview,
  optionalTableQueryState,
  rollingIstWindowStart,
  summarizeQuestionBank,
} from '../../src/lib/admin/overview.mjs';
import {
  filterAndPaginateAudit,
  normalizeAiAudit,
  normalizeFeedbackAudit,
  normalizeHubAudit,
  normalizeLearningAudit,
  normalizeMembershipAudit,
  parseIstDateRange,
} from '../../src/lib/admin/audit.mjs';

test('rollingIstWindowStart aligns to midnight IST (18:30Z previous UTC day)', () => {
  // 2026-11-18 01:00 IST = 2026-11-17T19:30:00.000Z -> today IST is 18 Nov -> 7 rolling days starts 12 Nov 00:00 IST = 11 Nov 18:30Z
  const now = new Date('2026-11-17T19:30:00.000Z');
  assert.equal(rollingIstWindowStart(7, now), '2026-11-11T18:30:00.000Z');

  // 2026-11-17 23:00 IST = 2026-11-17T17:30:00.000Z -> today IST is 17 Nov -> 7 rolling days starts 11 Nov 00:00 IST = 10 Nov 18:30Z
  const beforeMidnightIst = new Date('2026-11-17T17:30:00.000Z');
  assert.equal(rollingIstWindowStart(7, beforeMidnightIst), '2026-11-10T18:30:00.000Z');
});

test('summarizeQuestionBank and buildAdminOverview report exact fixture counts and clean zero states', () => {
  const emptyBank = summarizeQuestionBank({});
  assert.deepEqual(emptyBank, { approved: 0, draft: 0, retired: 0, bySubject: [] });

  const emptyOverview = buildAdminOverview({
    now: new Date('2026-11-18T00:00:00.000Z'),
    students: { approvedTotal: 0, approvedNewInWindow: 0, pendingTotal: 0, restrictedTotal: 0, totalRegistered: 0 },
    battles: { completed: 0, forfeited: 0, activeOrWaiting: 0 },
    questionBank: emptyBank,
    operations: { publishedSubjects: 0, publishedResources: 0, openFeedback: 0, openCommunityReports: 0 },
    providerName: 'openai',
  });
  assert.equal(emptyOverview.students.approvedTotal, 0);
  assert.equal(emptyOverview.battles.completed, 0);
  assert.equal(emptyOverview.questionBank.approved, 0);
  assert.deepEqual(emptyOverview.questionBank.bySubject, []);
  assert.match(emptyOverview.window.label, /Last 7 IST days/);

  const populatedBank = summarizeQuestionBank({
    approved: 4,
    draft: 3,
    retired: 1,
    approvedRows: [
      { subject_id: 'sub-math' },
      { subject_id: 'sub-acc' },
      { subject_id: 'sub-acc' },
      { subject_id: 'sub-acc' },
    ],
    subjects: [
      { id: 'sub-acc', name: 'Financial Accounting', code: 'BBA101' },
      { id: 'sub-math', name: 'Business Mathematics', code: 'BBA102' },
    ],
  });
  assert.equal(populatedBank.approved, 4);
  assert.equal(populatedBank.draft, 3);
  assert.equal(populatedBank.retired, 1);
  assert.deepEqual(populatedBank.bySubject, [
    { subjectId: 'sub-acc', name: 'Financial Accounting', code: 'BBA101', approvedCount: 3 },
    { subjectId: 'sub-math', name: 'Business Mathematics', code: 'BBA102', approvedCount: 1 },
  ]);
});

test('optional admin modules distinguish confirmed missing tables from all other query failures', () => {
  assert.equal(optionalTableQueryState([{ error: null }, { error: null }], 'ranked_battles'), 'available');
  assert.equal(optionalTableQueryState([
    { error: { code: '42P01', message: 'relation "public.ranked_battles" does not exist' } },
  ], 'ranked_battles'), 'missing_table');
  assert.equal(optionalTableQueryState([
    { error: { code: 'PGRST205', message: 'Could not find the table public.battle_bank in the schema cache' } },
    { error: { code: 'PGRST205', message: 'Could not find the table public.battle_bank in the schema cache' } },
  ], 'battle_bank'), 'missing_table');

  assert.equal(optionalTableQueryState([
    { error: { code: 'PGRST205', message: 'Could not find the table public.other_table in the schema cache' } },
  ], 'battle_bank'), 'error');
  assert.equal(optionalTableQueryState([
    { error: { code: 'PGRST204', message: 'Could not find the column public.battle_bank.status' } },
  ], 'battle_bank'), 'error');
  assert.equal(optionalTableQueryState([
    { error: null },
    { error: { code: '42P01', message: 'relation "public.ranked_battles" does not exist' } },
  ], 'ranked_battles'), 'error');
  assert.equal(optionalTableQueryState([], 'ranked_battles'), 'error');
});

test('admin overview preserves missing-module state instead of presenting unavailable data as zero', () => {
  const overview = buildAdminOverview({
    now: new Date('2026-11-18T00:00:00.000Z'),
    students: { approvedTotal: 3, approvedNewInWindow: 1, pendingTotal: 2, restrictedTotal: 0, totalRegistered: 5 },
    battles: { completed: 0, forfeited: 0, activeOrWaiting: 0 },
    questionBank: summarizeQuestionBank({}),
    operations: { publishedSubjects: 4, publishedResources: 8, openFeedback: 0, openCommunityReports: 0 },
    availability: {
      battles: 'missing_table',
      questionBank: 'missing_table',
      feedback: 'missing_table',
      communityReports: 'available',
    },
  });

  assert.equal(overview.students.approvedTotal, 3);
  assert.deepEqual(overview.availability, {
    battles: 'missing_table',
    questionBank: 'missing_table',
    feedback: 'missing_table',
    communityReports: 'available',
  });
  assert.equal(overview.battles.completed, null);
  assert.equal(overview.questionBank.approved, null);
  assert.equal(overview.questionBank.available, false);
  assert.deepEqual(overview.questionBank.bySubject, []);
  assert.equal(overview.operations.openFeedback, null);
  assert.equal(overview.operations.openCommunityReports, 0);
});

test('parseIstDateRange enforces IST boundaries and rejects malformed or inverted ranges', () => {
  const singleDay = parseIstDateRange('2026-11-18', '2026-11-18');
  assert.deepEqual(singleDay, {
    fromIso: '2026-11-17T18:30:00.000Z',
    toExclusiveIso: '2026-11-18T18:30:00.000Z',
  });

  assert.deepEqual(parseIstDateRange(null, null), { fromIso: null, toExclusiveIso: null });
  assert.throws(() => parseIstDateRange('2026-02-30', null), /Invalid start date/);
  assert.throws(() => parseIstDateRange('not-a-date', null), /Invalid start date/);
  assert.throws(() => parseIstDateRange('2026-11-19', '2026-11-18'), /on or before/);
});

test('audit normalizers exclude private notes, responses, and raw gateway settings', () => {
  const learning = normalizeLearningAudit({
    id: 'l-1',
    actor: 'admin@lockdin.test',
    action: 'publish_resource',
    entity_type: 'resources',
    entity_id: 'res-123',
    created_at: '2026-11-18T05:00:00.000Z',
  });
  const membership = normalizeMembershipAudit({
    id: 42,
    actor: 'admin@lockdin.test',
    action: 'plan-publish',
    record_id: 'monthly',
    detail: { name: 'Monthly', months: 1, amount: 12900, enabled: true, secretToken: 'must-not-leak' },
    created_at: '2026-11-18T06:00:00.000Z',
  });
  const ai = normalizeAiAudit({
    id: 'ai-9',
    actor: 'admin@lockdin.test',
    action: 'configuration',
    settings: { apiKey: 'sk-secret-value', pause: false },
    created_at: '2026-11-18T07:00:00.000Z',
  });
  const hub = normalizeHubAudit({
    id: 7,
    actor: 'mod-1',
    action: 'archive_room',
    target: 'room-abc',
    created_at: '2026-11-18T04:00:00.000Z',
  });
  const feedback = normalizeFeedbackAudit({
    id: 'fb-3',
    report_id: 'rep-12345678',
    actor: 'admin@lockdin.test',
    status: 'resolved',
    note: 'Private admin note with student email secret@student.edu',
    response: 'Personal student response text',
    created_at: '2026-11-18T08:00:00.000Z',
  });

  const serialized = JSON.stringify([learning, membership, ai, hub, feedback]);
  assert.ok(!serialized.includes('must-not-leak'));
  assert.ok(!serialized.includes('sk-secret-value'));
  assert.ok(!serialized.includes('secret@student.edu'));
  assert.ok(!serialized.includes('Personal student response text'));

  // Filtering, search, IST date boundaries, ordering, and pagination
  const all = [learning, membership, ai, hub, feedback];
  const sortedPage1 = filterAndPaginateAudit(all, { page: 1, pageSize: 2 });
  assert.equal(sortedPage1.pagination.total, 5);
  assert.equal(sortedPage1.pagination.totalPages, 3);
  assert.equal(sortedPage1.pagination.hasPrev, false);
  assert.equal(sortedPage1.pagination.hasNext, true);
  assert.deepEqual(
    sortedPage1.items.map((item) => item.id),
    ['feedback:fb-3', 'ai:ai-9'],
  );

  const byCategory = filterAndPaginateAudit(all, { category: 'membership', q: 'monthly' });
  assert.equal(byCategory.items.length, 1);
  assert.equal(byCategory.items[0].action, 'plan-publish');
  assert.match(byCategory.items[0].summary, /₹129\.00/);

  const emptySearch = filterAndPaginateAudit(all, { q: 'nonexistent-action-xyz' });
  assert.equal(emptySearch.items.length, 0);
  assert.equal(emptySearch.pagination.total, 0);
});

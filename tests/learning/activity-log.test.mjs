import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  activityToCsv,
  computeActivityAnalytics,
  escapeCsvCell,
  filterActivityMetadata,
  sanitizeActivitySummary,
} from '../../src/lib/learning/activity-analytics.mjs';

test('activity summary redacts PII and secrets and strictly enforces 120-char cap', () => {
  const dirty = 'Contact me at student.name@tapmi.edu.in or +91 98765 43210 with key sk-proj1234567890abcdef andBearer ';
  const sanitized = sanitizeActivitySummary(dirty + 'and explain managerial accounting variance analysis step by step in full detail please');
  assert.equal(sanitized.includes('student.name@tapmi.edu.in'), false);
  assert.equal(sanitized.includes('98765 43210'), false);
  assert.equal(sanitized.includes('sk-proj1234567890abcdef'), false);
  assert.ok(sanitized.includes('[redacted-email]'));
  assert.ok(sanitized.includes('[redacted-phone]'));
  assert.ok(sanitized.includes('[redacted-secret]'));
  assert.ok(sanitized.length <= 120);
});

test('metadata filter strips non-allowlisted keys and nested objects', () => {
  const safe = filterActivityMetadata({
    subjectName: 'Business Mathematics',
    questionCount: 10,
    costEstimated: true,
    rawPrompt: 'should be stripped',
    email: 'leak@tapmi.edu.in',
    nested: { secret: 1 },
  });
  assert.deepEqual(safe, {
    subjectName: 'Business Mathematics',
    questionCount: 10,
    costEstimated: true,
  });
});

test('CSV export neutralizes formula-injection prefixes and escapes quotes', () => {
  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+SUM(A1:A2)'), `'+SUM(A1:A2)`);
  assert.equal(escapeCsvCell('-1+1'), `'-1+1`);
  assert.equal(escapeCsvCell('@evil'), `'@evil`);

  const csv = activityToCsv([
    {
      createdAt: '2026-12-14T10:00:00.000Z',
      studentName: '=1+1',
      studentEmail: 'test@tapmi.edu.in',
      feature: 'ai_study_companion',
      action: 'chat:answer',
      summary: 'Notes on "FIFO" vs LIFO',
      status: 'completed',
      costInr: 0.45,
      durationMs: 820,
    },
  ]);
  assert.ok(csv.includes("'=1+1"));
  assert.ok(csv.includes('"Notes on ""FIFO"" vs LIFO"'));
});

test('computeActivityAnalytics derives real cards, feature ranking, IST peak insights, and explicit unconfigured budget', () => {
  const now = new Date('2026-12-14T16:30:00.000Z'); // 22:00 IST on 14 Dec 2026
  const empty = computeActivityAnalytics([], { now });
  assert.equal(empty.cards.studentsActiveToday, 0);
  assert.equal(empty.cards.budgetConfigured, false);
  assert.equal(empty.cards.budgetLeftInr, null);
  assert.match(empty.insights[0], /No recorded student activity/);

  const populated = computeActivityAnalytics(
    [
      {
        createdAt: '2026-12-14T15:30:00.000Z', // 21:00 IST today
        userId: 'u1',
        studentName: 'Aarav',
        studentEmail: 'aarav@tapmi.edu.in',
        feature: 'ai_study_companion',
        status: 'completed',
        costInr: 1.5,
      },
      {
        createdAt: '2026-12-14T16:00:00.000Z', // 21:30 IST today
        userId: 'u2',
        studentName: 'Diya',
        studentEmail: 'diya@tapmi.edu.in',
        feature: 'ai_study_companion',
        status: 'blocked_limit',
        costInr: 0,
      },
      {
        createdAt: '2026-12-13T16:00:00.000Z', // 21:30 IST yesterday
        userId: 'u1',
        studentName: 'Aarav',
        studentEmail: 'aarav@tapmi.edu.in',
        feature: 'quiz_arena',
        status: 'completed',
        costInr: 0.5,
      },
    ],
    { monthlyBudgetInr: 100, now },
  );

  assert.equal(populated.cards.studentsActiveToday, 2);
  assert.equal(populated.cards.aiQuestionsToday, 2);
  assert.equal(populated.cards.aiSpentTodayEstimatedInr, 1.5);
  assert.equal(populated.cards.budgetConfigured, true);
  assert.equal(populated.cards.budgetLeftInr, 98);
  assert.equal(populated.cards.budgetLeftPct, 98);
  assert.equal(populated.featureRanking[0].feature, 'ai_study_companion');
  assert.equal(populated.featureRanking[0].count, 2);
  assert.equal(populated.topStudents[0].userId, 'u1');
  assert.equal(populated.topStudents[0].requests, 2);
  assert.ok(populated.insights.some((s) => s.includes('AI Study Companion is used more often than Quiz Arena')));
  assert.ok(populated.insights.some((s) => s.includes('1 request reached a daily or plan usage limit')));
});

test('activity_log migration enforces fail-closed RLS and deduplication index', () => {
  const sql = readFileSync('supabase/migrations/20261215000003_activity_log.sql', 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.activity_log/i);
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS activity_log_correlation_uidx/i);
  assert.match(sql, /REVOKE ALL ON public\.activity_log FROM PUBLIC, anon, authenticated/i);
  assert.match(sql, /CREATE POLICY activity_log_no_client_access[\s\S]*USING \(false\)[\s\S]*WITH CHECK \(false\)/i);
});

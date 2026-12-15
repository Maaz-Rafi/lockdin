import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateGuideAgentOutput } from '../../src/lib/guide/agent-cards.mjs';

test('agent output validator rejects forged citations and unauthorized resource/upgrade cards', () => {
  const authorizedIds = new Set(['res-approved-1']);
  const authorizedTitles = new Map([['res-approved-1', 'Session 10 Slides']]);

  const raw = JSON.stringify({
    reply: 'Here is how regression fits in.',
    lockieState: 'talking',
    citations: [
      { resourceId: 'res-approved-1', label: 'Session 10, slide 14', pageNumber: 14 },
      { resourceId: 'res-forged-secret', label: 'Leaked Draft, p. 1', pageNumber: 1 },
    ],
    cards: [
      { type: 'resource', title: 'Authorized slide deck', resourceId: 'res-approved-1', href: '/vault' },
      { type: 'resource', title: 'Forged resource card', resourceId: 'res-forged-secret', href: '/vault' },
      { type: 'upgrade', title: 'Upgrade to LOCKD+', href: '/premium' },
    ],
  });

  const validatedFreeBlocked = validateGuideAgentOutput({
    rawText: raw,
    authorizedResourceIds: authorizedIds,
    authorizedResourceTitles: authorizedTitles,
    allowUpgradeCard: false,
  });

  assert.equal(validatedFreeBlocked.replyText, 'Here is how regression fits in.');
  assert.equal(validatedFreeBlocked.citations.length, 1);
  assert.equal(validatedFreeBlocked.citations[0].resourceId, 'res-approved-1');
  assert.equal(validatedFreeBlocked.cards.length, 1);
  assert.equal(validatedFreeBlocked.cards[0].type, 'resource');

  const validatedUpgradeAllowed = validateGuideAgentOutput({
    rawText: raw,
    authorizedResourceIds: authorizedIds,
    authorizedResourceTitles: authorizedTitles,
    allowUpgradeCard: true,
  });
  assert.equal(validatedUpgradeAllowed.cards.some((c) => c.type === 'upgrade'), true);
});

test('SQL migrations enforce atomic trial/daily lock, strict topic RLS, and activity_log separation', () => {
  const m1 = readFileSync('supabase/migrations/20261216000001_activity_feature_guide_mode.sql', 'utf8');
  assert.match(m1, /ALTER TYPE public\.activity_feature ADD VALUE IF NOT EXISTS 'guide_mode'/i);

  const m2 = readFileSync('supabase/migrations/20261216000002_guide_settings_profile_and_entitlements.sql', 'utf8');
  assert.match(m2, /pg_advisory_xact_lock/i);
  assert.match(m2, /UNIQUE \(user_id, feature_key, request_id\)/i);
  assert.match(m2, /guide_settings[\s\S]*enabled boolean NOT NULL DEFAULT false/i);

  const m3 = readFileSync('supabase/migrations/20261216000003_guide_topic_graph_and_plans.sql', 'utf8');
  assert.match(m3, /CREATE POLICY topic_resources_student_read[\s\S]*status = 'approved'/i);
  assert.match(m3, /CREATE POLICY study_plans_owner_read[\s\S]*user_id = \(SELECT auth\.uid\(\)\)/i);
  assert.match(m3, /CREATE POLICY guide_conversations_owner_read[\s\S]*user_id = \(SELECT auth\.uid\(\)\)/i);
});

test('Guide tools, agent, and admin APIs enforce server allowlists and auth checks', () => {
  const toolsTs = readFileSync('src/lib/guide/tools.ts', 'utf8');
  for (const requiredTool of [
    'get_syllabus',
    'get_exam_calendar',
    'get_progress',
    'search_materials',
    'create_plan',
    'update_plan',
    'open_resource',
    'check_entitlement',
    'log_event',
  ]) {
    assert.ok(toolsTs.includes(`name: '${requiredTool}'`), `Missing required tool ${requiredTool}`);
  }
  assert.match(toolsTs, /ALLOWLISTED_GUIDE_TOOL_NAMES\.has\(toolName\)/);

  const agentTs = readFileSync('src/lib/guide/agent.ts', 'utf8');
  assert.match(agentTs, /MAX_TOOL_ROUNDS = 4/);
  assert.match(agentTs, /OPENAI_GUIDE_MODEL/);
  assert.match(agentTs, /store:\s*false/);
  assert.match(agentTs, /getStudentAIAvailability/);

  const graphAdminRoute = readFileSync('src/app/api/admin/guide/topic-graph/route.ts', 'utf8');
  assert.match(graphAdminRoute, /adminContext\(request\)/);
  assert.match(graphAdminRoute, /status:\s*'draft'/);
});

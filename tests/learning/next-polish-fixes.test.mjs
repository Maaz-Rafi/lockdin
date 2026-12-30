import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

test('Group Battle trigger fix splits room and child triggers and expands avatars to 60', () => {
  const sql = fs.readFileSync(
    path.join(ROOT, 'supabase/migrations/20261223000001_fix_group_battle_signal_and_60_avatars.sql'),
    'utf8',
  );
  assert.match(sql, /FUNCTION lockdin_private\.group_battle_room_signal\(\)[\s\S]*coalesce\(NEW\.id, OLD\.id\)/);
  assert.match(sql, /FUNCTION lockdin_private\.group_battle_child_signal\(\)[\s\S]*coalesce\(NEW\.room_id, OLD\.room_id\)/);
  assert.match(sql, /lockdin-avatar-\(0\[1-9\]\|\[1-5\]\[0-9\]\|60\)/);
  assert.match(sql, /%\s*60/);
});

test('All 60 sliced WebP avatar files exist in public/avatars and old grid sheet is archived', () => {
  for (let i = 1; i <= 60; i += 1) {
    const file = path.join(ROOT, 'public/avatars', `lockdin-avatar-${String(i).padStart(2, '0')}.webp`);
    assert.equal(fs.existsSync(file), true, `Missing ${file}`);
  }
  assert.equal(fs.existsSync(path.join(ROOT, 'public/Colorful Avatar Badge Grid.png')), false);
});

test('Explain This avoids partial-index upsert (42P10) and activity_log handles duplicate correlation_id safely', () => {
  const explain = fs.readFileSync(path.join(ROOT, 'src/lib/guide/explain-server.ts'), 'utf8');
  assert.doesNotMatch(explain, /\.upsert\(/);
  assert.match(explain, /upsertPrivateDocumentExplanation/);
  assert.match(explain, /maxOutputTokens:\s*14000/);

  const actLog = fs.readFileSync(path.join(ROOT, 'src/lib/learning/activity-log.ts'), 'utf8');
  assert.doesNotMatch(actLog, /onConflict:\s*'correlation_id'/);
  assert.match(actLog, /23505/);
});

test('The plans page compares Free with LOCKD+ from the real gates and keeps answers short, and Guide Home exposes New chat button', () => {
  const membershipApi = fs.readFileSync(path.join(ROOT, 'src/app/api/student/membership/route.ts'), 'utf8');
  assert.match(membershipApi, /readAllFeatureGates/);
  assert.match(membershipApi, /site_assistant/);
  assert.match(membershipApi, /explain_this/);
  assert.match(membershipApi, /sample_paper/);

  const membershipUi = fs.readFileSync(path.join(ROOT, 'src/components/billing/MembershipPage.tsx'), 'utf8');
  assert.match(membershipUi, /Memory Lab, Watch It Instead/);
  assert.equal((membershipUi.match(/<dt>/g) ?? []).length, 3);
  assert.doesNotMatch(membershipUi, /<details\b/);
  assert.match(membershipUi, /Coming soon/);

  const chatUi = fs.readFileSync(path.join(ROOT, 'src/components/guide/LockieSessionChat.tsx'), 'utf8');
  assert.match(chatUi, /Start a brand new Lockie chat/);
  assert.match(chatUi, /<span>New chat<\/span>/);

  const globals = fs.readFileSync(path.join(ROOT, 'src/app/globals.css'), 'utf8');
  assert.match(globals, /\.motion-press/);
  assert.match(globals, /\.motion-lift/);
  assert.match(globals, /\.motion-stagger/);
});

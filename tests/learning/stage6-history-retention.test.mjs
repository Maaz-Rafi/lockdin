import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

test('Stage 6: /api/guide/sessions lists non-expired user-owned sessions with subject & chapter labels', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/app/api/guide/sessions/route.ts'), 'utf8');
  assert.match(src, /\.eq\('user_id',\s*ctx\.profile\.id\)/);
  assert.match(src, /\.gt\('expires_at',\s*nowIso\)/);
  assert.match(src, /subject_code/);
  assert.match(src, /chapter_title/);
});

test('Stage 6: internal purge route and oracle_worker.py invoke purge_expired_guide_sessions on cadence', () => {
  const purgeSrc = fs.readFileSync(
    path.join(ROOT, 'src/app/api/internal/guide-sessions/purge/route.ts'),
    'utf8',
  );
  const workerSrc = fs.readFileSync(path.join(ROOT, 'worker/oracle_worker.py'), 'utf8');

  assert.match(purgeSrc, /workerContext\(request\)/);
  assert.match(purgeSrc, /rpc\('purge_expired_guide_sessions'\)/);
  assert.match(workerSrc, /def purge_expired_guide_sessions/);
  assert.match(workerSrc, /\/api\/internal\/guide-sessions\/purge/);
  assert.match(workerSrc, /if should_purge:\s*\n\s*purge_expired_guide_sessions\(\)/);
});

test('Stage 6: LockieSessionChat provides History tab, New Chat, Resume, and individual Delete', () => {
  const chatSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/guide/LockieSessionChat.tsx'),
    'utf8',
  );
  assert.match(chatSrc, /loadSessionHistory/);
  assert.match(chatSrc, /\/api\/guide\/sessions/);
  assert.match(chatSrc, /resumeSavedSession/);
  assert.match(chatSrc, /deleteHistoryItem/);
  assert.match(chatSrc, /New chat/);
});

test('Stage 6: privacy policy clearly covers 90-day retention, delete rights, and YouTube metadata', () => {
  const privacySrc = fs.readFileSync(path.join(ROOT, 'src/app/privacy/page.tsx'), 'utf8');
  assert.match(privacySrc, /90 days/);
  assert.match(privacySrc, /youtube-nocookie\.com/);
  assert.match(privacySrc, /Activity log/i);
  assert.match(privacySrc, /delete/i);
});

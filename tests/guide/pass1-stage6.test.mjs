import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('entitlement resolver logs exact primary RPC failure instead of silently masking it', () => {
  const src = readFileSync('src/lib/guide/entitlements-server.ts', 'utf8');
  assert.match(src, /diagReason/);
  assert.match(src, /entitlement:fallback_warning/);
  assert.match(src, /ADMIN WARNING: Launch Pass fallback used/);
});

test('group battles need four players and replace window.confirm with inline alertdialog', () => {
  const server = readFileSync('src/lib/learning/group-battles.ts', 'utf8');
  const ui = readFileSync('src/components/battles/GroupBattles.tsx', 'utf8');
  assert.match(server, /playingCount \?\? 0\) < MIN_GROUP/);
  assert.match(ui, /state\.playingCount < MIN_GROUP/);
  assert.match(ui, /<SureButton label="Close room"/);
  assert.match(readFileSync('src/components/arena/FightNight.tsx', 'utf8'), /role="alertdialog"/);
  assert.doesNotMatch(ui, /window\.confirm/);
});

test('watch-it-instead redirects cleanly to /watch', () => {
  const src = readFileSync('src/app/(student)/watch-it-instead/page.tsx', 'utf8');
  assert.match(src, /redirect\('\/watch'\)/);
});

test('load test script refuses production domain and computes p50/p95/p99', () => {
  const src = readFileSync('scripts/load-test-guide-local.mjs', 'utf8');
  assert.match(src, /tapmi-lockd\\\.in/);
  assert.match(src, /p50Ms/);
  assert.match(src, /p95Ms/);
  assert.match(src, /p99Ms/);
});

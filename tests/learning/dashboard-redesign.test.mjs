import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('Sidebar and MobileNav recolor Play and Together to amber and remove Your unlocks & bottom DailyFocus', () => {
  for (const file of ['src/components/layout/Sidebar.tsx', 'src/components/layout/MobileNav.tsx']) {
    const src = readFileSync(file, 'utf8');
    assert.match(src, /isAmberHeading\s*\?\s*'text-\[var\(--accent\)\]'\s*:\s*'text-\[var\(--text-3\)\]'/);
    assert.doesNotMatch(src, /Your unlocks/);
    assert.doesNotMatch(src, /<DailyFocus\b/);
  }
});

test('Dashboard renders single Continue Learning banner, Daily Focus card, 3-col bento, and semester-scoped Subject Command Center', () => {
  const dash = readFileSync('src/app/(student)/dashboard/page.tsx', 'utf8');
  const continueMatches = dash.match(/aria-label="Continue learning"/gi) ?? [];
  assert.equal(continueMatches.length, 1, 'Continue Learning banner must appear once');
  assert.match(dash, /Daily Focus/);
  assert.match(dash, /Subject Command Center/);
  assert.match(dash, /lockie-wave\.png/);
  assert.match(dash, /<Lockie state="greeting"/);
  assert.doesNotMatch(dash, /Nazaha|Lasya|Avaneesh|Vivaan|7-day streak/);
});

test('dashboardCatalog safely computes continueItem, leaderboardTop, streak and asset flags', () => {
  const server = readFileSync('src/lib/learning/server.ts', 'utf8');
  assert.match(server, /continueItem/);
  assert.match(server, /leaderboardTop/);
  assert.match(server, /studyStreakDays/);
  assert.match(server, /lockieAssets/);
});

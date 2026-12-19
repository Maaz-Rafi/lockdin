import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

test('/founder page preserves exact copy, portrait, noindex, and absence from nav/sitemap', () => {
  const founder = readFileSync(new URL('../../src/app/founder/page.tsx', import.meta.url), 'utf8');
  assert.match(founder, /index:\s*false/);
  assert.match(founder, /follow:\s*false/);
  assert.match(founder, /Studying shouldn&apos;t feel like a/);
  assert.match(founder, /But for one semester, that&apos;s exactly what it was\./);
  assert.doesNotMatch(founder, /—/, 'Founder page must contain zero em dashes');
  assert.match(founder, /The studying was never the hard part\./);
  assert.match(founder, /width=\{200\}/);
  assert.match(founder, /\/founder\/maaz-rafi\.jpg/);
  assert.match(founder, /Built for TAPMI Bengaluru · tapmi-lockd\.in/);
  assert.equal(existsSync(new URL('../../public/founder/maaz-rafi.jpg', import.meta.url)), true);

  const robots = readFileSync(new URL('../../src/app/robots.ts', import.meta.url), 'utf8');
  assert.match(robots, /'\/founder'/);

  const sitemap = readFileSync(new URL('../../src/app/sitemap.ts', import.meta.url), 'utf8');
  assert.equal(sitemap.includes('/founder'), false);

  const sidebar = readFileSync(new URL('../../src/components/layout/Sidebar.tsx', import.meta.url), 'utf8');
  const mobileNav = readFileSync(new URL('../../src/components/layout/MobileNav.tsx', import.meta.url), 'utf8');
  assert.equal(sidebar.includes('/founder'), false);
  assert.equal(mobileNav.includes('/founder'), false);
});

test('Canonical profile avatars are projected across leaderboard, battles, group battles, doubts, and community', () => {
  const sql = readFileSync(
    new URL('../../supabase/migrations/20261222000003_avatar_consistency_rpcs.sql', import.meta.url),
    'utf8',
  );
  assert.match(sql, /CREATE FUNCTION public\.student_xp_leaderboard/);
  assert.match(sql, /avatar_key/);
  assert.match(sql, /avatar_url/);
  assert.match(sql, /avatar_status/);

  for (const relPath of [
    '../../src/app/(student)/dashboard/page.tsx',
    '../../src/app/(student)/leaderboard/page.tsx',
    '../../src/components/battles/Battles.tsx',
    '../../src/components/battles/GroupBattles.tsx',
    '../../src/components/learning/CommunityFeed.tsx',
    '../../src/components/hub/Messages.tsx',
  ]) {
    const src = readFileSync(new URL(relPath, import.meta.url), 'utf8');
    assert.match(src, /<StudentAvatar/, `${relPath} must render StudentAvatar`);
    assert.match(src, /avatarKey=/, `${relPath} must pass canonical avatarKey`);
  }
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  detectAllowedRasterMime,
  looksLikeTextOrSvgPayload,
} from '../../src/lib/auth/avatar-validation.mjs';

test('avatar magic-byte validation accepts PNG/JPEG/WebP and rejects SVG/HTML/unknown bytes', () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1]);
  const jpgHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const webpHeader = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const svgBytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

  assert.equal(detectAllowedRasterMime(pngHeader), 'image/png');
  assert.equal(detectAllowedRasterMime(jpgHeader), 'image/jpeg');
  assert.equal(detectAllowedRasterMime(webpHeader), 'image/webp');
  assert.equal(detectAllowedRasterMime(svgBytes), null);
  assert.equal(looksLikeTextOrSvgPayload(svgBytes), true);
  assert.equal(looksLikeTextOrSvgPayload(pngHeader), false);
});

test('profile avatars migration configures private storage bucket, constraints, and trigger', () => {
  const sql = readFileSync('supabase/migrations/20261221000003_profile_avatars.sql', 'utf8');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS avatar_key text/i);
  assert.match(sql, /student-avatars/);
  assert.match(sql, /public = false/);
  assert.match(sql, /assign_default_profile_avatar\(\)[\s\S]*SET search_path = ''/i);
  assert.doesNotMatch(sql, /\bEXECUTE\s+['$]/i);
});

test('StudentAvatar is wired across Navbar, Profile, Settings, Dashboard, Leaderboard, Battles, Community, and Admin', () => {
  const presets = readFileSync('src/lib/auth/avatars.ts', 'utf8');
  assert.match(presets, /AVATAR_KEY_RE\s*=\s*\/\^lockdin-avatar-\(0\[1-9\]\|\[1-5\]\[0-9\]\|60\)\$\//);
  const labelList = presets.match(/AVATAR_LABELS[\s\S]*?\];/)?.[0] ?? '';
  const quoted = labelList.match(/'[^']+'/g) ?? [];
  assert.equal(quoted.length, 60);

  for (const file of [
    'src/components/layout/Navbar.tsx',
    'src/app/(student)/profile/page.tsx',
    'src/app/(student)/settings/page.tsx',
    'src/app/(student)/dashboard/page.tsx',
    'src/app/(student)/leaderboard/page.tsx',
    'src/components/battles/Battles.tsx',
    'src/components/battles/GroupBattles.tsx',
    'src/components/learning/CommunityFeed.tsx',
    'src/app/admin/users/page.tsx',
  ]) {
    assert.match(readFileSync(file, 'utf8'), /StudentAvatar/, `${file} must render StudentAvatar`);
  }
});

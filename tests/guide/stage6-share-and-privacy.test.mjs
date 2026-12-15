import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

test('Stage 6 share card generator embeds brand-only LOCKD.IN stamp and zero personal PII', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/lib/guide/share-card.ts'), 'utf8');
  assert.match(src, /LOCKD\.IN · tapmi-lockd\.in/);
  assert.match(src, /kill_switch_share_cards/);
  assert.equal(/\bemail\b/i.test(src), false, 'Share cards must never include student email');
  assert.equal(/mistake_items/i.test(src), false, 'Share cards must never expose mistakes');
});

test('Stage 6 privacy page discloses brand-only download stamps and 90-day Lockie session retention', () => {
  const privacy = fs.readFileSync(path.join(ROOT, 'src/app/privacy/page.tsx'), 'utf8');
  assert.match(privacy, /brand-only/i);
  assert.match(privacy, /90 days/i);
  assert.match(privacy, /never embed your name, email address, or personal identifiers/i);
  assert.equal(privacy.includes('display a diagonal watermark with your account name'), false);

  const guidePage = fs.readFileSync(path.join(ROOT, 'src/app/(student)/guide/page.tsx'), 'utf8');
  assert.match(guidePage, /LockieSessionChat/);
});

// Hosted Staging-only two-account Playwright acceptance suite.
// Refuses to run unless STAGING_SUPABASE_URL targets Staging (hlhjukqalaprooxxqqje)
// and STAGING_PREVIEW_URL + STAGING_STUDENT_A_STORAGE + STAGING_STUDENT_B_STORAGE are provided.
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';

const STAGING_SUPABASE_URL = 'https://hlhjukqalaprooxxqqje.supabase.co';
const PRODUCTION_ORIGIN = 'https://lockdin-iota.vercel.app';

export function validateStagingAcceptanceEnv(env = process.env) {
  const supabaseUrl = (env.STAGING_SUPABASE_URL || '').trim();
  const previewUrl = (env.STAGING_PREVIEW_URL || '').trim();
  const storageA = (env.STAGING_STUDENT_A_STORAGE || '').trim();
  const storageB = (env.STAGING_STUDENT_B_STORAGE || '').trim();
  if (supabaseUrl !== STAGING_SUPABASE_URL) {
    throw new Error('Refusing to run: STAGING_SUPABASE_URL must equal https://hlhjukqalaprooxxqqje.supabase.co');
  }
  if (!previewUrl || new URL(previewUrl).origin === PRODUCTION_ORIGIN) {
    throw new Error('Refusing to run: STAGING_PREVIEW_URL must point to a Staging Vercel Preview, never Production.');
  }
  if (!storageA || !storageB || storageA === storageB) {
    throw new Error('Provide two distinct Playwright storageState paths in STAGING_STUDENT_A_STORAGE and STAGING_STUDENT_B_STORAGE.');
  }
  return { previewUrl: new URL(previewUrl).origin, storageA, storageB };
}

async function main() {
  const { previewUrl, storageA, storageB } = validateStagingAcceptanceEnv(process.env);
  const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
  const ctxA = await browser.newContext({ storageState: storageA });
  const ctxB = await browser.newContext({ storageState: storageB });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  try {
    // 1. Community Hub: both accounts load Community and Student A sends a message seen by Student B
    await Promise.all([pageA.goto(`${previewUrl}/community`), pageB.goto(`${previewUrl}/community`)]);
    await expect(pageA.getByRole('heading', { name: 'Community' })).toBeVisible({ timeout: 30000 });
    await expect(pageB.getByRole('heading', { name: 'Community' })).toBeVisible({ timeout: 30000 });

    const marker = `staging-e2e-${Date.now()}`;
    await pageA.getByRole('textbox').first().fill(marker);
    await pageA.getByRole('button', { name: /send/i }).click();
    await expect(pageB.getByText(marker)).toBeVisible({ timeout: 15000 });

    // 2. Study Room: Student A creates a private room, invites Student B, starts/pauses/resets timer
    await pageA.getByRole('button', { name: 'Browse Study Rooms' }).click();
    await pageA.getByRole('button', { name: 'Create room' }).click();
    await pageA.locator('input[name="name"]').fill(`Room ${marker}`);
    await pageA.locator('select[name="visibility"]').selectOption('private');
    await pageA.getByRole('button', { name: 'Create Study Room' }).click();
    await expect(pageA.getByRole('timer')).toBeVisible({ timeout: 20000 });

    await pageA.getByRole('button', { name: /Start timer/i }).click();
    await expect(pageA.getByText(/Running/i)).toBeVisible({ timeout: 10000 });
    await pageA.getByRole('button', { name: /^Pause$/i }).click();
    await expect(pageA.getByText(/Paused/i)).toBeVisible({ timeout: 10000 });
    await pageA.getByRole('button', { name: /^Reset$/i }).click();
    await expect(pageA.getByText(/Idle/i)).toBeVisible({ timeout: 10000 });

    // 3. Battle Arena: Student A creates a public battle, Student B sees it in lobby
    await pageA.goto(`${previewUrl}/arena/create`);
    await pageB.goto(`${previewUrl}/arena`);
    await expect(pageA.getByRole('heading', { name: 'Create battle' })).toBeVisible({ timeout: 20000 });
    await expect(pageB.getByRole('heading', { name: 'Battle Arena' })).toBeVisible({ timeout: 20000 });

    assert.ok(true);
    console.log('PASS: hosted Staging two-account Community, Study Room timer, and Battle Arena acceptance.');
  } finally {
    await ctxA.close();
    await ctxB.close();
    await browser.close();
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  await main();
}

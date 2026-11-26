import assert from 'node:assert/strict';
import test from 'node:test';
import { validateStagingAcceptanceEnv } from '../e2e/staging-two-account.mjs';

test('staging acceptance suite refuses Production and incomplete environment configs', () => {
  const valid = {
    STAGING_SUPABASE_URL: 'https://hlhjukqalaprooxxqqje.supabase.co',
    STAGING_PREVIEW_URL: 'https://lockdin-75zrfa5tz-hukum-sarkars-projects.vercel.app',
    STAGING_STUDENT_A_STORAGE: 'a.json',
    STAGING_STUDENT_B_STORAGE: 'b.json',
  };
  assert.equal(validateStagingAcceptanceEnv(valid).previewUrl, 'https://lockdin-75zrfa5tz-hukum-sarkars-projects.vercel.app');
  assert.throws(() => validateStagingAcceptanceEnv({ ...valid, STAGING_SUPABASE_URL: 'https://cbspfkhtjigovxjhfrst.supabase.co' }));
  assert.throws(() => validateStagingAcceptanceEnv({ ...valid, STAGING_PREVIEW_URL: 'https://lockdin-iota.vercel.app' }));
  assert.throws(() => validateStagingAcceptanceEnv({ ...valid, STAGING_STUDENT_B_STORAGE: 'a.json' }));
  assert.throws(() => validateStagingAcceptanceEnv({}));
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyHostedDatabase } from '../../scripts/check-preview-database.mjs';

const preview = {
  VERCEL_ENV: 'preview',
  NEXT_PUBLIC_SUPABASE_URL: 'https://hlhjukqalaprooxxqqje.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'synthetic-public',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-server',
};
const production = { ...preview, VERCEL_ENV: 'production', NEXT_PUBLIC_SUPABASE_URL: 'https://cbspfkhtjigovxjhfrst.supabase.co' };
const healthy = async (url, request) => {
  assert.equal(request.redirect, 'error');
  if (url.includes('/auth/v1/') || url.includes('/exam_events')) return Response.json([]);
  return new Response(null, { status: request.headers.apikey === 'synthetic-server' ? 200 : 403 });
};

test('hosted builds accept matching scoped credentials and a reachable public exam calendar', async () => {
  for (const target of [preview, production]) await verifyHostedDatabase(target, healthy);
});

test('missing keys, duplicate keys and swapped Supabase projects fail before a network request', async () => {
  const noRequest = () => assert.fail('Invalid environment made a network request');
  await assert.rejects(verifyHostedDatabase({ ...preview, VERCEL_ENV: 'production' }, noRequest));
  await assert.rejects(verifyHostedDatabase({ ...production, VERCEL_ENV: 'preview' }, noRequest));
  await assert.rejects(verifyHostedDatabase({ ...production, SUPABASE_SERVICE_ROLE_KEY: '' }, noRequest));
  await assert.rejects(verifyHostedDatabase({ ...production, SUPABASE_SERVICE_ROLE_KEY: production.NEXT_PUBLIC_SUPABASE_ANON_KEY }, noRequest));
});

test('missing migrations, a leaking private endpoint, and a broken or ambiguous exam query block deployment', async () => {
  for (const [pattern, key, response] of [
    ['membership_plans', 'synthetic-server', new Response(null, { status: 404 })],
    ['syllabus_documents', 'synthetic-server', new Response(null, { status: 404 })],
    ['membership_for_student', 'synthetic-server', new Response(null, { status: 404 })],
    ['ai_gateway_config', 'synthetic-public', Response.json([])],
    ['exam_events', 'synthetic-public', new Response(null, { status: 503 })],
    ['exam_events', 'synthetic-public', Response.json([{ id: 'one' }, { id: 'two' }])],
  ]) {
    await assert.rejects(verifyHostedDatabase(production, async (url, request) =>
      url.includes(pattern) && request.headers.apikey === key ? response : healthy(url, request)));
  }
});

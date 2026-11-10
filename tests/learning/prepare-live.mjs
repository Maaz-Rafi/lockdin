// Creates explicitly labelled temporary test accounts; never sends email or prints sessions.
import nextEnv from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, debug: false },
});
const publicClient = createClient(
  url,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  { auth: { persistSession: false, autoRefreshToken: false, debug: false } },
);
const run = randomUUID().slice(0, 8),
  accounts = {};
await mkdir('test-results/learning', { recursive: true });
try {
  for (const kind of ['free', 'paid', 'other', 'pending', 'suspended']) {
    const email = `learning-${run}-${kind}@example.invalid`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: `Temporary learning test ${kind}` },
    });
    if (error) throw new Error('Test account creation failed.');
    accounts[kind] = { id: data.user.id, email };
    await writeFile(
      'test-results/learning/accounts-private.json',
      JSON.stringify({ run, accounts }),
      { mode: 0o600 },
    );
    const { data: link, error: le } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });
    if (le) throw new Error('Test session creation failed.');
    const { data: login, error: se } = await publicClient.auth.verifyOtp({
      token_hash: link.properties.hashed_token,
      type: 'magiclink',
    });
    if (se) throw new Error('Test session verification failed.');
    accounts[kind].session = login.session;
  }
  await writeFile(
    'test-results/learning/accounts-private.json',
    JSON.stringify({ run, accounts }),
    { mode: 0o600 },
  );
  console.log(
    JSON.stringify({
      run,
      accounts: Object.fromEntries(
        Object.entries(accounts).map(([kind, user]) => [
          kind,
          { id: user.id, email: user.email },
        ]),
      ),
    }),
  );
} catch {
  console.error(
    'Temporary account setup failed. No credentials were printed. Use the recorded test account IDs for cleanup.',
  );
  process.exitCode = 1;
}

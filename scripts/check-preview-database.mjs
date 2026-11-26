const projects = {
  preview: 'https://hlhjukqalaprooxxqqje.supabase.co',
  production: 'https://cbspfkhtjigovxjhfrst.supabase.co',
};

export async function verifyHostedDatabase(env, fetcher = fetch) {
  const target = env.VERCEL_ENV;
  if (target !== 'preview' && target !== 'production') return;
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: publicKey, SUPABASE_SERVICE_ROLE_KEY: serverKey } = env;
  if (url !== projects[target] || !publicKey || !serverKey || publicKey === serverKey)
    throw new Error('Invalid hosted database configuration.');

  const read = (path, key) => fetcher(url + path, {
    headers: { apikey: key }, redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  const privatePaths = [
    '/rest/v1/hub_settings?select=id&limit=1',
    '/rest/v1/rescue_settings?select=id&limit=1',
    '/rest/v1/membership_plans?select=id&limit=1',
    '/rest/v1/ai_gateway_config?select=singleton&limit=1',
    '/rest/v1/syllabus_documents?select=id&limit=1',
    '/rest/v1/academic_semesters?select=id&limit=1',
  ];
  const [auth, exam, membershipRpc, ...checks] = await Promise.all([
    read('/auth/v1/settings', publicKey),
    read('/rest/v1/exam_events?select=id&active=eq.true&featured=eq.true&status=eq.published&limit=2', publicKey),
    fetcher(url + '/rest/v1/rpc/membership_for_student', {
      method: 'POST',
      headers: { apikey: serverKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_student: '00000000-0000-0000-0000-000000000000' }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    }),
    ...privatePaths.flatMap(path => [read(path, serverKey), read(path, publicKey)]),
  ]);
  if (!auth.ok || !exam.ok || !membershipRpc.ok || !checks.every((response, index) => index % 2 === 0 ? response.ok : [401, 403].includes(response.status)))
    throw new Error('Hosted database schema or access is incompatible.');
  const featured = await exam.json();
  if (!Array.isArray(featured) || featured.length > 1) throw new Error('Invalid featured exam response.');
}

if (process.env.VERCEL_ENV === 'preview' || process.env.VERCEL_ENV === 'production') {
  try {
    await verifyHostedDatabase(process.env);
    console.log(process.env.VERCEL_ENV === 'preview'
      ? 'Verified the staging database and Preview key scopes.'
      : 'Verified the Production database and key scopes.');
  } catch {
    console.error('Hosted build blocked. Verify the target database URL, key scopes, schema and featured exam access.');
    process.exitCode = 1;
  }
}

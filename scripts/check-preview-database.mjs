const staging = 'https://hlhjukqalaprooxxqqje.supabase.co';

if (process.env.VERCEL_ENV === 'preview') {
  try {
    const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: publicKey, SUPABASE_SERVICE_ROLE_KEY: serverKey } = process.env;
    if (url !== staging || !publicKey || !serverKey || publicKey === serverKey) throw new Error();
    const read = (path, key) => fetch(staging + path, {
      headers: { apikey: key }, redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    const path = '/rest/v1/hub_settings?select=id&limit=1';
    const rescue = '/rest/v1/rescue_settings?select=id&limit=1';
    const billing = '/rest/v1/membership_plans?select=id&limit=1';
    const ai = '/rest/v1/ai_gateway_config?select=singleton&limit=1';
    const [auth, privileged, anonymous, rescuePrivileged, rescueAnonymous, billingPrivileged, billingAnonymous, aiPrivileged, aiAnonymous] = await Promise.all([
      read('/auth/v1/settings', publicKey), read(path, serverKey), read(path, publicKey),
      read(rescue, serverKey), read(rescue, publicKey),
      read(billing, serverKey), read(billing, publicKey), read(ai, serverKey), read(ai, publicKey),
    ]);
    if (!auth.ok || !privileged.ok || !rescuePrivileged.ok || !billingPrivileged.ok || !aiPrivileged.ok ||
      ![anonymous,rescueAnonymous,billingAnonymous,aiAnonymous].every(response=>[401,403].includes(response.status))) throw new Error();
    console.log('Verified the staging database and Preview key scopes.');
  } catch {
    console.error('Preview build blocked. Verify the staging URL, database schema, and Preview credentials.');
    process.exitCode = 1;
  }
}

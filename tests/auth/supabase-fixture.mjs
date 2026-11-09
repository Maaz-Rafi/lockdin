// Local test double only. Production authentication always uses the configured Supabase server.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

export async function startSupabaseFixture() {
  const ownerId = randomUUID();
  const studentId = randomUUID();
  const secondId = randomUUID();
  const identities = new Map();
  const profiles = new Map();
  const tokens = new Map();
  const refreshTokens = new Map();
  const state = { nextIdentity: studentId, googleEnabled: true, lookupUnavailable: false, refreshes: 0, privilegedRequests: 0 };
  for (const [id, email, name] of [[ownerId, 'maazrafi111@gmail.com', 'Owner'], [studentId, 'learner-one@example.com', 'Learner One'], [secondId, 'learner-two@example.com', 'Learner Two']]) {
    identities.set(id, { id, email, aud: 'authenticated', role: 'authenticated', email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'google', providers: ['google'] }, user_metadata: { full_name: name }, identities: [{ id, user_id: id, provider: 'google', identity_data: { email, email_verified: true } }] });
    profiles.set(id, { id, email, full_name: name, nickname: name, avatar_url: null, semester: 1, role: 'student', status: 'pending', onboarding_completed: false, is_public: false, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  }
  function session(id, expiresIn = 3600) {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, email: identities.get(id).email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + expiresIn, session_id: randomUUID() })}.test-signature`;
    const refresh_token = randomUUID();
    tokens.set(access_token, id); refreshTokens.set(refresh_token, id);
    return { access_token, refresh_token, expires_in: expiresIn, expires_at: Math.floor(Date.now() / 1000) + expiresIn, token_type: 'bearer', user: identities.get(id) };
  }
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://fixture');
    const reply = (data, status = 200) => { response.writeHead(status, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(data)); };
    try {
      if (url.pathname === '/auth/v1/settings') return reply({ external: { google: state.googleEnabled } });
      if (url.pathname === '/auth/v1/authorize') {
        const destination = new URL(url.searchParams.get('redirect_to'));
        destination.searchParams.set('code', state.nextIdentity);
        response.writeHead(302, { Location: destination.href }); return response.end();
      }
      if (url.pathname === '/auth/v1/token') {
        let text = ''; for await (const part of request) text += part;
        const body = JSON.parse(text || '{}');
        const refresh = url.searchParams.get('grant_type') === 'refresh_token';
        const id = refresh ? refreshTokens.get(body.refresh_token) : body.auth_code;
        if (!identities.has(id)) return reply({ message: 'Invalid authentication code', code: 'invalid_grant' }, 400);
        if (refresh) state.refreshes++;
        return reply(session(id));
      }
      if (url.pathname === '/auth/v1/logout') { response.writeHead(204); return response.end(); }
      const id = tokens.get((request.headers.authorization || '').replace('Bearer ', ''));
      if (url.pathname === '/auth/v1/user') return id ? reply(identities.get(id)) : reply({ message: 'Invalid session', code: 'bad_jwt' }, 401);
      if (url.pathname === '/rest/v1/profiles') {
        if (state.lookupUnavailable) return reply({ message: 'Test lookup unavailable fixture-service-key', code: 'TEST' }, 503);
        const service = request.headers.apikey === 'fixture-service-key';
        if (service) state.privilegedRequests++;
        if (!service && !id) return reply({ message: 'Not authenticated' }, 401);
        const target = url.searchParams.get('id')?.replace('eq.', '');
        let rows = [...profiles.values()].filter(profile => (!target || profile.id === target) && (service || profile.id === id));
        if (url.searchParams.has('role')) rows = rows.filter(profile => profile.role === url.searchParams.get('role').replace('eq.', ''));
        if (request.method === 'PATCH') {
          let text = ''; for await (const part of request) text += part;
          const patch = JSON.parse(text);
          if (!service && (Object.keys(patch).some(key => !['nickname', 'is_public'].includes(key)) || profiles.get(id)?.status !== 'approved')) return reply({ message: 'Permission denied' }, 403);
          rows.forEach(profile => Object.assign(profile, patch));
        }
        return reply((request.headers.accept || '').includes('vnd.pgrst.object') ? rows[0] ?? null : rows);
      }
      return reply({ message: 'Fixture endpoint not found' }, 404);
    } catch (error) { return reply({ message: error.message }, 500); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, ownerId, studentId, secondId, identities, profiles, state, session, close: () => new Promise(resolve => server.close(resolve)) };
}

// Local test double only. Production authentication always uses the configured Supabase server.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
const { WebSocketServer } = createRequire(import.meta.url)('next/dist/compiled/ws');

export async function startSupabaseFixture() {
  const ownerId = randomUUID();
  const studentId = randomUUID();
  const secondId = randomUUID();
  const identities = new Map();
  const profiles = new Map();
  const tokens = new Map();
  const refreshTokens = new Map();
  const purchases = [];
  const state = { nextIdentity: studentId, googleEnabled: true, lookupUnavailable: false, refreshes: 0, privilegedRequests: 0, privilegedProfileRequests: 0 };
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
      if (url.pathname === '/rest/v1/rpc/activate_my_google_profile') {
        if (!id) return reply({ message: 'Not authenticated' }, 401);
        const profile = profiles.get(id);
        const identity = identities.get(id);
        if (profile?.status === 'pending' && profile.role === 'student' && identity.email_confirmed_at &&
            identity.identities.some(item => item.provider === 'google' && item.identity_data.email_verified === true &&
              item.identity_data.email === identity.email)) profile.status = 'approved';
        return reply(null);
      }
      if (url.pathname === '/rest/v1/rpc/student_xp_total') return reply(0);
      if (url.pathname === '/rest/v1/rpc/semester_focus') return reply({ completed:0, total:1 });
      if (url.pathname === '/rest/v1/rpc/membership_for_student') {
        if (request.headers.apikey !== 'fixture-service-key') return reply({ message: 'Permission denied' }, 403);
        let input = ''; for await (const part of request) input += part;
        const profile = profiles.get(JSON.parse(input).p_student);
        return reply({ approved: profile?.status === 'approved', premium: profile?.id === studentId });
      }
      if (url.pathname === '/rest/v1/rpc/ai_gateway_student_usage') {
        if (request.headers.apikey !== 'fixture-service-key') return reply({message:'Permission denied'},403);
        let input=''; for await (const part of request) input+=part;
        const student=JSON.parse(input).p_student;
        return reply({tier:student===studentId?'premium':'free',resetAt:'2027-01-01T00:00:00Z',
          usage:student===studentId?{study:7}:{quiz:1},targets:student===studentId?{study:60}:{},configuredEnforce:false});
      }
      if (url.pathname === '/rest/v1/rpc/learning_rate_limit') return reply(true);
      if (url.pathname === '/rest/v1/membership_purchases') {
        if (request.headers.apikey !== 'fixture-service-key') return reply({ message: 'Permission denied' }, 403);
        const target = url.searchParams.get('id');
        const rows = purchases.filter(row => (!target || target === 'eq.' + row.id) &&
          url.searchParams.get('student_id') === 'eq.' + row.student_id);
        return reply((request.headers.accept || '').includes('vnd.pgrst.object') ? rows[0] ?? null : rows);
      }
      if (url.pathname === '/rest/v1/profiles') {
        if (state.lookupUnavailable) return reply({ message: 'Test lookup unavailable fixture-service-key', code: 'TEST' }, 503);
        const service = request.headers.apikey === 'fixture-service-key';
        if (service) { state.privilegedRequests++; state.privilegedProfileRequests++; }
        if (!service && !id) return reply({ message: 'Not authenticated' }, 401);
        const target = url.searchParams.get('id')?.replace('eq.', '');
        let rows = [...profiles.values()].filter(profile => (!target || profile.id === target) && (service || profile.id === id));
        if (url.searchParams.has('role')) rows = rows.filter(profile => profile.role === url.searchParams.get('role').replace('eq.', ''));
        if (url.searchParams.has('status')) rows = rows.filter(profile => profile.status === url.searchParams.get('status').replace('eq.', ''));
        if (request.method === 'PATCH') {
          let text = ''; for await (const part of request) text += part;
          const patch = JSON.parse(text);
          if (!service && (Object.keys(patch).some(key => !['nickname', 'is_public'].includes(key)) || profiles.get(id)?.status !== 'approved')) return reply({ message: 'Permission denied' }, 403);
          rows.forEach(profile => Object.assign(profile, patch));
        }
        return reply((request.headers.accept || '').includes('vnd.pgrst.object') ? rows[0] ?? null : rows);
      }
      // Paid learning fixture only: production has no fixture fallback or bypass.
      if (url.pathname.startsWith('/rest/v1/') && request.method === 'GET') {
        const service = request.headers.apikey === 'fixture-service-key';
        if (service) state.privilegedRequests++;
        if (!service && !id && url.pathname !== '/rest/v1/exam_events') return reply({message:'Not authenticated'},401);
        const table = url.pathname.split('/').at(-1);
        const subject = {id:'11111111-0000-0000-0000-000000000001',name:'Financial Accounting',code:'BBA101',slug:'accounting',semester:1,status:'published',description:'Test curriculum',sort_order:1};
        const chapter = {id:'22222222-0000-0000-0000-000000000001',subject_id:subject.id,name:'Foundations',unit_number:1,status:'published',sort_order:1};
        const tables = {
          membership_plans:[], hub_settings:[], rescue_settings:[],
          subjects:[subject], units:[chapter], topics:[], resources:['res-1','res-2'].map((id,i)=>({id,subject_id:subject.id,unit_id:chapter.id,title:i===0?'Accounting course.pdf':'Financial Mathematics Formula Cheat Sheet.pdf',description:'Test source',category:'teacher',file_kind:'pdf',source_attribution:'Test teacher',preview_enabled:true,distribution_approved:true,requires_subscription:true,is_ai_enabled:true,status:'published',active_version_id:'44444444-0000-0000-0000-00000000000'+(i+1)})),
          subscription_entitlements:[...profiles.values()].map(p=>({student_id:p.id,starts_at:new Date(Date.now()-3600000).toISOString(),expires_at:new Date(Date.now()+86400000).toISOString(),revoked_at:null,note:'Test fixture grant'})),
          syllabus_revisions:[],syllabus_items:[],student_topic_progress:[],student_chapter_progress:[],study_personal_documents:[],study_personal_sources:[],exam_events:[]
        };
        if (Object.hasOwn(tables,table)) {
          let rows=tables[table];
          if(url.searchParams.has('student_id'))rows=rows.filter(row=>row.student_id===url.searchParams.get('student_id').replace('eq.',''));
          return reply((request.headers.accept||'').includes('vnd.pgrst.object')?rows[0]??null:rows);
        }
      }
      return reply({ message: 'Fixture endpoint not found' }, 404);
    } catch (error) { return reply({ message: error.message }, 500); }
  });
  // Supabase's Phoenix connection is idle in these auth/XP tests. Acknowledge joins
  // and heartbeats so the real countdown client can subscribe without console errors.
  const realtime = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => {
    if (!request.url.startsWith('/realtime/v1/websocket')) return socket.destroy();
    realtime.handleUpgrade(request, socket, head, ws => realtime.emit('connection', ws));
  });
  realtime.on('connection', ws => ws.on('message', bytes => {
    try {
      const message = JSON.parse(bytes.toString());
      if (['phx_join', 'phx_leave', 'heartbeat'].includes(message.event)) {
        ws.send(JSON.stringify({ topic: message.topic, event: 'phx_reply', ref: message.ref, join_ref: message.join_ref, payload: { status: 'ok', response: message.event === 'phx_join' ? { postgres_changes: [] } : {} } }));
      }
    } catch { ws.close(1003); }
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, ownerId, studentId, secondId, identities, profiles, purchases, state, session, close: () => new Promise(resolve => { for (const ws of realtime.clients) ws.terminate(); realtime.close(); server.close(resolve); }) };
}

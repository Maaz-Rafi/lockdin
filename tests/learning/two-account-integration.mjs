// Local automated two-account integration test against the real Next.js API routes
// and an in-memory stateful Supabase double. This is NOT a substitute for hosted Staging acceptance.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

function startTwoAccountFixture() {
  const hostId = randomUUID();
  const guestId = randomUUID();
  const freeId = randomUUID();
  const pendingId = randomUUID();
  const subjectId = '11111111-0000-0000-0000-000000000001';
  const chapterId = '22222222-0000-0000-0000-000000000001';
  const generalId = '33333333-0000-0000-0000-000000000001';

  const profiles = new Map([
    [hostId, { id: hostId, email: 'student-a@example.invalid', full_name: 'Student A', nickname: 'StudentA', role: 'student', status: 'approved', semester: 1 }],
    [guestId, { id: guestId, email: 'student-b@example.invalid', full_name: 'Student B', nickname: 'StudentB', role: 'student', status: 'approved', semester: 1 }],
    [freeId, { id: freeId, email: 'student-free@example.invalid', full_name: 'Free Student', nickname: 'FreeStudent', role: 'student', status: 'approved', semester: 1 }],
    [pendingId, { id: pendingId, email: 'student-pending@example.invalid', full_name: 'Pending Student', nickname: 'PendingStudent', role: 'student', status: 'pending', semester: 1 }],
  ]);
  const premiumSet = new Set([hostId, guestId]);
  const tokens = new Map();

  function makeCookie(id) {
    const p = profiles.get(id);
    const enc = v => Buffer.from(JSON.stringify(v)).toString('base64url');
    const access_token = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: id, email: p.email, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
    tokens.set(access_token, id);
    return `sb-127-auth-token=base64-${enc({ access_token, refresh_token: randomUUID(), expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: { id, email: p.email, aud: 'authenticated', role: 'authenticated', email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'google', providers: ['google'] }, identities: [{ provider: 'google', identity_data: { email: p.email, email_verified: true } }] } })}`;
  }

  const spaces = new Map([
    [generalId, { id: generalId, kind: 'channel', slug: 'general', name: 'General', description: 'General channel', category: 'General', visibility: 'students', read_only: false, subject_id: null, chapter_id: null, owner_id: null, capacity: null, archived_at: null, timer_state: 'idle', timer_duration_seconds: 1500, timer_started_at: null, timer_ends_at: null, timer_remaining_seconds: 0 }],
  ]);
  const members = new Map([[generalId, new Set([hostId, guestId])]]);
  const invites = new Map();
  const messages = [];
  const reactions = [];
  const battles = new Map();
  const sampleQuestions = Array.from({ length: 5 }, (_, i) => ({
    id: `q-${i}`, question: `Sample question ${i + 1}`, options: ['A', 'B', 'C', 'D'], correct: 1, explanation: 'B is correct.',
  }));

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://fixture');
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const reply = (data, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    const pgErr = (code, message, status = 400) => reply({ code, message }, status);
    const single = () => (req.headers.accept || '').includes('vnd.pgrst.object');

    if (url.pathname === '/auth/v1/settings') return reply({ external: { google: true } });
    const bearer = (req.headers.authorization || '').replace('Bearer ', '');
    const userId = tokens.get(bearer);
    if (url.pathname === '/auth/v1/user') {
      if (!userId) return reply({ message: 'Invalid session' }, 401);
      const p = profiles.get(userId);
      return reply({ id: p.id, email: p.email, aud: 'authenticated', role: 'authenticated', email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'google', providers: ['google'] }, identities: [{ provider: 'google', identity_data: { email: p.email, email_verified: true } }] });
    }

    if (url.pathname === '/rest/v1/profiles') {
      const target = url.searchParams.get('id')?.replace('eq.', '');
      const rows = [...profiles.values()].filter(p => !target || p.id === target);
      return reply(single() ? rows[0] ?? null : rows);
    }
    if (url.pathname === '/rest/v1/rpc/learning_rate_limit') return reply(true);
    if (url.pathname === '/rest/v1/rpc/membership_for_student') {
      const p = profiles.get(body.p_student);
      return reply({ approved: p?.status === 'approved', premium: p?.status === 'approved' && premiumSet.has(p.id) });
    }

    // Community Hub & Study Room RPCs
    if (url.pathname === '/rest/v1/rpc/hub_access') {
      const p = profiles.get(body.p_student);
      if (!p || p.status !== 'approved' || !premiumSet.has(p.id)) return reply(false);
      if (body.p_space) {
        const s = spaces.get(body.p_space);
        if (!s || s.archived_at) return reply(false);
        if (s.kind === 'room' && s.visibility === 'private' && !members.get(s.id)?.has(body.p_student)) return reply(false);
      }
      return reply(true);
    }
    if (url.pathname === '/rest/v1/rpc/hub_overview') {
      const list = [...spaces.values()].filter(s => !s.archived_at && (s.kind === 'channel' || s.visibility !== 'private' || members.get(s.id)?.has(body.p_student)));
      return reply(list.map(s => ({ ...s, joined: members.get(s.id)?.has(body.p_student) ?? false, own: s.owner_id === body.p_student, members: members.get(s.id)?.size ?? 0, unread: 0, muted: false })));
    }
    if (url.pathname === '/rest/v1/rpc/hub_student_notifications') return reply([]);
    if (url.pathname === '/rest/v1/rpc/hub_room_create') {
      const id = randomUUID();
      const r = body.p_room;
      spaces.set(id, { id, kind: 'room', slug: id, name: r.name, description: r.description, category: 'Study Room', visibility: r.visibility, read_only: false, subject_id: r.subject_id, chapter_id: r.chapter_id, owner_id: body.p_student, capacity: r.capacity, archived_at: null, timer_state: 'idle', timer_duration_seconds: 1500, timer_started_at: null, timer_ends_at: null, timer_remaining_seconds: 0 });
      members.set(id, new Set([body.p_student]));
      return reply(id);
    }
    if (url.pathname === '/rest/v1/rpc/hub_room_change') {
      const s = spaces.get(body.p_space);
      if (!s) return reply({ message: 'Room not found.' }, 404);
      if (body.p_action === 'invite') {
        if (s.owner_id !== body.p_student) return reply({ message: 'Only the room owner can create invitations.' }, 403);
        invites.set(s.id, body.p_values.hash);
        return reply(null);
      }
      if (body.p_action === 'leave') {
        members.get(s.id)?.delete(body.p_student);
        return reply(null);
      }
      return reply(null);
    }
    if (url.pathname === '/rest/v1/rpc/hub_join') {
      const s = spaces.get(body.p_space);
      if (!s) return reply({ message: 'Room not found.' }, 404);
      if (s.visibility === 'private' && !members.get(s.id)?.has(body.p_student)) {
        if (!body.p_token_hash || invites.get(s.id) !== body.p_token_hash) return reply({ message: 'Invitation required.' }, 403);
      }
      members.get(s.id).add(body.p_student);
      return reply(s.id);
    }
    if (url.pathname === '/rest/v1/rpc/hub_room_timer') {
      const s = spaces.get(body.p_space);
      if (!s || (s.kind === 'room' && !members.get(s.id)?.has(body.p_student))) return pgErr('P0002', 'Room not available.', 404);
      const remaining = s.timer_state === 'running' ? Math.max(0, Math.ceil((Date.parse(s.timer_ends_at) - Date.now()) / 1000)) : s.timer_state === 'paused' ? s.timer_remaining_seconds : 0;
      return reply({ state: s.timer_state, durationSeconds: s.timer_duration_seconds, remainingSeconds: remaining, startedAt: s.timer_started_at, endsAt: s.timer_ends_at, serverNow: new Date().toISOString() });
    }
    if (url.pathname === '/rest/v1/rpc/hub_room_timer_change') {
      const s = spaces.get(body.p_space);
      if (!s || !members.get(s.id)?.has(body.p_student)) return pgErr('P0002', 'Room not available.', 404);
      if (s.owner_id !== body.p_student) return pgErr('42501', 'Only the room owner can control the shared timer.', 403);
      const now = Date.now();
      if (body.p_action === 'start') { s.timer_state = 'running'; s.timer_duration_seconds = body.p_duration; s.timer_remaining_seconds = body.p_duration; s.timer_started_at = new Date(now).toISOString(); s.timer_ends_at = new Date(now + body.p_duration * 1000).toISOString(); }
      else if (body.p_action === 'pause') { s.timer_state = 'paused'; s.timer_remaining_seconds = Math.max(0, Math.ceil((Date.parse(s.timer_ends_at) - now) / 1000)); s.timer_started_at = null; s.timer_ends_at = null; }
      else if (body.p_action === 'resume') { s.timer_state = 'running'; s.timer_started_at = new Date(now).toISOString(); s.timer_ends_at = new Date(now + s.timer_remaining_seconds * 1000).toISOString(); }
      else if (body.p_action === 'reset') { s.timer_state = 'idle'; s.timer_remaining_seconds = 0; s.timer_started_at = null; s.timer_ends_at = null; }
      return reply({ state: s.timer_state, durationSeconds: s.timer_duration_seconds, remainingSeconds: s.timer_remaining_seconds, startedAt: s.timer_started_at, endsAt: s.timer_ends_at, serverNow: new Date().toISOString() });
    }
    if (url.pathname === '/rest/v1/rpc/hub_send') {
      const existing = messages.find(m => m.space_id === body.p_space && m.author_id === body.p_student && m.request_id === body.p_request);
      if (existing) return reply(existing.id);
      const id = randomUUID();
      messages.push({ id, space_id: body.p_space, author_id: body.p_student, request_id: body.p_request, body: body.p_body, parent_id: body.p_parent, created_at: new Date().toISOString(), edited_at: null, deleted_at: null, pinned: false, official: false, vault_resource_id: null, poll_options: null });
      return reply(id);
    }
    if (url.pathname === '/rest/v1/rpc/hub_reaction_counts') {
      const ids = new Set(body.p_ids || []);
      const grouped = new Map();
      for (const r of reactions) {
        if (!ids.has(r.message_id)) continue;
        const k = `${r.message_id}:${r.emoji}`;
        const cur = grouped.get(k) || { message_id: r.message_id, emoji: r.emoji, count: 0, mine: false };
        cur.count += 1;
        if (r.student_id === body.p_student) cur.mine = true;
        grouped.set(k, cur);
      }
      return reply([...grouped.values()]);
    }
    if (url.pathname === '/rest/v1/rpc/hub_vote_counts') return reply([]);

    // Hub tables
    if (url.pathname === '/rest/v1/hub_settings') return reply(single() ? { enabled: true, posts_per_minute: 30, room_creation: 'subscribers' } : [{ enabled: true, posts_per_minute: 30, room_creation: 'subscribers' }]);
    if (url.pathname === '/rest/v1/hub_preferences') return reply(single() ? { student_id: hostId, handle: null, presence: 'hidden', notifications: true } : []);
    if (url.pathname === '/rest/v1/hub_moderators') return reply(single() ? null : []);
    if (url.pathname === '/rest/v1/hub_restrictions') return reply(single() ? null : []);
    if (url.pathname === '/rest/v1/hub_hidden') return reply([]);
    if (url.pathname === '/rest/v1/hub_presence') return reply([]);
    if (url.pathname === '/rest/v1/hub_media') return reply([]);
    if (url.pathname === '/rest/v1/hub_spaces') {
      const sid = url.searchParams.get('id')?.replace('eq.', '');
      const s = spaces.get(sid);
      return reply(single() ? s ?? null : (s ? [s] : []));
    }
    if (url.pathname === '/rest/v1/hub_members') {
      const sid = url.searchParams.get('space_id')?.replace('eq.', '');
      const st = url.searchParams.get('student_id')?.replace('eq.', '');
      const set = members.get(sid) || new Set();
      const rows = st ? (set.has(st) ? [{ student_id: st, goal: null, goal_completed: false }] : []) : [...set].map(x => ({ student_id: x, goal: null, goal_completed: false }));
      return reply(single() ? rows[0] ?? null : rows);
    }
    if (url.pathname === '/rest/v1/hub_messages') {
      const mid = url.searchParams.get('id')?.replace('eq.', '');
      const sid = url.searchParams.get('space_id')?.replace('eq.', '');
      const reqId = url.searchParams.get('request_id')?.replace('eq.', '');
      const rows = messages.filter(m => (!mid || m.id === mid) && (!sid || m.space_id === sid) && (!reqId || m.request_id === reqId));
      return reply(single() ? rows[0] ?? null : rows);
    }
    if (url.pathname === '/rest/v1/hub_reactions') {
      if (req.method === 'POST') {
        if (!reactions.some(r => r.message_id === body.message_id && r.student_id === body.student_id && r.emoji === body.emoji)) {
          reactions.push(body);
        }
        return reply([body], 201);
      }
      return reply([]);
    }

    // Battle Arena RPCs
    if (url.pathname === '/rest/v1/rpc/battle_list') {
      return reply({ lobby: [...battles.values()].filter(b => b.visibility === 'public' && b.status === 'waiting'), history: [...battles.values()].filter(b => b.host === body.p_student || b.guest === body.p_student) });
    }
    if (url.pathname === '/rest/v1/rpc/battle_open_room') {
      const id = randomUUID();
      battles.set(id, { id, host: body.p_host, guest: null, subject: 'Financial Accounting', subject_id: body.p_config.subject, difficulty: body.p_config.difficulty, question_count: body.p_config.count, timer: body.p_config.timer, visibility: body.p_config.visibility, status: 'waiting', arena_v2: true, host_ready: false, guest_ready: false, round: null, questions: sampleQuestions, answers: { [body.p_host]: {} }, scores: { [body.p_host]: 0 }, serverNow: new Date().toISOString() });
      return reply(id);
    }
    if (url.pathname === '/rest/v1/rpc/battle_action') {
      const b = battles.get(body.p_room);
      if (!b) return reply({ rejected: 'Battle not found.', statusCode: 404 });
      if (body.p_action === 'join') {
        if (b.host === body.p_student) return reply({ rejected: 'Already host.', statusCode: 409 });
        b.guest = body.p_student; b.answers[body.p_student] = {}; b.scores[body.p_student] = 0;
      } else if (body.p_action === 'ready') {
        if (b.host === body.p_student) b.host_ready = true;
        if (b.guest === body.p_student) b.guest_ready = true;
        if (b.host_ready && b.guest_ready) { b.status = 'active'; b.round = 0; b.deadline = new Date(Date.now() + b.timer * 1000).toISOString(); }
      } else if (body.p_action === 'answer') {
        const round = body.p_values.round;
        if (b.answers[body.p_student][round] === undefined) {
          b.answers[body.p_student][round] = body.p_values.choice;
          if (body.p_values.choice === b.questions[round].correct) b.scores[body.p_student] += 10;
        }
        if (b.answers[b.host]?.[round] !== undefined && b.answers[b.guest]?.[round] !== undefined) {
          b.status = 'completed';
        }
      }
      return reply({
        id: b.id, status: b.status, visibility: b.visibility, mine: b.host === body.p_student,
        host_ready: b.host_ready, guest_ready: b.guest_ready, guest: b.guest, round: b.round,
        question: b.round !== null ? { ...b.questions[b.round], correct: b.status === 'completed' ? b.questions[b.round].correct : undefined } : null,
        deadline: b.deadline, scores: b.scores, serverNow: new Date().toISOString(),
      });
    }

    return reply({ message: 'Not found: ' + url.pathname }, 404);
  });

  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({
    url: `http://127.0.0.1:${server.address().port}`,
    cookies: { host: makeCookie(hostId), guest: makeCookie(guestId), free: makeCookie(freeId), pending: makeCookie(pendingId) },
    ids: { hostId, guestId, subjectId, chapterId, generalId },
    close: () => new Promise(r => server.close(r)),
  })));
}

const fixture = await startTwoAccountFixture();
const port = 3009;
const origin = `http://localhost:${port}`;
const useProd = existsSync('.next/BUILD_ID');
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', useProd ? 'start' : 'dev', '--port', String(port)], {
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: fixture.url, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-anon', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service', NEXT_PUBLIC_APP_URL: origin },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
let log = '';
child.stdout.on('data', d => { log += d.toString(); });
child.stderr.on('data', d => { log += d.toString(); });

const api = async (path, cookie, body) => {
  const res = await fetch(origin + path, {
    method: body ? 'POST' : 'GET',
    headers: { cookie, ...(body ? { origin, 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

try {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(origin + '/login'); if (r.status > 0) break; } catch {}
    if (child.exitCode !== null) throw new Error('Server exited: ' + log);
    await delay(250);
  }

  const { host, guest, free, pending } = fixture.cookies;
  const { subjectId, chapterId, generalId } = fixture.ids;

  // 1. Entitlement & approval gating
  assert.equal((await api('/api/student/community', free)).status, 403, 'Free student denied Community');
  assert.equal((await api('/api/student/community', pending)).status, 403, 'Pending student denied Community');
  assert.equal((await api('/api/student/battles', free, { action: 'create' })).status, 403, 'Free student denied Battle');

  // 2. Two-account Community Hub: send, idempotency, reply, react, edit/delete ownership
  const reqId = randomUUID();
  const sent1 = await api('/api/student/community', host, { action: 'send', space: generalId, requestId: reqId, body: 'Hello from Student A' });
  const sent2 = await api('/api/student/community', host, { action: 'send', space: generalId, requestId: reqId, body: 'Hello from Student A' });
  assert.equal(sent1.status, 200, JSON.stringify(sent1.data));
  assert.equal(sent1.data.id, sent2.data.id, 'Idempotent message send');

  const histB = await api(`/api/student/community?space=${generalId}`, guest);
  assert.equal(histB.status, 200);
  assert.ok(histB.data.messages.some(m => m.id === sent1.data.id && m.body === 'Hello from Student A'));

  const replyB = await api('/api/student/community', guest, { action: 'send', space: generalId, requestId: randomUUID(), body: 'Reply from Student B', parent: sent1.data.id });
  assert.equal(replyB.status, 200);
  assert.equal((await api('/api/student/community', guest, { action: 'react', space: generalId, message: sent1.data.id, emoji: '👍', add: true })).status, 200);
  assert.equal((await api('/api/student/community', host, { action: 'edit', space: generalId, message: replyB.data.id, body: 'Hijack' })).status, 403, 'Cannot edit another student message');

  // 3. Two-account Study Room: private room, invite, join, authoritative timer start/pause/resume/reset, owner-only enforcement
  const room = await api('/api/student/community', host, { action: 'createRoom', name: 'Private Room', description: 'Exam prep', subject: subjectId, chapter: chapterId, visibility: 'private', capacity: 4 });
  assert.equal(room.status, 200);
  const roomId = room.data.id;
  assert.equal((await api(`/api/student/community?space=${roomId}`, guest)).status, 404, 'Non-member cannot view private room');

  const inv = await api('/api/student/community', host, { action: 'room', space: roomId, operation: 'invite' });
  const token = new URL(inv.data.invite, origin).searchParams.get('invite');
  assert.equal((await api('/api/student/community', guest, { action: 'join', space: roomId, token })).status, 200);

  const started = await api('/api/student/community', host, { action: 'roomTimer', space: roomId, operation: 'start', duration: 1500 });
  assert.equal(started.status, 200);
  assert.equal(started.data.state, 'running');
  assert.equal((await api('/api/student/community', guest, { action: 'roomTimer', space: roomId, operation: 'pause' })).status, 403, 'Non-owner cannot control timer');
  assert.equal((await api(`/api/student/community?space=${roomId}`, guest)).data.roomTimer.state, 'running', 'Guest sees server timer state');
  assert.equal((await api('/api/student/community', host, { action: 'roomTimer', space: roomId, operation: 'pause' })).data.state, 'paused');
  assert.equal((await api('/api/student/community', host, { action: 'roomTimer', space: roomId, operation: 'resume' })).data.state, 'running');
  assert.equal((await api('/api/student/community', host, { action: 'roomTimer', space: roomId, operation: 'reset' })).data.state, 'idle');

  // 4. Two-player Battle Arena: create, join, ready, identical question, submit answers, server scoring, persisted results
  const battle = await api('/api/student/battles', host, { action: 'create', requestId: randomUUID(), subject: subjectId, difficulty: 'medium', count: 5, timer: 30, visibility: 'public' });
  assert.equal(battle.status, 200);
  const bId = battle.data.id;
  assert.equal((await api('/api/student/battles', guest, { action: 'join', room: bId })).status, 200);
  await api('/api/student/battles', host, { action: 'ready', room: bId });
  const readyG = await api('/api/student/battles', guest, { action: 'ready', room: bId });
  assert.equal(readyG.data.status, 'active');
  assert.equal(readyG.data.question.question, 'Sample question 1');

  await api('/api/student/battles', host, { action: 'answer', room: bId, round: 0, choice: 1 });
  const doneG = await api('/api/student/battles', guest, { action: 'answer', room: bId, round: 0, choice: 2 });
  assert.equal(doneG.data.status, 'completed');
  assert.equal(doneG.data.scores[fixture.ids.hostId], 10);
  assert.equal(doneG.data.scores[fixture.ids.guestId], 0);
  const stateH = await api(`/api/student/battles?room=${bId}`, host);
  assert.deepEqual(stateH.data.scores, doneG.data.scores, 'Both players see identical persisted server scores');

  console.log('PASS: local automated two-account Community, Study Room timer, Battle Arena, and entitlement integration.');
} finally {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
  await fixture.close();
}

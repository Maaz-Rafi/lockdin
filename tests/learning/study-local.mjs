// Real app, Storage, Auth and PostgreSQL. The target is limited to the disposable local Supabase stack.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect as baseExpect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { ADMIN_COOKIE, hashPassword, issuePasswordSession } from '../../src/lib/auth/password.mjs';
const settings = JSON.parse(
  (
    await readFile('test-results/chapter-supabase/status.private.json', 'utf8')
  ).replace(/^\uFEFF/, ''),
);
const url = settings.API_URL;
assert.equal(new URL(url).origin, 'http://127.0.0.1:55481');
const key = settings.SERVICE_ROLE_KEY;
const publicKey = settings.ANON_KEY;
assert.ok(key && publicKey, 'Local Supabase credentials unavailable');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const db = createClient(url, key, options);
const anon = createClient(url, publicKey, options);
const origin = 'http://localhost:3018';
const expect = baseExpect.configure({ timeout: 30000 });
const run = randomUUID().slice(0, 8);

const ok = ({ data, error }) => {
  if (error) throw new Error('Local database operation failed (' + (error.code || error.status) + ')');
  return data;
};
async function student(label) {
  const email = `chapter-test-${run}-${label}@example.invalid`;
  const { user } = ok(
    await db.auth.admin.createUser({ email, email_confirm: true }),
  );
  assert.match(user.id, /^[0-9a-f-]{36}$/);
  const sql = `insert into auth.identities(id,provider_id,user_id,identity_data,provider,created_at,updated_at)
    values(gen_random_uuid(),'${user.id}','${user.id}',jsonb_build_object('sub','${user.id}','email','${email}','email_verified',true),'google',now(),now());`;
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_chapter-supabase',
      'psql',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      input: sql,
      stdio: ['pipe', 'ignore', 'pipe'],
      timeout: 15000,
    },
  );
  ok(
    await db.from('profiles').update({ status: 'approved' }).eq('id', user.id),
  );
  ok(await db.from('student_introduction').insert({student_id:user.id,outcome:'skipped'}));
  ok(
      await db.from('subscription_entitlements').insert({
        student_id: user.id,
        starts_at: new Date(Date.now() - 60000).toISOString(),
        expires_at: new Date(Date.now() + 7200000).toISOString(),
        granted_by: 'isolated test',
      }),
    );
  const { properties } = ok(
    await db.auth.admin.generateLink({ type: 'magiclink', email }),
  );
  const { session } = ok(
    await anon.auth.verifyOtp({
      type: 'magiclink',
      token_hash: properties.hashed_token,
    }),
  );
  const encoded =
    'base64-' + Buffer.from(JSON.stringify(session)).toString('base64url');
  const name = 'sb-127-auth-token';
  const segments = encoded.match(/.{1,3000}/g);
  const cookies = segments.map((value, i) => ({
    name: segments.length === 1 ? name : `${name}.${i}`,
    value,
    url: origin,
  }));
  return {
    id: user.id,
    cookies,
    cookie: cookies.map((item) => `${item.name}=${item.value}`).join('; '),
    session,
  };
}

const workerToken = randomBytes(32).toString('hex');
const localAdmin = {email:'isolated-admin@example.invalid',passwordHash:await hashPassword(randomBytes(20).toString('hex')),secret:randomBytes(32).toString('hex')};
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: publicKey,
  SUPABASE_SERVICE_ROLE_KEY: key,
  NEXT_PUBLIC_APP_URL: origin,
  ADMIN_EMAIL:localAdmin.email, ADMIN_PASSWORD_HASH:localAdmin.passwordHash, ADMIN_SESSION_SECRET:localAdmin.secret,
  GEMINI_API_KEY: 'synthetic-local-only',
  LOCKDIN_AI_PROVIDER: 'gemini',
  MEMBERSHIP_AI_MODE: 'synthetic',
  MEMBERSHIP_AI_USER_REQUESTS: '100',
  MEMBERSHIP_AI_USER_TOKENS: '10000000',
  MEMBERSHIP_AI_SHARED_REQUESTS: '1000',
  MEMBERSHIP_AI_SHARED_TOKENS: '100000000',
  LEARNING_WORKER_TOKEN_HASH: createHash('sha256').update(workerToken).digest('hex'),
  LOCKDIN_MODEL_FIXTURE: 'enabled',
  NODE_OPTIONS: `--import ${pathToFileURL(resolve('tests/learning/model-fixture.mjs')).href}`,
};
const child = spawn(process.execPath,
  ['node_modules/next/dist/bin/next', 'dev', '--webpack', '--port', '3018'],
  { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = '';
for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { log += data; });
let browser;
const chat = '/api/study-companion/chat';
const notes = '/api/student/study-notes';
async function call(path, user, input, { method = 'POST', from = origin, accept = 'application/json' } = {}) {
  return fetch(origin + path, {
    method, headers: { cookie: user.cookie, origin: from, accept, 'Content-Type': 'application/json' },
    body: input && JSON.stringify(input), signal: AbortSignal.timeout(240000),
  });
}
async function json(path, user, input, status = 200, options) {
  const response = await call(path, user, input, options);
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  return data;
}
launchRun: try {
  for (let attempt = 0; !log.includes('Ready'); attempt++) {
    if (child.exitCode !== null || attempt > 480) throw new Error('Local app did not start. ' + log);
    await delay(250);
  }
  const owner = await student('owner');
  const other = await student('other');
  const subject = ok(await db.from('subjects').insert({
    name: `Anthropology fixture ${run}`, code: `FIX-${run}`, slug: `anthropology-fixture-${run}`, semester: 1, status: 'published',
  }).select('id,name,code').single());
  const chapter = ok(await db.from('units').insert({
    subject_id: subject.id, name: 'What is Anthropology?', unit_number: 1, display_label: '6 & 7', sort_order: 1, status: 'published',
  }).select('id').single());
  if (process.argv.includes('--performance-cache')) {
    const path = '/api/student/learning';
    const read = user => json(path, user, null, 200, { method: 'GET' });
    const manager = '/api/admin/learning/chapters';
    const admin = { cookie: ADMIN_COOKIE + '=' + issuePasswordSession(localAdmin) };
    const draft = (await json(manager, admin, {
      subject_id: subject.id, name: 'Performance cache draft', unit_number: 2, status: 'draft',
    }, 200)).record.id;
    assert.ok(!(await read(owner)).chapters.some(item => item.id === draft));
    const edit = patch => json(manager, admin, { id: draft, ...patch }, 200, { method: 'PATCH' });
    await edit({ status: 'published' });
    assert.equal((await read(other)).chapters.find(item => item.id === draft)?.name, 'Performance cache draft');
    await edit({ name: 'Performance cache update' });
    assert.equal((await read(owner)).chapters.find(item => item.id === draft)?.name, 'Performance cache update');
    await edit({ status: 'archived' });
    assert.ok(!(await read(other)).chapters.some(item => item.id === draft));
    const revision = async () => ok(await db.from('learning_catalog_revision').select('revision').single()).revision;
    const beforeImport = await revision();
    const inserted = ok(await db.from('units').insert({
      subject_id: subject.id, name: 'Direct import', unit_number: 3, status: 'published',
    }).select('id').single()).id;
    assert.notEqual(await revision(), beforeImport);
    assert.ok((await anon.from('learning_catalog_revision').select('revision')).error);
    assert.ok((await read(owner)).chapters.some(item => item.id === inserted));
    ok(await db.from('topics').delete().eq('unit_id', inserted).eq('chapter_coverage', true));
    ok(await db.from('units').delete().eq('id', inserted));
    assert.ok(!(await read(other)).chapters.some(item => item.id === inserted));
    await json(`/api/student/chapter-progress/${chapter.id}`, owner, { completed: true }, 200, { method: 'PATCH' });
    assert.ok((await read(owner)).chapterProgress.includes(chapter.id));
    assert.ok(!(await read(other)).chapterProgress.includes(chapter.id));
    ok(await db.from('subscription_entitlements').update({ revoked_at: new Date().toISOString() }).eq('student_id', other.id));
    assert.equal((await read(other)).paid, false);
    assert.equal((await read(owner)).paid, true);
    const signedOut = await call(path, { cookie: '' }, null, { method: 'GET' });
    assert.equal(signedOut.status, 401);
    assert.match(signedOut.headers.get('cache-control'), /private, no-store/);
    const countBytes = async target => {
      const response = await call(target, owner, null, { method: 'GET' });
      assert.equal(response.status, 200);
      const contents = await response.text();
      return { data: JSON.parse(contents), bytes: Buffer.byteLength(contents) };
    };
    const full = await countBytes(path);
    const dashboard = await countBytes(path + '?view=dashboard');
    assert.deepEqual(dashboard.data, {
      subjects: full.data.subjects,
      chapters: full.data.chapters,
      topics: full.data.topics,
      progress: full.data.progress,
    });
    assert.ok(dashboard.bytes < full.bytes);
    const vaultPath = path + '?view=vault';
    const resourceId = randomUUID();
    const versionId = randomUUID();
    const permission = { approved: true, attribution: 'Synthetic professor', statement: 'Synthetic distribution', download: true };
    await countBytes(vaultPath);
    ok(await db.from('resources').insert({
      id: resourceId, subject_id: subject.id, unit_id: chapter.id, title: 'Synthetic Vault audit',
      category: 'professor', file_kind: 'pdf', requires_subscription: false, distribution_approved: true,
      distribution_permission: permission.statement, source_attribution: permission.attribution,
    }));
    ok(await db.from('resource_versions').insert({
      id: versionId, resource_id: resourceId, original_path: versionId + '/fixture.pdf',
      file_name: 'fixture.pdf', mime_type: 'application/pdf', file_size: 100, page_count: 1, status: 'ready',
      permission: { ...permission, actor: 'synthetic-admin', recorded_at: new Date().toISOString() },
    }));
    ok(await db.from('resources').update({ active_version_id: versionId }).eq('id', resourceId));
    const material = patch => json('/api/admin/resources/materials', admin, { resourceId, ...patch }, 200, { method: 'PATCH' });
    const readVault = async user => (await json(vaultPath, user, null, 200, { method: 'GET' })).resources.find(row => row.id === resourceId);
    await material({ status: 'published' });
    const published = await readVault(other);
    assert.equal(published.downloadable, true);
    assert.equal(published.accessible, true);
    assert.equal('active_version' in published, false);
    const vault = await countBytes(vaultPath);
    const fullWithResource = await countBytes(path);
    assert.deepEqual(vault.data.resources, fullWithResource.data.resources);
    await material({ title: 'Edited synthetic Vault audit', permission: { ...permission, download: false } });
    const edited = await readVault(other);
    assert.equal(edited.title, 'Edited synthetic Vault audit');
    assert.equal(edited.downloadable, false);
    await json(`/api/student/resources/${resourceId}/download`, other, null, 403, { method: 'GET' });
    await material({ status: 'archived' });
    assert.equal(await readVault(owner), undefined);
    await json(`/api/student/resources/${resourceId}/manifest`, owner, null, 403, { method: 'GET' });
    console.log(`Dashboard catalog payload: ${dashboard.bytes} bytes, compared with ${full.bytes} bytes for the full catalog.`);
    console.log(`Vault payload: ${vault.bytes} bytes, compared with ${fullWithResource.bytes} bytes for the full catalog. PASS warm resource publish, rename, permission revocation and archive.`);
    console.log('PASS warm catalog invalidation, per-account progress, immediate membership revocation and signed-out denial.');
    break launchRun;
  }
  if (process.argv.includes('--performance-capacity')) {
    const students = [owner, other];
    // Provision accounts before applying the browsing workload.
    while (students.length < 30) students.push(await student('capacity-' + students.length));
    const full = '/api/student/learning';
    const vault = full + '?view=vault';
    const dashboard = full + '?view=dashboard';
    const get = { method: 'GET' };
    const sample = async (path, user) => {
      const start = performance.now();
      const response = await call(path, user, null, get);
      const bytes = (await response.arrayBuffer()).byteLength;
      return { status: response.status, bytes, ms: Math.round(performance.now() - start) };
    };
    const percentile = (rows, p) => rows.map(row => row.ms).sort((a, b) => a - b)[Math.ceil(rows.length * p) - 1];
    for (const path of [full, vault, dashboard, '/api/student/focus', '/api/student/xp']) {
      assert.equal((await sample(path, owner)).status, 200);
    }
    for (const size of [5, 15, 30]) {
      for (const view of [full, vault, vault, full]) {
        const elapsed = performance.now();
        const groups = await Promise.all(students.slice(0, size).map(async (user, i) => {
          const [catalog, ...background] = await Promise.all([
            sample(i % 3 === 0 ? dashboard : view, user),
            sample('/api/student/focus', user),
            sample('/api/student/xp', user),
          ]);
          return { catalog, background };
        }));
        const catalog = groups.map(group => group.catalog);
        const requests = groups.flatMap(group => [group.catalog, ...group.background]);
        console.log(JSON.stringify({
          view: view === full ? 'full catalog' : 'projected Vault', students: size, requests: requests.length,
          errors: requests.filter(row => row.status !== 200).length, batchMs: Math.round(performance.now() - elapsed),
          catalogP50Ms: percentile(catalog, .5), catalogP95Ms: percentile(catalog, .95), requestP95Ms: percentile(requests, .95),
        }));
        assert.ok(requests.every(row => row.status === 200));
      }
    }
    break launchRun;
  }
  if (process.argv.includes('--updates')) {
    const {testUpdates}=await import('./updates-local.mjs');
    browser=await chromium.launch({channel:'msedge',headless:true});
    const admin={cookie:ADMIN_COOKIE+'='+issuePasswordSession(localAdmin)};
    await testUpdates({admin,owner,other,student,subject,chapter,db,run,json,call,origin,url,publicKey,browser,expect,ok});
    break launchRun;
  }
  if (process.argv.includes('--rescue')) {
    const {testRescue}=await import('./rescue-local.mjs');
    browser=await chromium.launch({channel:'msedge',headless:true});
    const admin={cookie:ADMIN_COOKIE+'='+issuePasswordSession(localAdmin)};
    await testRescue({owner,other,admin,subject,chapter,db,json,call,browser,expect,origin,ok,workerToken});
    break launchRun;
  }
  if (process.argv.includes('--hub')) {
    const { testCommunity } = await import('./community-local.mjs');
    browser = await chromium.launch({ channel: 'msedge', headless: true, args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'] });
    const admin = {cookie:ADMIN_COOKIE+'='+issuePasswordSession(localAdmin)};
    await testCommunity({admin,owner,other,student,subject,chapter,db,run,json,call,workerToken,origin,url,publicKey,browser,expect});
    break launchRun;
  }
  if (process.argv.includes('--ranked-xp')) {
    const doubts = '/api/student/doubts';
    const quiz = '/api/student/quiz-arena';
    const get = { method: 'GET' };
    const totals = async user => (await json('/api/student/xp',user,null,200,get)).xp;
    const asker = owner;
    const solver = other;
    const alternate = await student('alternate');
    for (const [user,nickname] of [[asker,'Ranked Asker '+run],[solver,'Ranked Solver '+run],[alternate,'Ranked Alternate '+run]]) {
      ok(await db.from('profiles').update({ nickname,is_public:user.id!==alternate.id }).eq('id',user.id));
    }
    const base = { action:'create', subjectId:subject.id, title:'How do ethnographers compare interviews?', content:'What do researchers do with contradictory accounts?', tags:'ethnography' };
    const requestId = randomUUID();
    const [firstPost, samePost] = await Promise.all([1,2].map(()=>json(doubts,asker,{...base,id:requestId},201)));
    assert.equal(firstPost.id,samePost.id);
    const posts = [firstPost,...await Promise.all(Array.from({length:3},(_,index)=>json(doubts,asker,{...base,title:base.title+' '+index},201)))];
    assert.equal(await totals(asker),60);
    const rows = ok(await db.from('student_xp_awards').select('source_id').eq('student_id',asker.id).eq('kind','doubt_asked'));
    const id = rows[0].source_id;
    assert.ok(posts.some(post=>post.id===id));
    await json(doubts,solver,{...base,action:'edit',id},404);
    await json(doubts,solver,{action:'delete',id},403);
    await json(doubts,solver,{action:'reply',id,content:'They compare the accounts and look for shared patterns.'},201);
    await json(doubts,alternate,{action:'reply',id,content:'They compare what people say with observed behaviour.'},201);
    await json(doubts,asker,{action:'reply',id,content:'I found an answer myself.'},201);
    const thread = () => json(doubts+'?id='+id,asker,null,200,get);
    const answers = (await thread()).replies;
    const accept = reply => json(doubts,asker,{action:'resolve',id,resolved:true,replyId:reply.id});
    await accept(answers.find(reply=>reply.own));
    assert.equal(await totals(asker),60);
    const first = answers.find(reply=>reply.content.includes('shared patterns'));
    const second = answers.find(reply=>reply.content.includes('observed behaviour'));
    await Promise.all([accept(first),accept(first)]);
    assert.equal(await totals(solver),100);
    await json(doubts,asker,{...base,action:'edit',id,title:'Ethnography fieldwork correction'});
    const edited = await thread();
    assert.equal(edited.posts[0].accepted_id,first.id);
    assert.equal(edited.replies.length,3);
    assert.equal(await totals(asker),60);
    await accept(second);
    assert.equal(await totals(solver),0);
    assert.equal(await totals(alternate),100);
    assert.ok(!(await json('/api/student/xp?leaderboard=1',asker,null,200,get)).ranking.some(row=>row.nickname==='Ranked Alternate '+run));
    await json(doubts,asker,{action:'resolve',id,resolved:false});
    assert.equal(await totals(alternate),0);
    await accept(first);

    const cutoff = await db.from('community_posts').insert([
      '2026-10-10T18:29:59Z','2026-10-10T18:30:00Z',
    ].flatMap((created_at,day)=>Array.from({length:4},(_,index)=>({
      kind:'doubt', subject_id:subject.id, author_id:alternate.id, status:'published',display_name:'Test student',
      title:`Midnight fixture ${day} ${index}`,content:'Isolated calendar fixture.',created_at,
    }))));
    ok(cutoff);
    assert.equal(await totals(alternate),120);
    const topic = ok(await db.from('topics').insert({ unit_id:chapter.id, name:'Methods evidence', status:'published',
      description:'Ethnographers compare interviews and observation to understand social practices.' }).select('id').single());
    const quizId = randomUUID();
    const selection = { subjectId:subject.id, chapterId:chapter.id, difficulty:'easy', count:2 };
    const result = { chapterIds:[chapter.id], sources:{ '[S1]':{ id:topic.id,title:'Methods evidence',version:null,page:null,chapter:chapter.id } },
      questions:[0,1].map((correctIndex,index)=>({ question:'Methods question '+index,options:['Interviews','Observation','Ledger','Orbit'],
        correctIndex, explanation:'Study practices in context.',citation:'[S1]',general:false })) };
    for (const user of [asker,solver]) ok(await db.from('quiz_arena_requests').insert({
      student_id:user.id,request_id:quizId,selection,free:true,lease_until:new Date().toISOString(),result,
    }));
    const open = () => json(quiz,asker,{...selection,requestId:quizId});
    const opened = await open();
    assert.deepEqual(opened.feedback,{});
    assert.ok(opened.questions.every(question=>!('correct_answer' in question)&&!('explanation' in question)));
    await json(quiz,alternate,{action:'answer',requestId:quizId,index:0,choice:0},404);
    await json(quiz,asker,{action:'finish',requestId:quizId},409);
    const submitted = await json(quiz,asker,{action:'answer',requestId:quizId,index:0,choice:0});
    assert.equal(submitted.correctAnswer,0);
    assert.equal((await json(quiz,asker,{action:'answer',requestId:quizId,index:0,choice:3})).choice,0);
    assert.equal((await open()).feedback[0].choice,0);
    assert.equal(await totals(asker),60);
    await json(quiz,asker,{action:'answer',requestId:quizId,index:1,choice:3});
    const finish = () => json(quiz,asker,{action:'finish',requestId:quizId});
    const completions = await Promise.all([finish(),finish(),finish()]);
    assert.ok(completions.every(item=>item.score===1&&item.xp===10));
    assert.equal(await totals(asker),70);
    for (const [index,choice] of [[0,0],[1,1]]) await json(quiz,solver,{action:'answer',requestId:quizId,index,choice});
    await json(quiz,solver,{action:'finish',requestId:quizId});
    assert.equal(await totals(solver),120);
    const zeroId = randomUUID();
    ok(await db.from('quiz_arena_requests').insert({
      student_id:alternate.id,request_id:zeroId,selection,free:false,lease_until:new Date().toISOString(),result,
    }));
    for (const index of [0,1]) await json(quiz,alternate,{action:'answer',requestId:zeroId,index,choice:3});
    assert.equal((await json(quiz,alternate,{action:'finish',requestId:zeroId})).xp,0);
    assert.equal(await totals(alternate),120);
    ok(await db.from('profiles').update({is_public:true}).eq('id',alternate.id));
    const tied = (await json('/api/student/xp?leaderboard=1',asker,null,200,get)).ranking;
    assert.equal(tied.find(row=>row.nickname==='Ranked Solver '+run).rank,tied.find(row=>row.nickname==='Ranked Alternate '+run).rank);
    await json(doubts,asker,{action:'delete',id});
    assert.equal(await totals(asker),50);
    assert.equal(await totals(solver),20);
    await json(doubts+'?id='+id,solver,null,404,get);
    await json(doubts,solver,{action:'like',id,liked:true},404);
    await json(doubts,solver,{action:'reply',id,content:'Too late.'},404);
    await json(doubts,asker,{action:'resolve',id,resolved:true},404);
    assert.ok(!(await json('/api/student/search?q=fieldwork%20correction',solver,null,200,get)).results.some(item=>item.href.includes(id)));
    await json(doubts,asker,{...base,title:'Fifth doubt'},201);
    assert.equal(await totals(asker),50);
    ok(await db.from('profiles').update({is_public:true}).eq('id',alternate.id));
    const ranking = (await json('/api/student/xp?leaderboard=1',asker,null,200,get)).ranking;
    assert.ok(ranking.some(row=>row.own&&row.xp===50));
    assert.ok(ranking.some(row=>row.nickname==='Ranked Solver '+run&&row.xp===20));

    browser = await chromium.launch({channel:'msedge',headless:true});
    const context = await browser.newContext({viewport:{width:390,height:850}});
    await context.addCookies(asker.cookies);
    const page = await context.newPage();
    const another = posts.find(post=>post.id!==id);
    await page.goto(origin+'/doubts?id='+another.id);
    await page.getByRole('button',{name:'Edit doubt'}).click();
    const title = page.getByRole('textbox',{name:'Title'});
    await expect(title).toHaveValue(/^How do ethnographers/);
    await title.fill('Edited from the mobile browser');
    await page.getByRole('button',{name:'Save changes'}).click();
    await expect(page.getByRole('heading',{name:'Edited from the mobile browser'})).toBeVisible();
    await page.goto(origin+'/quiz');
    await page.getByRole('button',{name:'Reopen free quiz'}).click();
    await expect(page.getByText('Practice Complete!')).toBeVisible();
    await expect(page.getByTestId('quiz-xp-award')).toHaveText('+10');
    await page.goto(origin+'/leaderboard');
    await expect(page.getByRole('heading',{name:'XP Leaderboard'})).toBeVisible();
    await expect(page.getByTestId('navbar-total-xp')).toHaveText('50');
    console.log('PASS ranked XP, ownership, India midnight cutoff, acceptance changes, grading, reload and leaderboard.');
    break launchRun;
  }
  if (process.argv.includes('--community-quiz')) {
    const get = { method: 'GET' };
    const doubts = '/api/student/doubts';
    const toppers = '/api/student/toppers';
    const quizzes = '/api/student/quiz-arena';
    const focus = '/api/student/focus';
    const globalSearch = '/api/student/search';
    const patch = { method: 'PATCH' };
    const doubtTitle = 'Why does ethnography use interviews? '+run;
    const created = await json(doubts, owner, { action:'create', subjectId:subject.id, title:doubtTitle, content:'How do interviews complement observation?' }, 201);
    const id = created.id;
    assert.equal((await json(doubts + '?filter=mine', owner, null, 200, get)).posts[0].id, id);
    assert.ok(!(await json(doubts + '?filter=mine', other, null, 200, get)).posts.some(post => post.id === id));
    assert.ok((await json(doubts + '?filter=open', owner, null, 200, get)).posts.some(post => post.id === id));
    const likes = await Promise.all(Array.from({ length:4 }, () => json(doubts, other, { action:'like', id, liked:true })));
    assert.ok(likes.every(result => result.likes === 1));
    assert.equal((await json(doubts, owner, { action:'like', id, liked:true })).likes, 2);
    assert.equal((await json(doubts, other, { action:'like', id, liked:false })).likes, 1);
    await json(doubts, other, { action:'reply', id, content:'Interviews help explain what participants mean.' }, 201);
    const discussion = await json(doubts + '?id=' + id, owner, null, 200, get);
    const replyId = discussion.replies[0].id;
    assert.ok(!(await json(doubts + '?filter=open', owner, null, 200, get)).posts.some(post => post.id === id));
    await json(doubts, other, { action:'resolve', id, resolved:true, replyId }, 403);
    await json(doubts, owner, { action:'resolve', id, resolved:true, replyId });
    assert.equal((await json(doubts + '?filter=resolved', other, null, 200, get)).posts[0].accepted_id, replyId);
    await json(doubts, owner, { action:'resolve', id, resolved:false });
    const search = await json(globalSearch + '?q=ethnography', other, null, 200, get);
    assert.ok(search.results.some(row => row.href === '/doubts?id=' + id));

    const top = (await json(toppers, owner, null, 200, get)).posts[0].id;
    const topUrl = toppers + '?id=' + top;
    await json(toppers, owner, { action:'reply', id:top, content:'Useful revision advice.' }, 201);
    const comment = (await json(topUrl, owner, null, 200, get)).replies.find(row => row.content === 'Useful revision advice.');
    await json(toppers, other, { action:'reply', id:top, parentId:comment.id, content:'I tried this too.' }, 201);
    await json(toppers, other, { action:'deleteReply', id:top, replyId:comment.id }, 404);
    await json(toppers, owner, { action:'deleteReply', id:top, replyId:comment.id });
    const replies = (await json(topUrl, other, null, 200, get)).replies;
    assert.ok(replies.some(row => row.id === comment.id && row.content === null));
    assert.ok(replies.some(row => row.parent_id === comment.id && row.content === 'I tried this too.'));
    const pending = await json(toppers, owner, { action:'create', subjectId:subject.id, title:'Unpublished Peer Advice', content:'Keep a revision notebook.' }, 201);
    await json(toppers + '?id=' + pending.id, other, null, 404, get);
    assert.ok(!(await json(globalSearch + '?q=unpublished', other, null, 200, get)).results.some(row => row.href.includes(pending.id)));
    assert.ok((await anon.from('community_posts').select('id')).error);

    const prior = await json(focus, owner, null, 200, get);
    await json('/api/student/chapter-progress/' + chapter.id, owner, { completed:true }, 200, patch);
    assert.equal((await json(focus, owner, null, 200, get)).completed, prior.completed + 1);
    assert.equal((await json(focus, other, null, 200, get)).completed, 0);
    await json('/api/student/chapter-progress/' + chapter.id, owner, { completed:false }, 200, patch);
    assert.equal((await json(focus, owner, null, 200, get)).completed, prior.completed);

    ok(await db.from('subjects').update({ name:'Fixture Quota ' + run }).eq('id',subject.id));
    const second = ok(await db.from('units').insert({ subject_id:subject.id,name:'Field Methods',unit_number:2,status:'published' }).select('id').single());
    const settings = { subjectId:subject.id, chapterId:'all', difficulty:'hard', count:5, requestId:randomUUID() };
    ok(await db.from('subscription_entitlements').update({ revoked_at:new Date().toISOString() }).eq('student_id',owner.id));
    assert.equal((await json(quizzes, owner, null, 200, get)).paid, false);
    await json(quizzes, owner, settings, 422);
    assert.equal((await json(quizzes, owner, null, 200, get)).freeUsed, false);
    ok(await db.from('topics').insert([chapter,second].map((row,index) => ({
      unit_id:row.id, name:'Published concept ' + index, status:'published',
      description:'Shared practices are transmitted within communities through repeated interactions. Participants describe the meanings they attach to their routines.',
    }))));
    await json(quizzes, owner, settings, 429);
    assert.equal((await json(quizzes, owner, null, 200, get)).freeUsed, false);
    const jobs = await Promise.all([settings,{...settings,requestId:randomUUID()}].map(input => call(quizzes,owner,input)));
    const successIndex = jobs.findIndex(result => result.status === 200);
    assert.equal(jobs.filter(result => result.status === 200).length, 1);
    assert.ok([403,409].includes(jobs[1-successIndex].status));
    const generated = await jobs[successIndex].json();
    assert.equal(generated.questions.length, 5);
    assert.equal(new Set(generated.questions.map(question => question.chapterId)).size, 2);
    assert.ok(generated.questions.every(question => question.difficulty === 'hard'));
    const status = await json(quizzes,owner,null,200,get);
    assert.equal(status.freeUsed, true);
    assert.deepEqual(await json(quizzes,owner,status.saved), generated);
    await json(quizzes,owner,{...settings,requestId:randomUUID()},403);
    const paid = await json(quizzes,other,{...settings,requestId:randomUUID(),chapterId:chapter.id,difficulty:'easy',count:10});
    assert.equal(paid.questions.length,10);
    ok(await db.from('subscription_entitlements').update({ revoked_at:new Date().toISOString() }).eq('student_id',other.id));
    await json(quizzes,other,{...settings,requestId:paid.requestId,chapterId:chapter.id,difficulty:'easy',count:10},403);
    console.log('PASS: mocked Quiz Arena quota recovery, free allowance, concurrent reservations and subscription revocation.');
    if (process.argv.includes('--quiz-api-only')) break launchRun;

    browser = await chromium.launch({ channel:'msedge',headless:true });
    const context = await browser.newContext({ viewport:{ width:1440,height:900 } });
    await context.addCookies(owner.cookies);
    const page = await context.newPage();
    await page.goto(origin + '/dashboard');
    const searchBox = page.getByRole('combobox',{name:'Search for study content'});
    await expect(async () => {
      await page.keyboard.press('Control+k');
      await expect(searchBox).toBeVisible({timeout:1000});
    }).toPass({timeout:20000});
    await searchBox.fill('ethnography');
    const result = page.getByRole('option',{name:doubtTitle});
    await expect(result).toBeVisible();
    await result.click();
    await expect(page.getByRole('heading',{name:doubtTitle})).toBeVisible();
    await page.goto(origin + '/quiz?subject=anthropology-fixture-' + run);
    await expect(page.getByRole('combobox',{name:'Subject',exact:true})).toHaveValue(subject.id);
    await expect(page.getByRole('combobox',{name:'Chapter',exact:true})).toHaveValue('all');
    await expect(page.getByRole('link',{name:'Subscribe for more quizzes'})).toBeVisible();
    console.log('PASS community persistence and ownership, duplicate likes, search, Daily Focus, Gemini quiz coverage, free allowance, retries, and subscription revocation.');
    break launchRun;
  }
  const progress = `/api/student/chapter-progress/${chapter.id}`;
  await json(progress, owner, { completed: true }, 200, { method: 'PATCH' });
  const catalog = '/api/student/learning';
  assert.ok((await json(catalog, owner, null, 200, { method: 'GET' })).chapterProgress.includes(chapter.id));
  assert.ok(!(await json(catalog, other, null, 200, { method: 'GET' })).chapterProgress.includes(chapter.id));
  await json(progress, owner, { completed: false }, 200, { method: 'PATCH' });
  assert.ok(!(await json(catalog, owner, null, 200, { method: 'GET' })).chapterProgress.includes(chapter.id));

  const title = `Culture fixture ${run}`;
  const resourceId = randomUUID();
  const versionId = randomUUID();
  ok(await db.from('resources').insert({
    id: resourceId, title, subject_id: subject.id, unit_id: chapter.id,
    distribution_approved: true, distribution_permission: 'Local fixture',
  }));
  ok(await db.from('resource_versions').insert({
    id: versionId, resource_id: resourceId, original_path: versionId + '/fixture.pdf',
    file_name: 'fixture.pdf', mime_type: 'application/pdf', file_size: 100,
    page_count: 9, status: 'ready',
  }));
  ok(await db.from('resources').update({ status: 'published', active_version_id: versionId }).eq('id', resourceId));
  ok(await db.from('document_chunks').insert(Array.from({ length: 9 }, (_, index) => ({
    resource_id: resourceId, version_id: versionId, page_number: index + 1,
    chunk_index: index, content: index === 8 ? 'Social adaptation responds to changing social practices.' : 'Social norms provide structure and continuity.',
  }))));
  const denied = await anon.rpc('study_passages', { p_versions: [versionId], p_question: 'social', p_overview: true });
  assert.ok(denied.error, 'Anonymous retrieval must be denied');
  const ranked = ok(await db.rpc('study_passages', { p_versions: [versionId], p_question: "What's social adaptation?", p_overview: false }));
  assert.equal(ranked[0].page_number, 9);
  const last = ok(await db.from('units').insert([
    { subject_id: subject.id, name: 'Unreadable chapter', unit_number: 2, sort_order: 2, status: 'published' },
    { subject_id: subject.id, name: 'Social Stratification', unit_number: 3, sort_order: 3, status: 'published' },
  ]).select('id,name')).find(row => row.name === 'Social Stratification');
  const lastResource = randomUUID();
  const lastVersion = randomUUID();
  ok(await db.from('resources').insert({
    id: lastResource, title: 'Stratification fixture', subject_id: subject.id, unit_id: last.id,
    distribution_approved: true, distribution_permission: 'Local fixture',
  }));
  ok(await db.from('resource_versions').insert({
    id: lastVersion, resource_id: lastResource, original_path: lastVersion + '/fixture.pdf',
    file_name: 'fixture.pdf', mime_type: 'application/pdf', file_size: 100, page_count: 2, status: 'ready',
  }));
  ok(await db.from('document_chunks').insert({
    resource_id: lastResource, version_id: lastVersion, page_number: 2, chunk_index: 0, content: 'Stratification concerns the distribution of power across groups.',
  }));
  ok(await db.from('resources').update({ status: 'published', active_version_id: lastVersion }).eq('id', lastResource));
  const privateIndex = { p_versions: [versionId], p_part: 1, p_parts: 1, p_limit: 3 };
  assert.ok((await anon.rpc('study_pack_evidence', privateIndex)).error);
  assert.ok((await anon.from('study_packs').select('id')).error);
  const [sample] = ok(await db.rpc('study_pack_evidence', privateIndex));
  assert.deepEqual(sample.passages.map(passage => passage.page_number), [1, 5, 9]);
  assert.equal(sample.indexed_pages, 9);

  const overview = { question: 'Explain the main concepts in my selected sources. STUDY_FIXTURE_LAST_PAGE',
    selectedResourceIds: [resourceId], requestId: randomUUID() };
  const sourceSearch = await json('/api/study-companion/search', owner, {
    query: 'social adaptation', selectedResourceIds: [resourceId],
  });
  assert.ok(sourceSearch.results.some(item => item.citation.resourceId === resourceId && item.citation.pageNumber === 9));
  assert.match(sourceSearch.results.find(item => item.citation.pageNumber === 9).excerpt, /Social adaptation/);
  assert.match(sourceSearch.sources.find(item => item.id === resourceId).status, /indexed/);
  const emptySearch = await json('/api/study-companion/search', owner, { query: '', selectedResourceIds: [] });
  assert.deepEqual(emptySearch, { results: [], sources: [] });
  const first = await json(chat, owner, overview);
  assert.equal(first.citations[0].pageNumber, 9);
  assert.deepEqual(await json(chat, owner, overview), first);
  assert.equal(ok(await db.from('study_chat_messages').select('id').eq('request_id', overview.requestId)).length, 2);
  const specific = await json(chat, owner, {
    question: 'What is adaptation?', conversationId: first.conversationId, selectedResourceIds: [resourceId], mode: 'quick',
  });
  assert.equal(specific.citations[0].pageNumber, 9);
  const unsupported = await json(chat, owner, { question: 'STUDY_FIXTURE_UNSUPPORTED', selectedResourceIds: [resourceId] });
  assert.equal(unsupported.isGrounded, false);
  const malformed = await json(chat, owner, { question: 'STUDY_FIXTURE_BAD_CITATION', selectedResourceIds: [resourceId] }, 422);
  assert.equal(malformed.code, 'AI_INVALID_CITATIONS');
  for (const toolType of ['flashcards', 'notes', 'revision', 'questions', 'explain_simply', 'problem_solver']) {
    const result = await json('/api/study-companion/studio', other, { toolType, selectedResourceIds: [resourceId] });
    assert.equal(result.artifact.tool_type, toolType);
    assert.equal(result.artifact.citations.length, 1);
  }
  const note = (await json(notes, owner, {
    title: 'Private study source', content: 'Background.\n\nEthnography studies groups through direct observation.',
  })).note;
  await json('/api/study-companion/search', other, { query: 'ethnography', selectedResourceIds: [note.id] }, 403);
  const privateNoteSearch = await json('/api/study-companion/search', owner, {
    query: 'ethnography', selectedResourceIds: [note.id],
  });
  assert.equal(privateNoteSearch.results[0].citation.resourceId, note.id);
  assert.equal(privateNoteSearch.results[0].citation.paragraph, 2);
  const deleteNote = { method: 'DELETE' };
  await json(notes + '?id=' + note.id, other, null, 404, deleteNote);
  await json(notes + '?id=' + note.id, owner, null, 403, { ...deleteNote, from: 'https://example.invalid' });
  await json(notes + '?id=' + resourceId, owner, null, 404, deleteNote);
  await json(chat, other, { question: 'What is ethnography?', selectedResourceIds: [note.id] }, 403);

  const documents = '/api/student/study-documents';
  const history = '/api/study-companion/history';
  const get = { method: 'GET' };
  const original = Buffer.from('Ethnography studies communities through observation. '.repeat(12));
  const ticket = await json(documents, owner, { name: 'Field notes.txt', size: original.length }, 201);
  ok(await anon.storage.from('study-private-originals').uploadToSignedUrl(ticket.path, ticket.token, original, { contentType: 'text/plain' }));
  assert.ok((await anon.storage.from('study-private-originals').download(ticket.path)).error);
  assert.equal((await json(documents, owner, { id: ticket.id })).status, 'queued');
  await json(documents, other, { id: ticket.id }, 404);
  const mime = 'text/plain';
  const processing = spawn(resolve('.venv-worker/Scripts/python.exe'), ['-c', `
from worker.run import api, process
job = api('claim', {'supportedMimes': ['${mime}']}, True)['job']
assert job and job['id'] == '${ticket.id.slice(9)}'
process(job)
`], { env: { ...process.env, WORKER_APP_URL: origin, WORKER_TOKEN: workerToken }, stdio: 'ignore' });
  assert.equal(await new Promise((resolve, reject) => { processing.once('error', reject); processing.once('exit', resolve); }), 0, 'The real worker must process private TXT');
  const docList = await json(documents, owner, null, 200, get);
  assert.equal(docList.documents.find(doc => 'document-' + doc.id === ticket.id)?.status, 'ready');
  assert.ok(!(await json(documents, other, null, 200, get)).documents.some(doc => 'document-' + doc.id === ticket.id));
  const preview = `${documents}/${ticket.id}`;
  const manifest = await json(preview + '/manifest', owner, null, 200, get);
  await json(preview + '/manifest', other, null, 404, get);
  const previewPage = await call(`${preview}/pages/1?version=${manifest.version}`, owner, null, get);
  assert.equal(previewPage.status, 200);
  assert.equal(previewPage.headers.get('content-type'), 'image/jpeg');
  assert.equal(previewPage.headers.get('cache-control'), 'private, no-store');
  assert.ok((await previewPage.arrayBuffer()).byteLength > 1000);

  const privateTurn = await json(chat, owner, { question: 'Explain the material', selectedResourceIds: [ticket.id] });
  const privateSearch = await json('/api/study-companion/search', owner, {
    query: 'communities observation', selectedResourceIds: [ticket.id],
  });
  assert.ok(privateSearch.results.some(item => item.citation.resourceId === ticket.id && item.citation.pageNumber === 1));
  await json('/api/study-companion/search', other, { query: 'communities', selectedResourceIds: [ticket.id] }, 403);
  assert.equal(privateTurn.citations[0].resourceId, ticket.id);
  assert.equal(privateTurn.citations[0].pageNumber, 1);
  await json(chat, other, { question: 'Read the material', selectedResourceIds: [ticket.id] }, 403);
  const historyUrl = history + '?id=' + privateTurn.conversationId;
  const entries = (await json(history, owner, null, 200, get)).conversations;
  assert.equal(entries.find(entry => entry.id === privateTurn.conversationId)?.title, 'Explain the material');
  assert.equal((await json(historyUrl, owner, null, 200, get)).messages.at(-1).citations[0].resourceId, ticket.id);
  await json(historyUrl, other, null, 404, get);
  await json(documents + '?id=' + ticket.id, other, null, 404, { method: 'DELETE' });
  await json(documents + '?id=' + ticket.id, owner, null, 200, { method: 'DELETE' });
  await json(preview + '/manifest', owner, null, 404, get);
  const reopened = await json(historyUrl, owner, null, 200, get);
  assert.equal(reopened.messages[0].content, 'Explain the material');
  assert.match(reopened.messages.at(-1).content, /response is unavailable/);
  assert.deepEqual(reopened.selectedResourceIds, []);

  if (process.argv.includes('--launch-only')) {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await desktop.addCookies(owner.cookies);
    const subjectPage = await desktop.newPage();
    await subjectPage.goto(origin + `/subjects/anthropology-fixture-${run}`, { timeout: 240000 });
    const chapterRow = subjectPage.getByRole('button', { name: /Chapter 6 & 7/ });
    await chapterRow.click();
    await subjectPage.getByRole('checkbox', { name: 'Completed', exact: true }).click();
    await expect(subjectPage.getByText('1/3 chapters completed')).toBeVisible();
    await subjectPage.reload();
    await expect(chapterRow).toContainText('Completed');
    await subjectPage.goto(origin + '/vault');
    await subjectPage.getByRole('combobox', { name: 'Subject', exact: true }).selectOption(subject.id);
    await expect(subjectPage.getByRole('option', { name: /Chapter 6 & 7/ })).toHaveCount(1);
    await subjectPage.getByRole('combobox', { name: 'Chapter', exact: true }).selectOption(chapter.id);
    await expect(subjectPage.getByText(title, { exact: true })).toBeVisible();
    await subjectPage.getByRole('combobox', { name: 'Resource type' }).selectOption('premium_lockdin');
    await expect(subjectPage.getByText(title, { exact: true })).toHaveCount(0);
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 850 } });
      await context.addCookies(owner.cookies);
      const page = await context.newPage();
      await page.goto(origin + '/study-companion', { timeout: 240000 });
      if (width < 700) await page.getByRole('tab', { name: /Sources/ }).click();
      await page.getByRole('button', { name: 'Chat history', exact: true }).click();
      await page.getByRole('button', { name: /Explain the material/ }).click();
      await expect(page.getByText(/This response is unavailable because a source was removed/)).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'Ask about your sources' })).toBeEnabled();
      await context.close();
    }
    console.log('PASS chapter progress, combined labels, Vault filters, signed private upload, real worker and preview, second-account denial, deletion, and desktop/mobile chat history.');
    break launchRun;
  }

  const revoked = await call(chat, other, {
    question: 'STUDY_FIXTURE_STALL', selectedResourceIds: [resourceId],
  }, { accept: 'text/event-stream' });
  const { readEvents } = await import('../../src/lib/learning/sse.mjs');
  let revokedError;
  for await (const event of readEvents(revoked.body)) {
    if (event.phase === 'generating')
      ok(await db.from('subscription_entitlements').update({ revoked_at: new Date().toISOString() }).eq('student_id', other.id));
    if (event.type === 'result') assert.fail('Revoked response was released');
    if (event.type === 'error') revokedError = event.code;
  }
  assert.equal(revokedError, 'SUBSCRIPTION_REQUIRED');

  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies(owner.cookies);
  const page = await context.newPage();
  await page.goto(origin + '/study-companion', { timeout: 240000 });
  const source = page.getByRole('checkbox', { name: 'Select Private study source' });
  const course = page.getByRole('checkbox', { name: `Select ${title}` });
  await expect(course).toBeVisible();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByRole('button', { name: 'My Sources', exact: true }).click();
  await expect(source).toBeVisible();
  await source.click();
  const question = page.getByRole('textbox', { name: 'Ask about your sources' });
  const text = 'What is ethnography? STUDY_FIXTURE_STALL';
  await question.fill(text);
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.locator('[data-panel="chat"]').getByRole('button', { name: 'Stop' }).click();
  await page.locator('[data-panel="chat"]').getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText(text, { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Open citation S1' }).click();
  await expect(page.getByText('Cited paragraph 2')).toBeVisible();
  await page.getByRole('button', { name: 'Close personal note' }).click();
  await page.getByRole('button', { name: 'Source Guide' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Source Guide' }).getByText('Questions to explore')).toBeVisible();
  await page.getByRole('button', { name: 'Close Source Guide' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete source' }).click();
  await expect(source).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Private study source Unavailable/ })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(ok(await db.from('study_personal_sources').select('id').eq('id', note.id)).length, 0);
  await json(chat, owner, { question: 'What is ethnography?', selectedResourceIds: [note.id] }, 403);
  ok(await db.from('learning_rate_limits').delete().eq('key', `ai:${owner.id}`));
  const packs = '/api/study-companion/packs';
  const packPrompt = 'I have an exam tomorrow. Go through all the PDF sources chapter-wise, starting from "What is Anthropology" to the last chapter. Make short notes around 500 words for each chapter.';
  const selection = { action: 'prepare', subjectId: subject.id, selectedResourceIds: [resourceId], scope: 'subject' };
  for (const count of [100, 500, 1000]) {
    const { draft } = await json(packs, owner, { ...selection, question: packPrompt.replace('500', String(count)) });
    assert.deepEqual(draft.chapters.map(chapter => chapter.words), [count, 0, count]);
  }
  const total = await json(packs, owner, { ...selection, question: packPrompt.replace('500 words for each chapter', '501 words total') });
  assert.deepEqual(total.draft.chapters.map(chapter => chapter.words), [251, 0, 250]);
  const split = await json(packs, owner, { ...selection, question: packPrompt.replace('500', '1,200') });
  assert.equal(split.draft.requiresSplit, true);
  assert.deepEqual(split.draft.chapters[0].parts, [600, 600]);
  await json(packs, owner, { ...selection, question: packPrompt.replace('What is Anthropology', 'Nonexistent chapter') }, 422);
  const unresolved = await json(packs, owner, { ...selection, scope: undefined, question: packPrompt });
  assert.equal(unresolved.draft.requiresScope, true);

  const comparison = await json(chat, owner, { question: 'Compare concepts in a table of 100 words', selectedResourceIds: [resourceId], packAware: true });
  assert.match(comparison.answer, /^\| Concept \| Function \|/);
  const { pack } = await json(packs, owner, { ...selection, question: packPrompt + ' STUDY_FIXTURE_PACK_QUOTA STUDY_FIXTURE_PACK_OUTAGE', start: true });
  const phases = [];
  async function step(input, user = owner) {
    const response = await call(packs, user, { action: 'step', id: pack.id, ...input }, { accept: 'text/event-stream' });
    for await (const event of readEvents(response.body)) {
      if (event.type === 'progress') phases.push(event.phase);
      if (event.type === 'result') return event.result;
      if (event.type === 'error') return event;
    }
    assert.fail('Pack step did not finish');
  }
  const firstChapter = await step({ expected: `${chapter.id}:1` });
  assert.equal(firstChapter.result.words, 379);
  assert.ok(phases.includes('retrying'), 'Two provider failures should recover automatically');
  assert.deepEqual(await step({ expected: `${chapter.id}:1` }), firstChapter);
  const paused = await step({ expected: `${last.id}:1` });
  assert.equal(paused.code, 'AI_QUOTA_EXCEEDED');
  await page.reload({ timeout: 240000 });
  await page.getByRole('button', { name: 'Saved study pack' }).click();
  await expect(page.getByText('1 of 2 readable chapters ready')).toBeVisible();
  await expect(page.getByText('379 words generated · target 500')).toBeVisible();
  await page.getByRole('button', { name: 'Resume generation' }).click();
  await expect(page.getByText('2 of 2 readable chapters ready')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open citation S1' })).toBeVisible();
  await page.getByRole('button', { name: 'Expand chapter' }).click();
  await expect(page.getByText('Notes expanded.')).toBeVisible();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await question.fill('Make chapter one shorter, 100 words');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Chapter 1 revised.')).toBeVisible();
  const saved = await json(packs + '?id=' + pack.id, owner, undefined, 200, { method: 'GET' });
  assert.equal(saved.pack.results[`${chapter.id}:1`].words, 100);
  assert.equal(saved.pack.results[`${last.id}:1`].words, 500);
  ok(await db.from('learning_rate_limits').delete().eq('key', `ai:${owner.id}`));
  const priority = await json(chat, owner, { question: 'What are the important topics in chapter 1?', selectedResourceIds: [resourceId, lastResource], packAware: true });
  assert.match(priority.answer, /worth reviewing/);
  assert.equal(priority.citations[0].resourceId, resourceId);
  await page.getByRole('tab', { name: /^Sources/ }).click();
  await page.getByRole('button', { name: 'Shared Library', exact: true }).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.getByRole('checkbox', { name: `Select ${title}` }).click();
  await page.getByRole('tab', { name: 'Chat' }).click();
  await question.fill('Quiz me on this chapter with 2 hard questions');
  await page.getByRole('button', { name: 'Send message' }).click();
  const quiz = page.getByRole('region', { name: 'Study quiz' });
  await expect(quiz.getByText('Question 1 of 2')).toBeVisible();
  await expect(quiz.getByRole('button', { name: 'Open citation S1' })).toHaveCount(0);
  await quiz.getByRole('radio', { name: 'A rock' }).check();
  await quiz.getByRole('button', { name: 'Check answer' }).click();
  await expect(quiz.getByRole('button', { name: 'Open citation S1' })).toBeVisible();
  await quiz.getByRole('button', { name: 'Next question' }).click();
  await quiz.getByRole('radio', { name: 'A customary greeting' }).check();
  await quiz.getByRole('button', { name: 'Check answer' }).click();
  await quiz.getByRole('button', { name: 'See results' }).click();
  await expect(quiz.getByText('Score 1 of 2')).toBeVisible();
  await quiz.getByRole('button', { name: 'Practice missed questions' }).click();
  await expect(quiz.getByText('Question 1 of 1')).toBeVisible();
  await question.fill('What could come up tomorrow?');
  await page.getByRole('button', { name: 'Send message' }).click();
  const practice = page.getByRole('region', { name: 'Exam practice' });
  await practice.getByText('Show suggested answer').click();
  await expect(practice.getByText('Explain expectations and provide one example.', { exact: false })).toBeVisible();
  await question.fill('What is a black hole?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('region', { name: 'General explanation' })).toContainText('gravity prevents light from escaping');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok(await db.from('resources').update({ is_ai_enabled: false }).eq('id', lastResource));
  await json(packs + '?id=' + pack.id, owner, undefined, 403, { method: 'GET' });
  console.log('PASS chapter ranges, length targets, quota pause, reload, mobile resume, revisions, citations and source revocation.');
  console.log('PASS PostgreSQL retrieval, idempotence, follow-up, all Studio tools, citation validation, revocation, retry, note deletion and mobile layout.');
} finally {
  await browser?.close();
  spawnSyncForCleanup(child.pid);
}
function spawnSyncForCleanup(pid) {
  if (pid && child.exitCode === null) {
    try { execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); }
    catch { child.kill(); }
  }
}

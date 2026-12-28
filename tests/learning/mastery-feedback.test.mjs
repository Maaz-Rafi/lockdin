import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

// Runs the real quiz, battle and mastery code. Only the server context, the AI layer and the roadmap planner are replaced.
globalThis.replans = [];
const stub = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const stubs = {
  'server-only': '',
  server: `export class LearningError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }
    export const catalog = async () => ({ subjects: [], chapters: [{ id: 'chapter-1' }], topics: [], resources: [] });
    export const rateLimit = async () => {}; export const studentContext = async () => {};`,
  'plans-server': 'export const runStudentReplan = async (...args) => { globalThis.replans.push(args.slice(1, 3)); };',
  gateway: 'export const aiOperation = () => {}; export const getStudentAIAvailability = () => {};',
  provider: "export const provider = () => 'none';",
  'budgeted-openai': 'export const budgetedOpenAI = () => {};',
  'question-generation': `export const approvedQuiz = 0, evidence = 0, generate = 0, mergeQuizResults = 0, seenQuizQuestions = 0;`,
};
registerHooks({
  resolve(specifier, context, next) {
    const name = path.basename(specifier);
    if ((specifier === 'server-only' || /^(@\/lib|\.)\//.test(specifier)) && Object.hasOwn(stubs, name) && !specifier.startsWith('@/lib/hub'))
      return { url: stub(stubs[name]), shortCircuit: true };
    const url = specifier.startsWith('@/')
      ? pathToFileURL(path.resolve('src', specifier.slice(2))).href
      : specifier.startsWith('.') ? new URL(specifier, context.parentURL).href : null;
    if (url && !path.extname(specifier) && existsSync(new URL(`${url}.ts`))) return next(`${url}.ts`, context);
    return next(url ?? specifier, context);
  },
});
const { scoreQuiz } = await import('../../src/lib/learning/quiz-arena.ts');
const { syncBattleMastery } = await import('../../src/lib/learning/battle-mastery.ts');

/** The few database rules this feature relies on: filters, unique keys, and "on conflict do nothing". */
function database(tables = {}, rpc = async () => ({ data: null, error: null })) {
  const unique = {
    quiz_mastery_events: ['user_id', 'source_kind', 'source_ref'],
    topic_mastery: ['user_id', 'topic_id'],
    activity_log: ['correlation_id'],
  };
  const db = { tables: { quiz_mastery_events: [], topic_mastery: [], activity_log: [], ...tables }, writes: [], fail: {}, rpc };
  db.from = (table) => {
    const rows = (db.tables[table] ??= []);
    const filters = [];
    const matching = () => rows.filter((row) => filters.every((keep) => keep(row)));
    const same = (a, b) => unique[table].every((key) => a[key] === b[key]);
    let act = matching;
    const run = async () => {
      await null;
      if (db.fail[table]?.()) return { data: null, error: { code: 'XX000' } };
      try { return { data: act(), error: null }; } catch (error) { return { data: null, error }; }
    };
    const write = (input, conflict) => {
      act = () => [input].flat().flatMap((row) => {
        const old = rows.find((item) => same(item, row));
        if (old && conflict === 'error') throw { code: '23505' };
        if (old && conflict === 'ignore') return [];
        db.writes.push(table);
        if (old) return [Object.assign(old, row)];
        const saved = { id: `${table}-${rows.length}`, ...row };
        rows.push(saved);
        return [saved];
      });
      return query;
    };
    const query = {
      select: () => query,
      eq: (key, value) => (filters.push((row) => row[key] === value), query),
      in: (key, values) => (filters.push((row) => values.includes(row[key])), query),
      insert: (row) => write(row, 'error'),
      upsert: (row, options) => write(row, options.ignoreDuplicates ? 'ignore' : 'update'),
      update: (change) => { act = () => matching().map((row) => Object.assign(row, change)); return query; },
      delete: () => { act = () => matching().map((row) => rows.splice(rows.indexOf(row), 1)[0]); return query; },
      maybeSingle: async () => { const { data, error } = await run(); return { data: data?.[0] ?? null, error }; },
      then: (resolve, reject) => run().then(resolve, reject),
    };
    return query;
  };
  return db;
}

const requestId = '11111111-1111-4111-8111-111111111111';
const topics = () => [
  { id: 'topic-1', subject_id: 'subject-1', unit_id: 'chapter-1', status: 'published' },
  { id: 'topic-2', subject_id: 'subject-1', unit_id: 'chapter-2', status: 'published' },
];

/** score_quiz_arena: the first finish returns `capped`, a repeated one does not. */
function quiz(score) {
  const questions = Array.from({ length: 4 }, () => ({ question: 'q', options: ['a', 'b'], correctIndex: 0, explanation: 'e', citation: 'S1' }));
  let finished = false;
  const db = database({
    topics: topics(),
    quiz_arena_requests: [{ student_id: 'student', request_id: requestId, free: true,
      result: { questions, sources: { S1: { id: 'chapter-1', chapter: 'chapter-1' } }, chapterIds: ['chapter-1'] } }],
  }, async (name, input) => {
    assert.equal(name, 'score_quiz_arena');
    if (input.p_index !== null) return { data: { choice: input.p_option }, error: null };
    if (db.unanswered) return { data: null, error: { code: '23514', message: 'Answer every question before finishing.' } };
    const data = { score, total: 4, xp: score * 5, ...(finished ? {} : { capped: false }) };
    finished = true;
    return { data, error: null };
  });
  const context = { db, paid: false, profile: { id: 'student' } };
  return { db, finish: () => scoreQuiz(context, { action: 'finish', requestId }), answer: () => scoreQuiz(context, { action: 'answer', requestId, index: 0, choice: 0 }) };
}

test('the newest score_quiz_arena still returns the shape these tests use', () => {
  const file = readdirSync('supabase/migrations').sort()
    .findLast((name) => /FUNCTION public\.score_quiz_arena\(/.test(readFileSync(`supabase/migrations/${name}`, 'utf8').replace(/^(REVOKE|GRANT).*$/gm, '')));
  const body = readFileSync(`supabase/migrations/${file}`, 'utf8').split('FUNCTION public.score_quiz_arena(')[1].split('END $$;')[0];
  assert.match(body, /RETURN jsonb_build_object\('score',saved\.completed_score,'total',total,'xp',/);
  assert.match(body, /RETURN jsonb_build_object\('score',score,'total',total,'xp',earned,'capped',/);
  assert.doesNotMatch(body, /'completed'/);
});

test('finishing a quiz records mastery and activity, and the student still gets the plain result', async () => {
  globalThis.replans = [];
  const { db, finish } = quiz(3);
  assert.deepEqual(await finish(), { score: 3, total: 4, xp: 15, capped: false });
  const [event] = db.tables.quiz_mastery_events;
  assert.deepEqual([event.source_kind, event.source_ref, event.subject_id, event.score, event.total], ['quiz_arena', requestId, 'subject-1', 3, 4]);
  assert.deepEqual(db.tables.topic_mastery.map((row) => [row.user_id, row.topic_id, row.mastery_score]), [['student', 'topic-1', 75]]);
  assert.deepEqual(db.tables.activity_log.map((row) => [row.action, row.summary]), [['quiz:finish', 'Completed Quiz Arena (3/4)']]);
  assert.deepEqual(globalThis.replans, []);
});

test('finishing the same quiz again changes nothing', async () => {
  globalThis.replans = [];
  const { db, finish } = quiz(1);
  // An earlier score makes a second update visible: 80 becomes 50, and would become 36 if applied twice.
  db.tables.topic_mastery.push({ user_id: 'student', topic_id: 'topic-1', mastery_score: 80 });
  await finish();
  assert.equal((await finish()).score, 1);
  await finish();
  assert.equal(db.tables.quiz_mastery_events.length, 1);
  assert.equal(db.tables.topic_mastery[0].mastery_score, 50);
  assert.equal(db.tables.activity_log.length, 1);
  assert.deepEqual(globalThis.replans, [['student', 'subject-1']]);
  assert.equal(db.tables.quiz_mastery_events[0].replanned, true);
});

test('two finishes at the same moment record once', async () => {
  globalThis.replans = [];
  const { db, finish } = quiz(1);
  await Promise.all([finish(), finish()]);
  assert.equal(db.tables.quiz_mastery_events.length, 1);
  assert.equal(db.writes.filter((table) => table === 'topic_mastery').length, 1);
  assert.equal(db.tables.activity_log.length, 1);
  assert.equal(globalThis.replans.length, 1);
});

test('a quiz with no right answers is recorded too', async () => {
  const { db, finish } = quiz(0);
  await finish();
  assert.equal(db.tables.quiz_mastery_events[0].score, 0);
  assert.equal(db.tables.activity_log.length, 1);
});

test('answering, or finishing too early, records nothing', async () => {
  const { db, answer, finish } = quiz(3);
  await answer();
  db.unanswered = true;
  await assert.rejects(finish(), { status: 409 });
  assert.deepEqual([db.tables.quiz_mastery_events, db.tables.topic_mastery, db.tables.activity_log], [[], [], []]);
});

test('if saving mastery fails, the student still gets the score and the next finish records it', async () => {
  const { db, finish } = quiz(3);
  // The read of old mastery works, the write after it fails.
  let calls = 0;
  db.fail.topic_mastery = () => ++calls === 2;
  assert.equal((await finish()).score, 3);
  assert.deepEqual([db.tables.quiz_mastery_events, db.tables.topic_mastery], [[], []]);
  await finish();
  assert.equal(db.tables.quiz_mastery_events.length, 1);
  assert.equal(db.tables.topic_mastery[0].mastery_score, 75);
});

/** The keys public.battle_action returns for a finished fight. */
const battle = (change = {}) => ({
  id: 'battle-1', host: 'rival', guest: 'student', mine: false, status: 'completed', subject: 'Finance', chapter: null,
  subject_id: 'subject-1', chapter_id: null, question_count: 5, host_score: 100, guest_score: 300,
  results: [1, 1, 1, 0, null].map((choice, round) => ({ round, choice, correct: 1, question: 'q', options: [], explanation: 'e', reported: false,
    source: { id: 's', title: 't', version: null, page: null, chapter: round % 2 ? 'chapter-2' : 'chapter-1' } })),
  ...change,
});

test('a finished 1v1 records the right answers of this student once, however often it is opened', async () => {
  const db = database({ topics: topics() });
  const context = { db, profile: { id: 'student' } };
  await Promise.all([syncBattleMastery(context, battle()), syncBattleMastery(context, battle())]);
  await syncBattleMastery(context, battle());
  assert.equal(db.tables.quiz_mastery_events.length, 1);
  const [event] = db.tables.quiz_mastery_events;
  assert.deepEqual([event.source_kind, event.source_ref, event.subject_id, event.score, event.total], ['battle_arena', 'battle-1', 'subject-1', 3, 5]);
  assert.deepEqual(db.tables.topic_mastery.map((row) => [row.topic_id, row.mastery_score]), [['topic-1', 60], ['topic-2', 60]]);
});

test('a one-chapter 1v1 only touches that chapter, even when its sources are hidden', async () => {
  const db = database({ topics: topics() });
  const state = battle({ chapter_id: 'chapter-2' });
  state.results.forEach((result) => { result.source = null; });
  await syncBattleMastery({ db, profile: { id: 'student' } }, state);
  assert.deepEqual(db.tables.topic_mastery.map((row) => [row.topic_id, row.mastery_score]), [['topic-2', 60]]);
});

test('a 1v1 that is running, left or missing records nothing', async () => {
  const db = database({ topics: topics() });
  for (const state of [null, battle({ status: 'active', results: null }), battle({ status: 'forfeited' })])
    await syncBattleMastery({ db, profile: { id: 'student' } }, state);
  assert.deepEqual(db.tables.quiz_mastery_events, []);
});

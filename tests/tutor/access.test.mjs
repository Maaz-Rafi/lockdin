import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';

const errors = 'export class LearningError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
    if (specifier === '@/lib/learning/server') return { url: `data:text/javascript,${encodeURIComponent(errors)}`, shortCircuit: true };
    if (specifier.startsWith('./') && !path.extname(specifier) && existsSync(new URL(`${specifier}.ts`, context.parentURL))) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const { canOpen, claimFreeLesson, tutorAccess } = await import('../../src/lib/tutor/access.ts');

const database = (rows = new Map(), broken = false) => ({
  from: () => ({
    select: () => ({ eq: (_, id) => ({ maybeSingle: async () => (broken ? { error: {} } : { data: rows.has(id) ? { unit_id: rows.get(id) } : null }) }) }),
    upsert: async ({ student_id, unit_id }) => { if (!rows.has(student_id)) rows.set(student_id, unit_id); return { error: null }; },
  }),
});

test('Premium opens every topic', async () => {
  const access = await tutorAccess(database(), 's', true);
  assert.ok(canOpen(access, { unit_id: 'any', position: 7 }));
});

test('without Premium only the first topic of the chosen chapter opens', async () => {
  const db = database();
  assert.equal(canOpen(await tutorAccess(db, 's', false), { unit_id: 'a', position: 1 }), false);
  const access = await claimFreeLesson(db, 's', 'a');
  assert.ok(canOpen(access, { unit_id: 'a', position: 1 }));
  assert.equal(canOpen(access, { unit_id: 'a', position: 2 }), false);
  assert.equal(canOpen(access, { unit_id: 'b', position: 1 }), false);
});

test('two taps at once cannot give two free chapters', async () => {
  const db = database();
  const [one, two] = await Promise.all([claimFreeLesson(db, 's', 'a'), claimFreeLesson(db, 's', 'b')]);
  assert.equal(one.freeUnit, two.freeUnit);
});

test('if the check fails, nothing is given away', async () => {
  await assert.rejects(tutorAccess(database(new Map(), true), 's', false), { status: 503 });
});

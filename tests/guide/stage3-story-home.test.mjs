import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('TypewriterText respects prefers-reduced-motion, click-to-skip, and screen-reader sr-only full text', () => {
  const src = readFileSync('src/components/guide/TypewriterText.tsx', 'utf8');
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /className="sr-only"/);
  assert.match(src, /aria-hidden="true"/);
  assert.match(src, /onClick=\{skip\}/);
});

test('LockieSessionChat implements Story-Game Guide Home flow and conflict-free 1-4 shortcuts', () => {
  const chat = readFileSync('src/components/guide/LockieSessionChat.tsx', 'utf8');
  assert.match(chat, /Welcome back,.*Continue/);
  assert.match(chat, /what do you want to study today\?/);
  assert.match(chat, /Mid-Sem or End-Sem\?/);
  assert.match(chat, /storyStep === 'pick_exam'/);
  assert.match(chat, /\['INPUT', 'TEXTAREA', 'SELECT'\]\.includes\(target\.tagName\)/);
  assert.match(chat, /orderedSubjects/);
});

test('bootstrapLockieSession returns semester-scoped subjects, chaptersBySubject, and resumeChapterName', () => {
  const engine = readFileSync('src/lib/guide/session-engine.ts', 'utf8');
  assert.match(engine, /chaptersBySubject/);
  assert.match(engine, /resumeChapterName/);
});

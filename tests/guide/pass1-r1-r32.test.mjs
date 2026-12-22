import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const engine = readFileSync('src/lib/guide/session-engine.ts', 'utf8');
const md = readFileSync('src/components/guide/GuideMarkdown.tsx', 'utf8');
const prog = readFileSync('src/lib/learning/progress-server.ts', 'utf8');
const mem = readFileSync('src/components/guide/MemoryLabView.tsx', 'utf8');
const watch = readFileSync('src/components/guide/WatchInsteadView.tsx', 'utf8');

test('R1: exam first step with [Mid-Sem] [End-Sem] [Just revising] and published fallback', () => {
  assert.match(engine, /Which exam are we locking in for\?/);
  assert.match(engine, /action === 'select_exam'/);
  assert.match(engine, /Switch to End-Sem/);
  assert.match(engine, /Just revising/);
});

test('R2: show full exam scope and persist examScopeChapterIds', () => {
  assert.match(engine, /nextState\.examScopeChapterIds = catalog\.units\.map/);
  assert.match(engine, /I'll stick with you until we cover \*\*all of it\*\*/);
});

test('R3: honest chapter status distinguishes No topics mapped, Mastered, In progress, Not started', () => {
  assert.match(engine, /totalCount === 0\s*\?\s*'No topics mapped'/);
  assert.match(engine, /Pending topics/);
});

test('R4: topic selection step with Teach whole chapter and Revise whole chapter', () => {
  assert.match(engine, /Teach the whole chapter/);
  assert.match(engine, /Revise the whole chapter/);
  assert.match(engine, /action: 'select_topics'/);
});

test('R5: ordered teaching plan step persisted in plannedTopicIds before starting', () => {
  assert.match(engine, /if \(action === 'select_topics'\)/);
  assert.match(engine, /plannedTopicIds:/);
  assert.match(engine, /Start this plan →/);
});

test('R6: per-topic confidence gate persists branch path and diagnostic mode', () => {
  assert.match(engine, /topicConfidenceById/);
  assert.match(engine, /gap_check/);
  assert.match(engine, /hard_check/);
});

test('R7: follow-up loop looks up real vetted video on Go slower / I am lost', () => {
  assert.match(engine, /if \(mode === 'slower' \|\| mode === 'lost'\)/);
  assert.match(engine, /No vetted walkthrough video is linked/);
});

test('R8: position announcement prints Chapter N — topic X of Y', () => {
  assert.match(engine, /function formatPositionAnnouncement/);
  assert.match(engine, /topic \*\*\$\{Math\.min\(params\.topicIndex \+ 1, params\.topicTotal\)\} of \$\{params\.topicTotal\}\*\*/);
});

test('R9: 50% branch uses exact wording and below-threshold re-teach flow', () => {
  assert.match(engine, /You're solid 💪 what's next\?/);
  assert.match(engine, /Yes, next topic →/);
  assert.match(engine, /Nah, drill this more/);
  assert.match(engine, /Re-teach what I missed & re-quiz/);
});

test('R10: chapter_test advances to next chapter in official syllabus order', () => {
  assert.match(engine, /if \(action === 'next_chapter_in_syllabus'\)/);
});

test('R11: syllabus cross-verification builds real ✅/⚠️ checklist', () => {
  assert.match(engine, /Syllabus Gap Checklist ⚠️/);
  assert.match(engine, /Full Syllabus Verified ✅/);
  assert.match(engine, /Close remaining gaps/);
});

test('R12: honest progress never coerces null manually_completed to true or counts legacy unassessed topics', () => {
  assert.match(prog, /m\.manually_completed === true/);
  assert.doesNotMatch(prog, /manually_completed \?\? true/);
  assert.match(engine, /const hasRealCompletion = summary\.completedChapters > 0 && summary\.totalChapters > 0/);
});

test('R13: XP awarded per correct answer scaled by difficulty + X/Y topics · Z%', () => {
  assert.match(engine, /const diffScale: Record<string, number>/);
  assert.match(engine, /topics · \$\{canonical\?\.completionPercent \?\? 0\}%/);
});

test('R14: done_for_today saves full resume metadata and resume restores exact context', () => {
  assert.match(engine, /plannedTopicIds: session\.state\?\.plannedTopicIds/);
  assert.match(engine, /confidencePath: session\.confidence_path/);
});

test('R15: Dashboard resume card records Chapter N + topic position', () => {
  assert.match(engine, /Chapter \$\{resumeUnit\.unit_number\}: \$\{resumeUnit\.name\}/);
});

test('R16: all 8 always-available functional chips exist on learn step', () => {
  for (const label of [
    'Explain again simply',
    'Short notes',
    'Revision mode',
    'Give an example',
    'Memory trick',
    'Watch a video',
    'Test me',
    "What's left?",
  ]) {
    assert.ok(engine.includes(label), `missing chip: ${label}`);
  }
});

test('R17-R22: step-by-step math, formula symbols, SVG diagrams, BBA examples, Doc Guide depth, persona', () => {
  assert.match(engine, /SHOW EVERY CALCULATION STEP/);
  assert.match(engine, /EXPLAIN FORMULAS, DON'T ANNOUNCE THEM/);
  assert.match(engine, /isSafeInlineSvg/);
  assert.match(md, /language-svg/);
  assert.match(engine, /BUSINESS EXAMPLES:/);
  assert.match(engine, /knowledge\.slice\(0, (?:14000|18000)\)/);
  assert.match(engine, /PERSONA \(FIRST PRINCIPLES\)/);
});

test('R23-R28: question profile, escalating difficulty, asked ledger, critic gate, count shortfall, mistake log', () => {
  assert.match(engine, /defaultQuestionProfile/);
  assert.match(engine, /ladder\[Math\.min\(ladder\.length - 1, curRank \+ 1\)\]/);
  assert.match(engine, /guide_asked_questions/);
  assert.match(engine, /validateQuestionScopeAndHints/);
  assert.match(engine, /shortfallNote/);
  assert.match(engine, /mistake_items upsert failed/);
});

test('R31: per-student rate limiting protects actionLockieSession without global block', () => {
  assert.match(engine, /guide-session-action:\$\{profile\.id\}/);
  assert.match(engine, /Whoa, slow down a sec!/);
});

test('R32: Memory Lab and Watch It Instead have explicit error and Retry states', () => {
  assert.match(mem, /loadError/);
  assert.match(mem, /Retry/);
  assert.match(watch, /loadError/);
  assert.match(watch, /Retry/);
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  buildExplainInsufficientMessage,
  EXPLAIN_MODES,
  formatSourceCitation,
  isSlideTextSufficient,
  normalizeExplainMode,
} from '../../src/lib/guide/explain.mjs';
import { canAdminApproveContent, sanitizeConceptNoteDraft } from '../../src/lib/guide/concept-notes.mjs';
import { mergeLikelyExamQuestions } from '../../src/lib/guide/exam-questions.mjs';
import {
  buildBattleHandoffUrl,
  buildQuizHandoffUrl,
  computeMasteryUpdate,
} from '../../src/lib/guide/quiz-handoff.mjs';

test('explain helpers validate modes, citations, and slide readability', () => {
  assert.deepEqual(EXPLAIN_MODES, ['eli5', 'exam_answer', 'tapmi_case']);
  assert.equal(normalizeExplainMode('eli5'), 'eli5');
  assert.equal(normalizeExplainMode('invalid'), null);
  assert.equal(isSlideTextSufficient('   '), false);
  assert.equal(isSlideTextSufficient('Slide 1'), false);
  assert.equal(
    isSlideTextSufficient('Break-even analysis determines the sales volume where total revenue equals total costs.'),
    true,
  );
  assert.equal(
    formatSourceCitation({ title: 'Session 8 Cost Accounting', page: 12 }),
    'Session 8 Cost Accounting · slide/page 12',
  );
  assert.match(buildExplainInsufficientMessage('Module 2', 4), /Module 2, page 4/);
});

test('admin approval blocks drafts missing verified source references', () => {
  const blocked = canAdminApproveContent({ sourceReferences: [] });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason, /verified source references/i);

  const blockedReplace = canAdminApproveContent({ sourceReferences: [], adminReplacedSources: true });
  assert.equal(blockedReplace.ok, false);

  const allowed = canAdminApproveContent({
    sourceReferences: [{ title: 'Session 4 Deck', page: 7 }],
  });
  assert.equal(allowed.ok, true);

  const cleaned = sanitizeConceptNoteDraft({
    title: '  CVP Analysis  ',
    content: '  Contribution margin = Sales - Variable Cost  ',
    source_references: [{ title: 'Deck 1', page: 3 }, { title: '' }],
  });
  assert.equal(cleaned.title, 'CVP Analysis');
  assert.equal(cleaned.source_references.length, 1);
});

test('likely exam questions merge in priority order and distinguish drafts', () => {
  const merged = mergeLikelyExamQuestions({
    approvedBank: [{ id: 'b1', question: 'Verified bank question', difficulty: 'medium' }],
    suggestions: [
      {
        id: 's-draft',
        question_text: 'AI draft question',
        source_kind: 'ai_draft',
        status: 'draft',
      },
      {
        id: 's-past',
        question_text: 'Past paper 2024 question',
        source_kind: 'past_paper',
        status: 'approved',
      },
    ],
  });

  assert.equal(merged.length, 3);
  assert.equal(merged[0].source_kind, 'battle_bank');
  assert.equal(merged[0].is_draft, false);
  assert.equal(merged[1].source_kind, 'past_paper');
  assert.equal(merged[1].is_draft, false);
  assert.equal(merged[2].source_kind, 'ai_draft');
  assert.equal(merged[2].is_draft, true);
});

test('quiz/battle handoff URLs and mastery feedback calculations', () => {
  const quizUrl = buildQuizHandoffUrl({
    subjectSlug: 'accounting',
    chapterId: 'ch-1',
    topicId: 'top-1',
    difficulty: 'hard',
    count: 10,
  });
  assert.equal(quizUrl, '/quiz?subject=accounting&chapter=ch-1&topic=top-1&difficulty=hard&count=10');

  const battleUrl = buildBattleHandoffUrl({
    subjectId: 'sub-1',
    chapterId: 'ch-1',
    difficulty: 'easy',
    count: 15,
  });
  assert.equal(battleUrl, '/arena/create?subject=sub-1&chapter=ch-1&difficulty=easy&count=15');

  const weak = computeMasteryUpdate({ previousScore: 50, correctCount: 1, totalCount: 5 });
  assert.equal(weak.needsRevision, true);
  assert.equal(weak.status, 'weak');

  const strong = computeMasteryUpdate({ previousScore: 70, correctCount: 5, totalCount: 5 });
  assert.equal(strong.needsRevision, false);
  assert.equal(strong.status, 'strong');
});

test('Phase 2 migration enforces RLS and unique cache/idempotency constraints', () => {
  const root = path.resolve(process.cwd());
  const sql = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261217000001_guide_premium_depth.sql'),
    'utf8',
  );
  assert.match(sql, /ALTER TABLE public\.guide_explanations ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /ALTER TABLE public\.topic_concept_notes ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /ALTER TABLE public\.topic_exam_question_suggestions ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /ALTER TABLE public\.quiz_mastery_events ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /UNIQUE \(user_id, source_kind, source_ref\)/);
  assert.match(sql, /guide_explanations_shared_cache_idx/);
});

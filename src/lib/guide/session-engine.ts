import 'server-only';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { openAIModels } from '@/lib/ai/openai-responses.mjs';
import { runHybridGuideText, type HybridTier } from './hybrid-ai';
import { checkMinorPromptSafety } from '@/lib/ai/safety.mjs';
import { logActivity } from '@/lib/learning/activity-log';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
import { getCanonicalChapterProgress } from '@/lib/learning/progress-server';
import { recordLastActivityBestEffort } from '@/lib/learning/last-activity';
import { LearningError, rateLimit } from '@/lib/learning/server';
import { readRescueKitWindowState } from './content-server';
import { checkEntitlement, consumeEntitlement } from './entitlements-server';
import { istDateKey } from './entitlements.mjs';
import { normalizePersona } from './persona.mjs';
import { buildSubjectHierarchicalMindmap } from './mindmap-builder';
import { ensureOrReadStudentPlan } from './plans-server';
import { guideContext, guideDisabledResponse } from './server';
import {
  DEFAULT_CONCEPT_QUIZ_COUNT,
  evaluateSessionMasteryOutcome,
  gradeSessionQuestion,
  isBoilerplatePrefacePassage,
  isValidSessionTransition,
  nextAdaptiveDifficulty,
  repairInvalidSessionStage,
  resolveConfidencePathStage,
  sanitizeSourcePassage,
  verifySyllabusCoverage,
} from './session-machine.mjs';
import {
  fetchStrictChapterQuestions,
  gradeShortAnswerWithRubric,
  type AcademicDifficulty,
  type AcademicQuestionMetadata,
} from './academic-questions';
import { readApprovedSubjectGraph, type GuideTopicRow } from './topic-graph';
import {
  assertValidTeachingContext,
  estimateTokenCostInr,
  formatTeachingActivitySummary,
} from './teaching-context';
import { formatGuideSectionsAsKnowledge, type FullDocSections } from './explain-server';
import { isSafeInlineSvg } from './safe-diagram';
import { fingerprintQuestion, validateQuestionScopeAndHints } from './question-quality';

export type SessionStage =
  | 'exam_select'
  | 'scope_select'
  | 'confidence_check'
  | 'learn'
  | 'topic_mastery_check'
  | 'topic_complete'
  | 'chapter_test'
  | 'completed';

export type ConfidencePath = 'new' | 'know_a_bit' | 'got_this';

export interface LockieCitation {
  resourceId: string;
  title: string;
  label: string;
  pageNumber: number | null;
}

export interface LockieSessionChip {
  id: string;
  label: string;
  action: string;
  payload?: Record<string, unknown>;
  variant?: 'primary' | 'secondary' | 'ghost';
}

export type LockieQuestionCardData = AcademicQuestionMetadata;

export interface LockieSessionCard {
  type:
    | 'exam_banner'
    | 'scope_chapters'
    | 'concept'
    | 'question'
    | 'feedback'
    | 'progress'
    | 'break_reminder'
    | 'summary'
    | 'upgrade';
  title: string;
  subtitle?: string;
  body?: string;
  badge?: string;
  data?: Record<string, unknown>;
}

export interface LockieSessionRecord {
  id: string;
  user_id: string;
  exam_id: string | null;
  subject_id: string | null;
  exam_type: 'mid_sem' | 'end_sem' | 'general';
  status: 'active' | 'paused_for_day' | 'completed' | 'abandoned';
  current_stage: SessionStage;
  current_chapter_id: string | null;
  current_topic_id: string | null;
  confidence_path: ConfidencePath | null;
  session_day: number;
  state: Record<string, unknown>;
  plan_id: string | null;
  started_at: string;
  last_activity_at: string;
  completed_at: string | null;
  expires_at: string;
}

export interface LockieSessionTurnRecord {
  id: string;
  session_id: string;
  speaker: 'lockie' | 'student';
  stage: string;
  content: string;
  cards: LockieSessionCard[];
  citations: LockieCitation[];
  chips: LockieSessionChip[];
  lockie_state: string;
  turn_index: number;
  created_at: string;
}

interface GuideSessionSettingsRow {
  mastery_threshold: number;
  daily_free_limit: number;
  break_interval_minutes: number;
  kill_switch_sessions: boolean;
}

interface MaterialUnitTopic {
  id: string;
  unitId: string | null;
  title: string;
  description: string;
  importance: number;
  examWeightage: number;
  adminPin: boolean;
  isLiveMaterial: boolean;
  completed: boolean;
  masteryScore: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function resolveGuideSessionModel(): string {
  const configured = process.env.OPENAI_GUIDE_MODEL?.trim();
  if (configured) return configured;
  return openAIModels[0];
}

function studentGreetingName(profile: { full_name?: string | null; nickname?: string | null }) {
  const raw = String(profile.nickname || profile.full_name || '').trim();
  if (!raw) return 'there';
  return raw.split(/\s+/)[0] || 'there';
}

function daysUntilIstDate(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const nowIst = istDateKey();
  const diff = Math.round(
    (Date.parse(`${String(dateStr).slice(0, 10)}T00:00:00Z`) - Date.parse(`${nowIst}T00:00:00Z`)) /
      86_400_000,
  );
  return Number.isFinite(diff) && diff >= 0 ? diff : null;
}

async function computeCanonicalSubjectProgress(
  db: SupabaseClient,
  studentId: string,
  subjectId: string,
) {
  const { summary } = await getCanonicalChapterProgress(db, studentId, subjectId);
  const hasRealCompletion = summary.completedChapters > 0 && summary.totalChapters > 0;
  return {
    completionPercent: hasRealCompletion ? summary.completionPercent : 0,
    completedItems: summary.completedChapters,
    totalItems: summary.totalChapters,
    readinessPercent: summary.readinessPercent,
  };
}

async function readSessionSettings(db: SupabaseClient): Promise<GuideSessionSettingsRow> {
  try {
    const { data, error } = await db
      .from('guide_session_settings')
      .select('mastery_threshold, daily_free_limit, break_interval_minutes, kill_switch_sessions')
      .eq('singleton', true)
      .maybeSingle();
    if (!error && data) {
      return {
        mastery_threshold: Number(data.mastery_threshold) || 50,
        daily_free_limit: Number(data.daily_free_limit) || 2,
        break_interval_minutes: Number(data.break_interval_minutes) || 25,
        kill_switch_sessions: Boolean(data.kill_switch_sessions),
      };
    }
  } catch {
    // Stage 4 table may not exist yet before Stage 4 migration runs
  }
  return {
    mastery_threshold: 50,
    daily_free_limit: 2,
    break_interval_minutes: 25,
    kill_switch_sessions: false,
  };
}

async function loadSubjectLearningCatalog(
  db: SupabaseClient,
  subjectId: string,
  studentId: string,
  liveCompletedIds: string[] = [],
  examType?: 'mid_sem' | 'end_sem' | 'general' | null,
) {
  const [graph, unitsRes, resourcesRes, syllabusRevRes] = await Promise.all([
    readApprovedSubjectGraph(db, subjectId, studentId),
    db
      .from('units')
      .select('id, name, unit_number, status')
      .eq('subject_id', subjectId)
      .eq('status', 'published')
      .order('unit_number', { ascending: true }),
    db
      .from('resources')
      .select('id, title, unit_id, file_kind, active_version_id, status, preview_enabled')
      .eq('subject_id', subjectId)
      .eq('status', 'published')
      .limit(20),
    db
      .from('syllabus_revisions')
      .select('id, exam_type')
      .eq('subject_id', subjectId)
      .eq('status', 'published'),
  ]);

  const units = (unitsRes.data ?? []) as Array<{ id: string; name: string; unit_number: number }>;
  const resources = (resourcesRes.data ?? []) as Array<{
    id: string;
    title: string;
    unit_id: string | null;
    file_kind: string;
    active_version_id: string | null;
  }>;

  const syllabusTopicExamTypes = new Map<string, string[]>();
  const syllabusSortOrder = new Map<string, number>();
  const matchingRevisions = (syllabusRevRes.data ?? []).filter(
    (r) => !examType || examType === 'general' || r.exam_type === examType,
  );
  if (matchingRevisions.length > 0) {
    const revIds = matchingRevisions.map((r) => String(r.id));
    const revTypeById = new Map(matchingRevisions.map((r) => [String(r.id), String(r.exam_type)]));
    const { data: sylItems } = await db
      .from('syllabus_items')
      .select('syllabus_id, topic_id, included, sort_order')
      .in('syllabus_id', revIds)
      .eq('included', true)
      .order('sort_order', { ascending: true });

    for (const row of sylItems ?? []) {
      const tId = String(row.topic_id);
      const exType = revTypeById.get(String(row.syllabus_id));
      if (exType) {
        const list = syllabusTopicExamTypes.get(tId) ?? [];
        if (!list.includes(exType)) list.push(exType);
        syllabusTopicExamTypes.set(tId, list);
      }
      if (!syllabusSortOrder.has(tId)) {
        syllabusSortOrder.set(tId, Number(row.sort_order ?? 0));
      }
    }
  }

  const unitOrderById = new Map(units.map((u, i) => [u.id, u.unit_number ?? i]));
  const isLiveFallback = graph.topics.length === 0;
  let items: Array<MaterialUnitTopic & { examTypes?: string[]; sortOrder?: number }> = [];

  if (!isLiveFallback) {
    items = graph.topics
      .filter(
        (t) =>
          !t.chapter_coverage &&
          (t.level === 'topic' || t.level === 'subtopic' || graph.topics.length <= 4),
      )
      .map((t: GuideTopicRow) => {
        const mastery = graph.masteryByTopic.get(t.id);
        const masteryScore = mastery?.mastery_score ?? 0;
        const assessed =
          Boolean(mastery?.last_assessed_at) || mastery?.mastery_level === 'strong' || mastery?.mastery_level === 'shaky';
        return {
          id: t.id,
          unitId: t.unit_id,
          title: t.name,
          description: t.description || '',
          importance: t.importance ?? 3,
          examWeightage: Number(t.exam_weightage ?? 0),
          adminPin: Boolean(t.admin_pin),
          isLiveMaterial: false,
          completed: graph.completedTopicIds.has(t.id),
          masteryScore,
          assessed,
          examTypes: syllabusTopicExamTypes.get(t.id) ?? [],
          sortOrder:
            syllabusSortOrder.get(t.id) ??
            (t.unit_id ? (unitOrderById.get(t.unit_id) ?? 99) * 100 : 9900) + (t.sort_order ?? 0),
        };
      })
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  } else {
    // Live from uploaded course materials so no subject ever stalls
    items = units.map((u, idx) => ({
      id: `live-unit-${u.id}`,
      unitId: u.id,
      title: `Chapter ${u.unit_number}: ${u.name}`,
      description: `Live course material track for ${u.name}`,
      importance: 4,
      examWeightage: Math.round(100 / Math.max(1, units.length)),
      adminPin: idx === 0,
      isLiveMaterial: true,
      completed: liveCompletedIds.includes(`live-unit-${u.id}`),
      masteryScore: liveCompletedIds.includes(`live-unit-${u.id}`) ? 100 : 0,
      assessed: liveCompletedIds.includes(`live-unit-${u.id}`),
      examTypes: [],
      sortOrder: idx,
    }));
  }

  return {
    isLiveFallback,
    graph,
    units,
    resources,
    items,
  };
}

async function gatherSubjectCitationsAndPassages(
  db: SupabaseClient,
  subjectId: string,
  unitId: string | null,
  topicId: string | null,
  queryHint: string,
) {
  let resourceIds: string[] = [];
  if (isUuid(topicId)) {
    const { data: links } = await db
      .from('topic_resources')
      .select('resource_id')
      .eq('topic_id', topicId)
      .limit(8);
    resourceIds = (links ?? []).map((l) => String(l.resource_id));
  }

  let resQuery = db
    .from('resources')
    .select('id, title, unit_id, active_version_id, file_kind, is_ai_enabled')
    .eq('subject_id', subjectId)
    .eq('status', 'published')
    .eq('is_ai_enabled', true);

  if (resourceIds.length > 0) {
    resQuery = resQuery.in('id', resourceIds);
  } else if (isUuid(unitId)) {
    resQuery = resQuery.eq('unit_id', unitId);
  }

  const { data: resources } = await resQuery.limit(25);
  const valid = (resources ?? []).filter((r) => Boolean(r.active_version_id));
  if (valid.length === 0 && !isUuid(unitId)) {
    // Only search broader subject materials when no specific chapter is locked
    const { data: subjectResources } = await db
      .from('resources')
      .select('id, title, unit_id, active_version_id, file_kind, is_ai_enabled')
      .eq('subject_id', subjectId)
      .eq('status', 'published')
      .eq('is_ai_enabled', true)
      .limit(20);
    valid.push(...(subjectResources ?? []).filter((r) => Boolean(r.active_version_id)));
  }

  const uniqueResources = Array.from(new Map(valid.map((r) => [r.id, r])).values());
  if (!uniqueResources.length) return { passages: [] as string[], citations: [] as LockieCitation[] };

  const versionIds = uniqueResources.map((r) => String(r.active_version_id));
  const resById = new Map(uniqueResources.map((r) => [String(r.id), r]));
  const approvedGuidePassages: string[] = [];
  const approvedGuideCitations: LockieCitation[] = [];
  const approvedResourceIds = new Set<string>();

  // Approved Guide-first: reuse admin-approved centralized document explanations inside the locked chapter!
  const { data: approvedGuides } = await db
    .from('guide_document_explanations')
    .select('resource_id, overview, sections_json')
    .in(
      'resource_id',
      uniqueResources.map((r) => String(r.id)),
    )
    .eq('is_shared', true)
    .eq('status', 'approved');

  for (const guide of approvedGuides ?? []) {
    const res = resById.get(String(guide.resource_id));
    if (!res) continue;
    const knowledge = formatGuideSectionsAsKnowledge(
      String(guide.overview ?? ''),
      guide.sections_json as Partial<FullDocSections> | null,
    );
    if (knowledge.trim()) {
      approvedResourceIds.add(String(res.id));
      approvedGuidePassages.push(`[Approved Official Guide — ${res.title}]\n${knowledge.slice(0, 18000)}`);
      approvedGuideCitations.push({
        label: `${res.title} · Official Guide`,
        resourceId: String(res.id),
        pageNumber: 1,
        title: String(res.title),
      });
    }
  }

  // Only skip raw chunk loading if EVERY single resource in this chapter has an approved official guide!
  const uncoveredVersionIds = uniqueResources
    .filter((r) => !approvedResourceIds.has(String(r.id)))
    .map((r) => String(r.active_version_id));

  let rawChunks: Array<{ resource_id: string; page_number: number; content: string; score?: number }> = [];
  if (uncoveredVersionIds.length === 0 && approvedGuidePassages.length > 0 && !/\b(slide|page|pg)\s*\d+/i.test(queryHint)) {
    return {
      passages: approvedGuidePassages,
      citations: approvedGuideCitations,
    };
  }
  const targetVersionIds = uncoveredVersionIds.length > 0 ? uncoveredVersionIds : versionIds;
  try {
    const { data: rpcChunks, error: rpcErr } = await db.rpc('study_passages', {
      p_versions: targetVersionIds,
      p_question: queryHint || 'key concepts definitions formula examples',
      p_overview: true,
    });
    if (!rpcErr && Array.isArray(rpcChunks) && rpcChunks.length > 0) {
      rawChunks = rpcChunks.map((row) => ({
        resource_id: String(row.resource_id),
        page_number: Number(row.page_number) || 1,
        content: String(row.content || ''),
        score: Number(row.score || 0),
      }));
    }
  } catch {
    // fallback below
  }

  if (rawChunks.length === 0) {
    const { data: fallbackChunks } = await db
      .from('document_chunks')
      .select('resource_id, page_number, content')
      .in('version_id', targetVersionIds)
      .order('page_number', { ascending: true })
      .limit(250);
    rawChunks = (fallbackChunks ?? []).map((c) => ({
      resource_id: String(c.resource_id),
      page_number: Number(c.page_number) || 1,
      content: String(c.content || ''),
      score: 0,
    }));
  }

  const terms = queryHint
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 4)
    .slice(0, 6);

  const scoredAll = rawChunks
    .map((chunk) => {
      const cleaned = sanitizeSourcePassage(chunk.content);
      const lower = cleaned.toLowerCase();
      const hits = terms.reduce((acc, term) => (lower.includes(term) ? acc + 1 : acc), 0);
      const isPreface = isBoilerplatePrefacePassage(cleaned);
      const effectiveScore =
        (chunk.score ?? 0) * 10 +
        hits * 3 +
        (Number(chunk.page_number) > 1 ? 1.5 : 0) -
        (isPreface ? 20 : 0);
      return { chunk, text: cleaned, hits, isPreface, effectiveScore };
    })
    .filter((item) => item.text.length >= 30);

  const nonPreface = scoredAll.filter((i) => !i.isPreface);
  const candidatePool = nonPreface.length >= 2 ? nonPreface : scoredAll;
  const scored = candidatePool
    .sort((a, b) => b.effectiveScore - a.effectiveScore)
    .slice(0, 24)
    .sort((a, b) => Number(a.chunk.page_number || 0) - Number(b.chunk.page_number || 0));

  const passages: string[] = [...approvedGuidePassages];
  const citations: LockieCitation[] = [...approvedGuideCitations];
  const seen = new Set<string>(approvedGuideCitations.map((c) => `${c.resourceId}:${c.pageNumber ?? 1}`));

  for (const item of scored) {
    const res = resById.get(String(item.chunk.resource_id));
    if (!res) continue;
    const pageNum = Number(item.chunk.page_number) || 1;
    passages.push(`Source (${res.title}, slide/page ${pageNum}):\n${item.text.slice(0, 1400)}`);
    const key = `${res.id}:${pageNum}`;
    if (!seen.has(key)) {
      seen.add(key);
      citations.push({
        resourceId: String(res.id),
        title: String(res.title),
        label: `${res.title} · page ${pageNum}`,
        pageNumber: pageNum,
      });
    }
  }

  return { passages, citations };
}

function buildCleanStructuredFallback(topicTitle: string, citations: LockieCitation[]) {
  const sourceNote = citations[0]?.label
    ? `Reference slide: **${citations[0].label}** (open from Sources below).`
    : 'Check your subject slides in **Notes Vault** alongside this topic.';
  return [
    `### ${topicTitle}`,
    `**Core idea:** Focus on the main definition, assumptions, and governing formula for **${topicTitle}**.`,
    `**Exam check:** Practise setting up the problem step by step before plugging in numbers.`,
    sourceNote,
  ].join('\n\n');
}

function formatPositionAnnouncement(params: {
  chapterNumber?: number | null;
  chapterTitle?: string | null;
  topicIndex: number;
  topicTotal: number;
  topicTitle: string;
}): string {
  const chPart =
    params.chapterTitle
      ? `**Chapter ${params.chapterNumber ?? ''}${params.chapterNumber ? ': ' : ''}${params.chapterTitle}**`
      : '';
  const posPart =
    params.topicTotal > 0
      ? `topic **${Math.min(params.topicIndex + 1, params.topicTotal)} of ${params.topicTotal}**: **${params.topicTitle}**`
      : `**${params.topicTitle}**`;
  return chPart ? `${chPart} — ${posPart}.` : `${posPart}.`;
}

async function generateGroundedTutorText(params: {
  db: SupabaseClient;
  studentId: string;
  personaRow: Record<string, unknown> | null;
  subjectName: string;
  topicTitle: string;
  chapterTitle?: string | null;
  subjectId?: string | null;
  chapterId?: string | null;
  topicId?: string | null;
  sessionId?: string | null;
  passages: string[];
  promptInstruction: string;
  fallbackText: string;
  preferredTier?: HybridTier;
}): Promise<{ text: string; aiUsed: boolean }> {
  const aiStatus = await getStudentAIAvailability(params.db, params.studentId);
  const hasAnyKey = Boolean(process.env.OPENAI_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim());
  if (!aiStatus.enabled || !hasAnyKey) {
    return { text: sanitizeSourcePassage(params.fallbackText), aiUsed: false };
  }

  const persona = normalizePersona(params.personaRow);
  const notesAreThin = params.passages.join('\n').trim().length < 600;
  const contextBlock = params.passages.length
    ? `APPROVED COURSE SOURCES:\n${params.passages.join('\n\n')}${notesAreThin ? '\n\n(Note: Uploaded chapter notes are brief — supplement carefully using BBA-level internet/academic knowledge clearly marked under "**Beyond your notes**".)' : ''}`
    : 'No uploaded passage chunks matched directly. Use accurate BBA-level academic knowledge (and web search when available) and label outside-notes portions clearly under "**Beyond your notes**".';

  const instructions = [
    `You are ${persona.lockie_name}, an exceptional personal BBA tutor for first-year TAPMI students — explain with the crisp, warm, readable clarity of ChatGPT.`,
    `Tone dial: ${persona.tone_dial}. Hinglish allowed: ${persona.hinglish_enabled ? 'yes (light)' : 'no, crisp English'}.`,
    `TEACHING RULES:`,
    `- Write a COMPLETE, richly structured lesson (**minimum 1,000 words** for full concept teaching) covering ALL ideas and slides present in the provided chapter sources. Never leave out a topic, definition, model, or example from the chapter.`,
    `- Actually teach in your own clear, student-friendly voice. NEVER copy-paste raw PDF headers, prefaces, tables of contents, filenames (like "TLM_S11_Section A"), or bracketed chunk tags like "[File - page 1]" inside prose.`,
    `- Return CLEAN MARKDOWN ONLY. NEVER return JSON, braces, or keys like {"content": "..."} / "heading" / "body".`,
    `- Structure thorough explanations cleanly using Markdown headings: ## Overview, ## Intuition, ## Core Concepts (covering every slide/topic), ## Core Rule / Formula, ## Worked BBA Business Example, ## Key Comparisons & Tables, ## Exam Traps to Avoid, and ## Quick Summary.`,
    `- Format ALL math cleanly using proper KaTeX delimiters: inline $...$ or display $$...$$. ALWAYS keep backslashes intact (e.g. $\\hat{y}$, $\\text{Loss}$, $\\times$, $\\int_a^b$). Never output bare mangled commands like haty, textLoss, or times3.`,
    `- SHOW EVERY CALCULATION STEP: For ANY numerical or mathematical problem, write ONE LINE per algebraic/arithmetic step followed by a brief reason in parentheses. NEVER jump straight from equation to final answer.`,
    `- EXPLAIN FORMULAS, DON'T ANNOUNCE THEM: For every formula you introduce, (a) define EVERY symbol/variable/unit, (b) explain WHY the formula works in plain English, and (c) state WHEN it applies (and when it does not).`,
    `- INLINE SVG DIAGRAMS: Whenever a visual helps (graphs, curves, shaded area under/between curves, matrix layout, process flows), include ONE clean inline diagram inside a \`\`\`svg fenced code block using viewBox="0 0 360 180", theme-aware stroke="currentColor", crisp labels, aria-label="...", and NO scripts/foreignObject/external URLs.`,
    `- BUSINESS EXAMPLES: Every taught topic MUST include at least one realistic BBA business application (pricing, demand/supply, budgeting, marketing, operations, customer behaviour, or tech adoption). Never invent facts about TAPMI events or claim fictional company results are real.`,
    `- PERSONA (FIRST PRINCIPLES): Teach as if the student knows nothing about the topic while pitching examples at BBA level. Spoon-feed unfamiliar terms before relying on them, check understanding at natural breaks, keep a warm, encouraging, natural Gen-Z tone (no cringe slang, no condescension).`,
    `- Never expose raw filenames, internal draft labels, or cost metrics inside student-facing text.`,
  ].join('\n');

  try {
    const result = await runHybridGuideText({
      db: params.db,
      studentId: params.studentId,
      feature: 'guide_mode',
      task: 'source-guide',
      preferredTier: params.preferredTier ?? 'frontier',
      instructions,
      input: `Subject: ${params.subjectName}\n${params.chapterTitle ? `Chapter: ${params.chapterTitle}\n` : ''}Topic: ${params.topicTitle}\n\n${contextBlock}\n\nTask: ${params.promptInstruction}`,
      maxOutputTokens: 8000,
      timeoutMs: 90000,
      enableWebSearch: notesAreThin,
    });
    const rawOutputText = sanitizeSourcePassage(result?.text || '');
    // Strip any unsafe SVG fenced blocks strictly through safe-diagram.ts before storing or displaying
    const outputText = rawOutputText.replace(/```svg\s*([\s\S]*?)```/gi, (full, svgBody: string) => {
      const trimmedSvg = String(svgBody || '').trim();
      return isSafeInlineSvg(trimmedSvg) ? full : '\n*(Diagram omitted for safety.)*\n';
    });
    if (!outputText) {
      return { text: sanitizeSourcePassage(params.fallbackText), aiUsed: false };
    }

    const totalTokens = Number(result?.totalTokens ?? 0);
    const estimatedCostInr = estimateTokenCostInr({
      model: result?.model,
      totalTokens,
    });

    await logActivity(params.db, {
      userId: params.studentId,
      feature: 'guide_mode',
      action: 'session:ai_turn',
      status: 'completed',
      summary: formatTeachingActivitySummary({
        subjectName: params.subjectName,
        chapterTitle: params.chapterTitle,
        topicTitle: params.topicTitle,
      }),
      costInr: estimatedCostInr,
      metadata: {
        tokens: totalTokens,
        provider: result?.provider,
        model: result?.model,
        subject_id: params.subjectId ?? null,
        chapter_id: params.chapterId ?? null,
        topic_id: params.topicId ?? null,
        session_id: params.sessionId ?? null,
        cost_source: 'calculated_estimate',
      },
    });

    return { text: outputText, aiUsed: true };
  } catch {
    return { text: sanitizeSourcePassage(params.fallbackText), aiUsed: false };
  }
}

async function appendTurn(
  db: SupabaseClient,
  sessionId: string,
  userId: string,
  turn: {
    speaker: 'lockie' | 'student';
    stage: string;
    content: string;
    cards?: LockieSessionCard[];
    citations?: LockieCitation[];
    chips?: LockieSessionChip[];
    lockieState?: string;
    requestId?: string | null;
  },
): Promise<LockieSessionTurnRecord> {
  const { data: latest } = await db
    .from('guide_session_turns')
    .select('turn_index')
    .eq('session_id', sessionId)
    .order('turn_index', { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextIdx = latest ? Number(latest.turn_index) + 1 : 0;

  const { data, error } = await db
    .from('guide_session_turns')
    .insert({
      session_id: sessionId,
      user_id: userId,
      speaker: turn.speaker,
      stage: turn.stage,
      content: String(turn.content || '').slice(0, 12000),
      cards: turn.cards ?? [],
      citations: turn.citations ?? [],
      chips: turn.chips ?? [],
      lockie_state: turn.lockieState || (turn.speaker === 'lockie' ? 'talking' : 'focused'),
      turn_index: nextIdx,
      request_id: turn.requestId ? turn.requestId.slice(0, 120) : null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new LearningError(500, 'Could not record session message cleanly.');
  }

  return data as LockieSessionTurnRecord;
}

async function awardTopicXpOnce(
  db: SupabaseClient,
  studentId: string,
  topicId: string,
  points = 25,
): Promise<{ awarded: boolean; points: number }> {
  if (!isUuid(topicId)) return { awarded: false, points: 0 };
  const { error } = await db.from('student_xp_awards').insert({
    kind: 'mission',
    source_id: topicId,
    student_id: studentId,
    points,
  });

  if (!error) return { awarded: true, points };
  if (error.code === '23505') return { awarded: false, points: 0 };
  return { awarded: false, points: 0 };
}

export async function bootstrapLockieSession(
  db: SupabaseClient,
  profile: { id: string; full_name?: string | null; nickname?: string | null; semester: number },
  requestedSubjectId?: string | null,
  requestedSessionId?: string | null,
) {
  const todayIst = istDateKey();
  const [
    subjectsRes,
    examsRes,
    personaRes,
    aiAvailability,
    sessionEntitlement,
    activeSessionRes,
    dueMistakesRes,
    rescueKit,
    settings,
  ] = await Promise.all([
    db
      .from('subjects')
      .select('id, name, code, slug, semester, sort_order, status')
      .eq('status', 'published')
      .order('sort_order'),
    db
      .from('exam_events')
      .select('id, name, semester, semester_id, exam_type, start_date, start_time, end_date, featured, active, status')
      .eq('status', 'published')
      .eq('active', true)
      .gte('start_date', todayIst)
      .order('start_date', { ascending: true })
      .limit(12),
    db
      .from('guide_persona_versions')
      .select('lockie_name, tone_dial, emoji_level, hinglish_enabled, greeting_template, style_instructions')
      .eq('is_active', true)
      .maybeSingle(),
    getStudentAIAvailability(db, profile.id),
    checkEntitlement(db, profile.id, 'guide_session'),
    (requestedSessionId
      ? db
          .from('guide_sessions')
          .select('*')
          .eq('id', requestedSessionId)
          .eq('user_id', profile.id)
          .gt('expires_at', new Date().toISOString())
          .maybeSingle()
      : requestedSubjectId
      ? db
          .from('guide_sessions')
          .select('*')
          .eq('user_id', profile.id)
          .eq('subject_id', requestedSubjectId)
          .in('status', ['active', 'paused_for_day'])
          .gt('expires_at', new Date().toISOString())
          .order('last_activity_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      : db
          .from('guide_sessions')
          .select('*')
          .eq('user_id', profile.id)
          .in('status', ['active', 'paused_for_day'])
          .gt('expires_at', new Date().toISOString())
          .order('last_activity_at', { ascending: false })
          .limit(1)
          .maybeSingle()),
    db
      .from('mistake_items')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id)
      .in('status', ['due', 'scheduled'])
      .lte('next_review_at', new Date().toISOString()),
    readRescueKitWindowState(db),
    readSessionSettings(db),
  ]);

  const effectiveSem = await getEffectiveStudentSemester(db, profile);
  const allSubjects = (subjectsRes.data ?? []) as Array<{
    id: string;
    name: string;
    code: string;
    slug: string;
    semester: number;
  }>;
  const semesterSubjects = allSubjects.filter((s) =>
    effectiveSem.allowedSubjectIds.size > 0
      ? effectiveSem.allowedSubjectIds.has(s.id)
      : !s.semester || s.semester === effectiveSem.semesterNumber,
  );
  const subjects = semesterSubjects;

  const subjectIds = subjects.map((s) => s.id);
  const [chaptersRes, chapterProgressRes] = subjectIds.length
    ? await Promise.all([
        db
          .from('units')
          .select('id, subject_id, unit_number, name, sort_order')
          .in('subject_id', subjectIds)
          .eq('status', 'published')
          .order('sort_order', { ascending: true }),
        db
          .from('student_chapter_progress')
          .select('chapter_id')
          .eq('student_id', profile.id),
      ])
    : [{ data: [] }, { data: [] }];

  const completedChapterIds = new Set(
    ((chapterProgressRes.data ?? []) as Array<{ chapter_id: string }>).map((row) => row.chapter_id),
  );
  const chaptersBySubject: Record<
    string,
    Array<{ id: string; unitNumber: number; name: string; completed: boolean }>
  > = {};
  for (const ch of (chaptersRes.data ?? []) as Array<{
    id: string;
    subject_id: string;
    unit_number: number;
    name: string;
  }>) {
    const arr = chaptersBySubject[ch.subject_id] ?? [];
    arr.push({
      id: ch.id,
      unitNumber: Number(ch.unit_number),
      name: ch.name,
      completed: completedChapterIds.has(ch.id),
    });
    chaptersBySubject[ch.subject_id] = arr;
  }

  const activeSession = (activeSessionRes.data as LockieSessionRecord | null) ?? null;
  const chosenSubject =
    subjects.find((s) => s.id === (requestedSubjectId || activeSession?.subject_id)) ??
    subjects[0] ??
    null;

  let resumeChapterName: string | null = null;
  if (activeSession?.current_chapter_id && activeSession.subject_id) {
    resumeChapterName =
      (chaptersBySubject[activeSession.subject_id] ?? []).find(
        (c) => c.id === activeSession.current_chapter_id,
      )?.name ?? null;
  }

  let turns: LockieSessionTurnRecord[] = [];
  if (activeSession) {
    const { data: turnRows } = await db
      .from('guide_session_turns')
      .select('*')
      .eq('session_id', activeSession.id)
      .eq('user_id', profile.id)
      .order('turn_index', { ascending: true })
      .limit(80);
    turns = (turnRows ?? []) as LockieSessionTurnRecord[];
  }

  const subjectProgress = chosenSubject
    ? await computeCanonicalSubjectProgress(db, profile.id, chosenSubject.id)
    : null;

  const exams = (examsRes.data ?? []).filter(
    (e) =>
      (e.semester_id && e.semester_id === effectiveSem.semesterId) ||
      !e.semester ||
      e.semester === effectiveSem.semesterNumber,
  );
  const nearestExam = exams.find((e) => e.featured) ?? exams[0] ?? null;
  const daysLeft = nearestExam ? daysUntilIstDate(nearestExam.start_date) : null;

  return {
    student: {
      id: profile.id,
      firstName: studentGreetingName(profile),
      semester: effectiveSem.semesterNumber,
      semesterId: effectiveSem.semesterId,
      semesterName: effectiveSem.semesterName,
    },
    persona: normalizePersona(personaRes.data),
    ai: aiAvailability,
    entitlement: sessionEntitlement,
    settings,
    subjects,
    chaptersBySubject,
    resumeChapterName,
    activeSubject: chosenSubject,
    subjectProgress,
    exams: exams.map((e) => ({
      ...e,
      daysRemaining: daysUntilIstDate(e.start_date),
    })),
    nearestExam: nearestExam ? { ...nearestExam, daysRemaining: daysLeft } : null,
    activeSession,
    turns,
    dueMistakesCount: dueMistakesRes.count ?? 0,
    rescueKit,
  };
}

async function buildActionableChapterCards(
  catalog: Awaited<ReturnType<typeof loadSubjectLearningCatalog>>,
  masteryThreshold = 80,
) {
  const chapterCards = catalog.units.map((u, idx) => {
    const chItems = catalog.items.filter((i) => i.unitId === u.id);
    const completedCount = chItems.filter((i) => i.completed).length;
    const totalCount = chItems.length;
    const pct = totalCount > 0 ? Math.round((completedCount * 100) / totalCount) : 0;
    const assessedItems = chItems.filter((i) => Boolean((i as MaterialUnitTopic & { assessed?: boolean }).assessed));
    const avgMastery =
      assessedItems.length > 0
        ? Math.round(
            assessedItems.reduce((acc, it) => acc + Number(it.masteryScore || 0), 0) / assessedItems.length,
          )
        : 0;
    const hasEvidence = assessedItems.length > 0;
    const status =
      totalCount === 0
        ? 'No topics mapped'
        : pct >= 100 && hasEvidence && avgMastery >= masteryThreshold
          ? 'Mastered'
          : completedCount > 0 || hasEvidence
            ? 'In progress'
            : 'Not started';
    return {
      id: u.id,
      unitNumber: u.unit_number,
      name: u.name,
      topicCount: chItems.length,
      completionPercent: totalCount > 0 && (completedCount > 0 || hasEvidence) ? pct : 0,
      readinessLabel:
        totalCount === 0
          ? 'Pending topics'
          : !hasEvidence
            ? 'Not assessed'
            : avgMastery >= masteryThreshold
              ? 'Exam ready'
              : `${avgMastery}% ready`,
      status,
      recommended: false,
      sortIdx: idx,
    };
  });

  // Mark one recommended starting chapter (first unfinished chapter in syllabus order)
  const firstUnfinished = chapterCards.find((c) => c.completionPercent < 100) ?? chapterCards[0];
  if (firstUnfinished) {
    firstUnfinished.recommended = true;
  }
  return chapterCards;
}

export async function startLockieSession(
  db: SupabaseClient,
  profile: { id: string; full_name?: string | null; nickname?: string | null; semester: number },
  input: {
    examId?: string | null;
    subjectId?: string | null;
    chapterId?: string | null;
    topicId?: string | null;
    examType?: 'mid_sem' | 'end_sem' | 'general';
    forceNew?: boolean;
    requestId?: string | null;
  },
) {
  await rateLimit(db, `guide-session-start:${profile.id}`, 10);

  const requestId = input.requestId?.trim() || randomUUID();

  if (input.forceNew) {
    // Cleanly close prior active/paused sessions before starting fresh so reload never snaps back
    await db
      .from('guide_sessions')
      .update({ status: 'abandoned', updated_at: new Date().toISOString() })
      .eq('user_id', profile.id)
      .in('status', ['active', 'paused_for_day']);
  }

  // Check for existing active/paused session to avoid burning a daily session slot on resume
  if (!input.forceNew && !input.chapterId) {
    const { data: existing } = await db
      .from('guide_sessions')
      .select('*')
      .eq('user_id', profile.id)
      .in('status', ['active', 'paused_for_day'])
      .gt('expires_at', new Date().toISOString())
      .order('last_activity_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (
      existing &&
      (!input.subjectId || existing.subject_id === input.subjectId) &&
      (!input.examId || existing.exam_id === input.examId)
    ) {
      if (existing.status === 'paused_for_day') {
        return resumeLockieSession(db, profile.id, existing.id);
      }
      const { data: turns } = await db
        .from('guide_session_turns')
        .select('*')
        .eq('session_id', existing.id)
        .eq('user_id', profile.id)
        .order('turn_index', { ascending: true });
      return {
        session: existing as LockieSessionRecord,
        turns: (turns ?? []) as LockieSessionTurnRecord[],
        resumed: true,
      };
    }
  }

  // Starting a brand-new session uses canonical guide_session entitlement once
  const ent = await consumeEntitlement(db, profile.id, 'guide_session', `start:${requestId}`);
  if (!ent.allowed) {
    return {
      blocked: true,
      entitlement: ent,
      card: {
        type: 'upgrade',
        title: 'Daily free session limit reached',
        subtitle: ent.reason,
        body: 'You have used today’s free Lockie sessions. Unlock unlimited sessions anytime, or come back tomorrow.',
        data: { ctaHref: '/memberships', ctaLabel: 'View Launch Pass & LOCKD+' },
      } satisfies LockieSessionCard,
    };
  }

  const todayIst = istDateKey();
  const [subjectsRes, examsRes] = await Promise.all([
    db
      .from('subjects')
      .select('id, name, code, slug, semester, sort_order')
      .eq('status', 'published')
      .order('sort_order'),
    db
      .from('exam_events')
      .select('id, name, semester, semester_id, exam_type, start_date, featured')
      .eq('status', 'published')
      .eq('active', true)
      .gte('start_date', todayIst)
      .order('start_date', { ascending: true })
      .limit(10),
  ]);

  const effectiveSem = await getEffectiveStudentSemester(db, profile);
  const subjects = ((subjectsRes.data ?? []) as Array<{ id: string; name: string; code: string; slug: string; semester: number }>).filter(
    (s) =>
      effectiveSem.allowedSubjectIds.size > 0
        ? effectiveSem.allowedSubjectIds.has(s.id)
        : !s.semester || s.semester === effectiveSem.semesterNumber,
  );
  const pickedSubject =
    subjects.find((s) => s.id === input.subjectId) ??
    subjects[0] ??
    null;

  if (!pickedSubject) {
    throw new LearningError(404, 'No published subjects available in your active semester yet.');
  }

  const pickedExam =
    (examsRes.data ?? []).find((e) => e.id === input.examId) ??
    (examsRes.data ?? []).find(
      (e) =>
        (e.semester_id && e.semester_id === effectiveSem.semesterId) ||
        !e.semester ||
        e.semester === effectiveSem.semesterNumber,
    ) ??
    null;

  const catalog = await loadSubjectLearningCatalog(db, pickedSubject.id, profile.id);
  const planResult = catalog.isLiveFallback
    ? { plan: null, items: [] }
    : await ensureOrReadStudentPlan(db, profile.id, pickedSubject.id, profile.semester);

  const firstName = studentGreetingName(profile);
  const daysLeft = pickedExam ? daysUntilIstDate(pickedExam.start_date) : null;
  const resolvedExamType =
    input.examType ??
    (pickedExam?.exam_type === 'mid_sem' || pickedExam?.exam_type === 'end_sem'
      ? pickedExam.exam_type
      : 'general');

  // Authoritative chapter targeting if user clicked "Start" on a specific chapter
  const targetedChapter = input.chapterId
    ? catalog.units.find((u) => u.id === input.chapterId) ?? null
    : null;
  const targetedChapterIds = targetedChapter ? [targetedChapter.id] : catalog.units.map((u) => u.id);

  const nextTopic =
    (input.topicId ? catalog.items.find((i) => i.id === input.topicId) : null) ??
    (targetedChapter
      ? catalog.items.find((t) => t.unitId === targetedChapter.id && !t.completed) ??
        catalog.items.find((t) => t.unitId === targetedChapter.id)
      : catalog.items.find((t) => !t.completed) ?? catalog.items[0]) ??
    null;

  const initialStage: SessionStage = targetedChapter
    ? 'confidence_check'
    : input.examType
      ? 'scope_select'
      : 'exam_select';

  const { data: sessionRow, error: createErr } = await db
    .from('guide_sessions')
    .insert({
      user_id: profile.id,
      exam_id: pickedExam?.id ?? null,
      subject_id: pickedSubject.id,
      exam_type: resolvedExamType,
      status: 'active',
      current_stage: initialStage,
      current_chapter_id: targetedChapter?.id ?? nextTopic?.unitId ?? null,
      current_topic_id: nextTopic && !nextTopic.isLiveMaterial ? nextTopic.id : null,
      plan_id: planResult.plan?.id ?? null,
      session_day: 1,
      selected_chapter_ids: targetedChapterIds,
      difficulty_level: 'hard',
      autosaved_at: new Date().toISOString(),
      state: {
        subjectName: pickedSubject.name,
        subjectCode: pickedSubject.code,
        isLiveFallback: catalog.isLiveFallback,
        liveCompletedIds: [],
        selectedChapterIds: targetedChapterIds,
        activeChapterId: targetedChapter?.id ?? null,
        activeTopicKey: nextTopic?.id ?? null,
        activeTopicTitle: nextTopic?.title ?? targetedChapter?.name ?? pickedSubject.name,
        difficultyLevel: 'hard',
        streakCorrect: 0,
        streakWrong: 0,
        turnsSinceBreak: 0,
        wrongCount: 0,
      },
    })
    .select('*')
    .single();

  if (createErr || !sessionRow) {
    throw new LearningError(500, 'Could not start Lockie session cleanly.');
  }

  const countdownLine = pickedExam && daysLeft !== null
    ? `**${pickedExam.name}** is in **${daysLeft} day${daysLeft === 1 ? '' : 's'}** (${pickedSubject.name}).`
    : `We're locking in **${pickedSubject.name}**.`;

  let welcomeContent = '';
  let welcomeCards: LockieSessionCard[] = [];
  let welcomeChips: LockieSessionChip[] = [];

  if (targetedChapter) {
    welcomeContent = `Locked on **Chapter ${targetedChapter.unit_number}: ${targetedChapter.name}**! Up first: **${nextTopic?.title || targetedChapter.name}**. How comfortable are you with it?`;
    welcomeChips = [
      { id: 'conf-new', label: 'Never seen this', action: 'set_confidence', payload: { confidencePath: 'new' }, variant: 'primary' },
      { id: 'conf-bit', label: 'Know a bit', action: 'set_confidence', payload: { confidencePath: 'know_a_bit' }, variant: 'secondary' },
      { id: 'conf-got', label: 'Got this — test me (Hard)', action: 'set_confidence', payload: { confidencePath: 'got_this' }, variant: 'secondary' },
      { id: 'conf-skip', label: 'Skip / you decide', action: 'set_confidence', payload: { confidencePath: 'new' }, variant: 'ghost' },
    ];
  } else if (initialStage === 'exam_select') {
    welcomeContent = `Hey ${firstName}! ${countdownLine} **Which exam are we locking in for?**`;
    welcomeChips = [
      { id: 'exam-mid', label: 'Mid-Sem', action: 'select_exam', payload: { examType: 'mid_sem' }, variant: 'secondary' },
      { id: 'exam-end', label: 'End-Sem', action: 'select_exam', payload: { examType: 'end_sem' }, variant: 'primary' },
      { id: 'exam-rev', label: 'Just revising', action: 'select_exam', payload: { examType: 'general' }, variant: 'ghost' },
    ];
  } else {
    const chapterCards = await buildActionableChapterCards(catalog);
    welcomeContent = `Hey ${firstName}! ${countdownLine} Pick any chapter card below and tap **Start** to jump straight in, or let me build the sequence for you.`;
    welcomeCards = [
      {
        type: 'scope_chapters',
        title: `${pickedSubject.code} · Choose your starting chapter`,
        subtitle: catalog.isLiveFallback
          ? 'LIVE FROM MATERIALS — synced directly from your uploaded chapters'
          : `${catalog.items.filter((i) => !i.completed).length} of ${catalog.items.length} topics remaining`,
        data: {
          subjectId: pickedSubject.id,
          chapters: chapterCards,
        },
      },
    ];
    welcomeChips = [
      { id: 'scope-plan-me', label: 'Plan for me (Recommended order)', action: 'plan_for_me', variant: 'primary' },
      { id: 'scope-high', label: 'High-weightage first', action: 'set_scope', payload: { scopeMode: 'high_weightage' }, variant: 'secondary' },
      { id: 'scope-weak', label: 'Weakest topics first', action: 'set_scope', payload: { scopeMode: 'weakest' }, variant: 'secondary' },
    ];
  }

  const welcomeTurn = await appendTurn(db, sessionRow.id, profile.id, {
    speaker: 'lockie',
    stage: initialStage,
    content: welcomeContent,
    cards: welcomeCards,
    chips: welcomeChips,
    lockieState: 'greeting',
  });

  await logActivity(db, {
    userId: profile.id,
    feature: 'guide_mode',
    action: 'session:start',
    status: 'completed',
    summary: `Started Lockie session (${pickedSubject.code}${targetedChapter ? ` Ch.${targetedChapter.unit_number}` : ''})`.slice(0, 120),
    metadata: { sessionId: sessionRow.id, subjectId: pickedSubject.id },
  });

  await recordLastActivityBestEffort(db, profile.id, {
    activityType: 'session',
    sessionId: sessionRow.id,
    subjectId: pickedSubject.id,
    chapterId: targetedChapter?.id ?? nextTopic?.unitId ?? null,
    topicId: nextTopic && !nextTopic.isLiveMaterial ? nextTopic.id : null,
    stepKey: initialStage,
    title: targetedChapter
      ? `${pickedSubject.code}: Ch.${targetedChapter.unit_number} ${targetedChapter.name}`
      : `${pickedSubject.code}: ${pickedSubject.name}`,
    subtitle: 'Lockie Session',
    href: `/guide?sessionId=${sessionRow.id}`,
  });

  return {
    session: sessionRow as LockieSessionRecord,
    turns: [welcomeTurn],
    resumed: false,
  };
}

export async function getLockieSession(db: SupabaseClient, studentId: string, sessionId: string) {
  const { data: session } = await db
    .from('guide_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('user_id', studentId)
    .maybeSingle();

  if (!session) throw new LearningError(404, 'Study session not found.');

  const { data: turns } = await db
    .from('guide_session_turns')
    .select('*')
    .eq('session_id', sessionId)
    .eq('user_id', studentId)
    .order('turn_index', { ascending: true });

  return {
    session: session as LockieSessionRecord,
    turns: (turns ?? []) as LockieSessionTurnRecord[],
  };
}

export async function transitionLockieSession(
  db: SupabaseClient,
  profile: { id: string; full_name?: string | null; nickname?: string | null; semester: number },
  sessionId: string,
  input: {
    toStage: SessionStage;
    confidencePath?: ConfidencePath;
    topicId?: string | null;
    chapterId?: string | null;
    chapterIds?: string[];
    scopeMode?: string;
    requestId?: string | null;
  },
) {
  const { data: session } = await db
    .from('guide_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('user_id', profile.id)
    .maybeSingle();

  if (!session) throw new LearningError(404, 'Study session not found.');
  const typedSession = session as LockieSessionRecord;

  let safeRequestedStage: SessionStage = input.toStage;
  if (!isValidSessionTransition(typedSession.current_stage, input.toStage)) {
    await logActivity(db, {
      userId: profile.id,
      feature: 'guide_mode',
      action: 'session:stage_repaired',
      status: 'completed',
      summary: `Recovered stage transition ${typedSession.current_stage} -> ${input.toStage}`.slice(0, 120),
    });
    safeRequestedStage = repairInvalidSessionStage(typedSession.current_stage, input.toStage) as SessionStage;
  }

  const requestId = input.requestId?.trim() || null;
  if (requestId) {
    const { data: dup } = await db
      .from('guide_session_turns')
      .select('*')
      .eq('session_id', sessionId)
      .eq('user_id', profile.id)
      .eq('request_id', `tr:${requestId}`)
      .maybeSingle();
    if (dup) {
      return { session: typedSession, turn: dup as LockieSessionTurnRecord, idempotent: true };
    }
  }

  const subjectId = typedSession.subject_id;
  if (!subjectId) throw new LearningError(400, 'Session has no subject selected.');

  const liveCompletedIds = Array.isArray(typedSession.state?.liveCompletedIds)
    ? (typedSession.state.liveCompletedIds as string[])
    : [];
  const catalog = await loadSubjectLearningCatalog(
    db,
    subjectId,
    profile.id,
    liveCompletedIds,
    typedSession.exam_type,
  );
  const subjectName = String(typedSession.state?.subjectName || 'this subject');

  const selectedChapters =
    input.chapterId
      ? [input.chapterId]
      : Array.isArray(input.chapterIds) && input.chapterIds.length
        ? input.chapterIds
        : Array.isArray(typedSession.state?.selectedChapterIds) && (typedSession.state.selectedChapterIds as string[]).length
          ? (typedSession.state.selectedChapterIds as string[])
          : catalog.units.map((u) => u.id);

  let pool = catalog.items.filter(
    (item) => !item.unitId || selectedChapters.length === 0 || selectedChapters.includes(item.unitId),
  );
  if (!pool.length) pool = catalog.items;

  if (input.scopeMode === 'high_weightage') {
    pool = [...pool].sort((a, b) => b.examWeightage - a.examWeightage || b.importance - a.importance);
  } else if (input.scopeMode === 'weakest') {
    pool = [...pool].sort((a, b) => a.masteryScore - b.masteryScore);
  }

  const pickedTopic =
    (input.topicId ? catalog.items.find((i) => i.id === input.topicId) : null) ??
    pool.find((i) => !i.completed) ??
    pool[0] ??
    null;

  const targetStage =
    safeRequestedStage === 'confidence_check' && input.confidencePath
      ? (resolveConfidencePathStage(input.confidencePath) as SessionStage)
      : safeRequestedStage;

  let lockieText = '';
  let lockieState = 'talking';
  const cards: LockieSessionCard[] = [];
  let citations: LockieCitation[] = [];
  let chips: LockieSessionChip[] = [];
  const nextState: Record<string, unknown> = {
    ...typedSession.state,
    selectedChapterIds: selectedChapters,
    scopeMode: input.scopeMode || typedSession.state?.scopeMode || 'full',
    activeTopicKey: pickedTopic?.id ?? null,
    activeTopicTitle: pickedTopic?.title ?? subjectName,
  };

  if (input.confidencePath && pickedTopic) {
    const prevConf =
      nextState.topicConfidenceById && typeof nextState.topicConfidenceById === 'object'
        ? (nextState.topicConfidenceById as Record<string, string>)
        : {};
    nextState.topicConfidenceById = { ...prevConf, [pickedTopic.id]: input.confidencePath };
    nextState.difficultyLevel =
      input.confidencePath === 'got_this'
        ? 'hard'
        : input.confidencePath === 'know_a_bit'
          ? 'medium'
          : 'medium';
    nextState.activeDiagnosticMode =
      input.confidencePath === 'know_a_bit'
        ? 'gap_check'
        : input.confidencePath === 'got_this'
          ? 'hard_check'
          : 'full_teach';
  }

  if (targetStage === 'scope_select') {
    const chapterCards = await buildActionableChapterCards(catalog);
    const examLabel =
      typedSession.exam_type === 'mid_sem'
        ? 'Mid-Sem'
        : typedSession.exam_type === 'end_sem'
          ? 'End-Sem'
          : 'revision';
    const scopeChapterList = catalog.units.map((u) => `- **Ch.${u.unit_number}: ${u.name}**`).join('\n');
    nextState.examScopeChapterIds = catalog.units.map((u) => u.id);
    lockieText =
      catalog.units.length > 0
        ? `This is everything in your **${subjectName} ${examLabel}** scope (${catalog.units.length} chapter${catalog.units.length === 1 ? '' : 's'}) — I'll stick with you until we cover **all of it**:\n\n${scopeChapterList}\n\nPick a chapter below to choose its topics, or let me plan the order.`
        : `No chapters are published in **${subjectName}** yet. Ask your admin to publish the syllabus chapters, or switch subjects.`;
    lockieState = 'pointing';
    cards.push({
      type: 'scope_chapters',
      title: `${subjectName} · ${examLabel} Scope (${catalog.units.length} chapters)`,
      subtitle: 'Pick any chapter to select its approved topics',
      data: {
        subjectId,
        examType: typedSession.exam_type,
        chapters: chapterCards,
      },
    });
    chips = [
      { id: 'scope-plan-me', label: 'Plan for me', action: 'plan_for_me', variant: 'primary' },
      { id: 'done-day-scope', label: 'Done for today', action: 'done_for_today', variant: 'ghost' },
    ];
  } else if (targetStage === 'confidence_check') {
    lockieText = pickedTopic
      ? `Up next: **${pickedTopic.title}**. Where are you at with it right now?`
      : `Ready to start **${subjectName}**. How confident do you feel on the first chapter?`;
    lockieState = 'pointing';
    chips = [
      { id: 'conf-new', label: 'Never seen this', action: 'set_confidence', payload: { confidencePath: 'new' }, variant: 'primary' },
      { id: 'conf-bit', label: 'Know a bit', action: 'set_confidence', payload: { confidencePath: 'know_a_bit' }, variant: 'secondary' },
      { id: 'conf-got', label: 'Got this — test me', action: 'set_confidence', payload: { confidencePath: 'got_this' }, variant: 'secondary' },
      { id: 'conf-skip', label: 'Skip / you decide', action: 'set_confidence', payload: { confidencePath: 'new' }, variant: 'ghost' },
    ];
  } else if (targetStage === 'learn') {
    const topicTitle = pickedTopic?.title || subjectName;
    const lockedUnitId = input.chapterId ?? typedSession.current_chapter_id ?? pickedTopic?.unitId ?? null;
    const lockedChapterTitle =
      lockedUnitId ? (catalog.units.find((u) => u.id === lockedUnitId)?.name ?? null) : null;
    const validatedCtx = assertValidTeachingContext({
      userId: profile.id,
      sessionId: typedSession.id,
      subjectId,
      chapterId: lockedUnitId,
      topicId: pickedTopic?.id ?? null,
      topicTitle,
      chapterTitle: lockedChapterTitle,
      subjectName,
    });
    const { passages, citations: foundCitations } = await gatherSubjectCitationsAndPassages(
      db,
      subjectId,
      validatedCtx.chapterId,
      pickedTopic && !pickedTopic.isLiveMaterial ? pickedTopic.id : null,
      validatedCtx.topicTitle,
    );
    citations = foundCitations;

    const { data: personaRow } = await db
      .from('guide_persona_versions')
      .select('lockie_name, tone_dial, emoji_level, hinglish_enabled, greeting_template, style_instructions')
      .eq('is_active', true)
      .maybeSingle();

    const fallbackTeach = buildCleanStructuredFallback(topicTitle, foundCitations);

    const chapterSiblings = pickedTopic?.unitId
      ? catalog.items.filter((i) => i.unitId === pickedTopic.unitId)
      : catalog.items.slice(0, 6);
    const conceptOrderLine =
      chapterSiblings.length > 1
        ? `This chapter has **${chapterSiblings.length} concept${chapterSiblings.length === 1 ? '' : 's'}** — here's the syllabus order: ${chapterSiblings
            .slice(0, 6)
            .map((s, idx) => (s.id === pickedTopic?.id ? `**${idx + 1}. ${s.title}** (now)` : `${idx + 1}. ${s.title}`))
            .join(' → ')}.`
        : `Let's master **${topicTitle}**.`;

    const aiTeach = await generateGroundedTutorText({
      db,
      studentId: profile.id,
      personaRow,
      subjectName,
      topicTitle: validatedCtx.topicTitle,
      chapterTitle: validatedCtx.chapterTitle,
      subjectId,
      chapterId: validatedCtx.chapterId,
      topicId: validatedCtx.topicId,
      sessionId: typedSession.id,
      passages,
      promptInstruction: `Teach ${validatedCtx.topicTitle}${validatedCtx.chapterTitle ? ` (from ${validatedCtx.chapterTitle})` : ''} thoroughly for a TAPMI BBA exam. Provide structured Markdown headings: (1) Intuition & plain-English meaning, (2) Core rule or formula (using $...$ / $$...$$), (3) Worked TAPMI business example step-by-step, and (4) Exam traps to avoid. Never copy raw PDF headers or prefaces.`,
      fallbackText: fallbackTeach,
    });

    const lockedUnitObj = lockedUnitId ? catalog.units.find((u) => u.id === lockedUnitId) : null;
    const plannedIds = Array.isArray(nextState.plannedTopicIds)
      ? (nextState.plannedTopicIds as string[])
      : chapterSiblings.map((s) => s.id);
    const posIdx = pickedTopic ? Math.max(0, plannedIds.indexOf(pickedTopic.id)) : 0;
    const positionLine = formatPositionAnnouncement({
      chapterNumber: lockedUnitObj?.unit_number ?? null,
      chapterTitle: lockedChapterTitle,
      topicIndex: posIdx,
      topicTotal: plannedIds.length,
      topicTitle: validatedCtx.topicTitle,
    });
    lockieText = `${positionLine}\n\n${conceptOrderLine}`;
    lockieState = 'talking';
    cards.push({
      type: 'concept',
      title: topicTitle,
      subtitle: citations[0]?.label || (passages.length ? 'Course slides' : 'Beyond your notes'),
      body: aiTeach.text,
      badge: passages.length === 0 ? 'Beyond your notes' : catalog.isLiveFallback ? 'Live from materials' : 'Core concept',
    });
    chips = [
      { id: 'chk-ready', label: 'Got it, keep going', action: 'start_mastery_check', variant: 'primary' },
      { id: 'chk-slower', label: 'Go slower', action: 'tutor_follow_up', payload: { mode: 'slower' }, variant: 'secondary' },
      { id: 'chk-example', label: 'Show another example', action: 'tutor_follow_up', payload: { mode: 'example' }, variant: 'secondary' },
      { id: 'chk-lost', label: "I'm lost", action: 'tutor_follow_up', payload: { mode: 'lost' }, variant: 'secondary' },
      { id: 'chk-simple', label: 'Explain again simply', action: 'tutor_follow_up', payload: { mode: 'slower' }, variant: 'ghost' },
      { id: 'chk-notes', label: 'Short notes', action: 'short_notes', variant: 'secondary' },
      { id: 'chk-rev', label: 'Revision mode', action: 'revision_mode', variant: 'secondary' },
      { id: 'chk-give-ex', label: 'Give an example', action: 'tutor_follow_up', payload: { mode: 'example' }, variant: 'ghost' },
      { id: 'chk-mem', label: 'Memory trick', action: 'memory_trick', variant: 'secondary' },
      { id: 'chk-vid', label: 'Watch a video', action: 'watch_video', variant: 'secondary' },
      { id: 'chk-test', label: 'Test me', action: 'start_mastery_check', variant: 'secondary' },
      { id: 'chk-left', label: "What's left?", action: 'whats_left', variant: 'ghost' },
      { id: 'chk-done-day', label: 'Done for today', action: 'done_for_today', variant: 'ghost' },
    ];
  } else if (targetStage === 'topic_mastery_check' || targetStage === 'chapter_test') {
    const topicTitle = pickedTopic?.title || subjectName;
    const activeUnitId = input.chapterId ?? pickedTopic?.unitId ?? typedSession.current_chapter_id ?? null;
    const { passages, citations: foundCitations } = await gatherSubjectCitationsAndPassages(
      db,
      subjectId,
      activeUnitId,
      pickedTopic && !pickedTopic.isLiveMaterial ? pickedTopic.id : null,
      topicTitle,
    );
    citations = foundCitations;
    const diagnosticMode = String(nextState.activeDiagnosticMode || 'full_teach');
    const countNeeded =
      targetStage === 'chapter_test'
        ? DEFAULT_CONCEPT_QUIZ_COUNT
        : diagnosticMode === 'gap_check'
          ? 4
          : DEFAULT_CONCEPT_QUIZ_COUNT;
    const difficultyLevel = (String(typedSession.state?.difficultyLevel || 'medium') as AcademicDifficulty);
    const subjectLower = subjectName.toLowerCase();
    const defaultQuestionProfile: 'mcq' | 'written' | 'mixed' =
      subjectLower.includes('anthropology') || subjectLower.includes('rhetoric') || subjectLower.includes('language')
        ? 'written'
        : subjectLower.includes('technology')
          ? 'mixed'
          : 'mcq';
    const configuredProfile = (String(typedSession.state?.questionProfile || defaultQuestionProfile) as 'mcq' | 'written' | 'mixed');
    nextState.questionProfile = configuredProfile;

    const questions = await fetchStrictChapterQuestions({
      db,
      studentId: profile.id,
      subjectId,
      subjectName,
      unitId: activeUnitId,
      topicId: pickedTopic && !pickedTopic.isLiveMaterial ? pickedTopic.id : null,
      topicTitle,
      passages,
      citations: foundCitations,
      difficulty: difficultyLevel,
      limit: countNeeded,
    });

    // Record delivered questions in guide_asked_questions ledger so re-quizzes never repeat prompts
    if (questions.length > 0) {
      try {
        await db.from('guide_asked_questions').upsert(
          questions.map((q) => ({
            user_id: profile.id,
            session_id: sessionId,
            subject_id: subjectId,
            chapter_id: activeUnitId,
            topic_id: pickedTopic?.id ?? null,
            question_id: q.questionId,
            question_fingerprint: fingerprintQuestion(q.prompt),
            asked_at: new Date().toISOString(),
          })),
          { onConflict: 'session_id,question_fingerprint' },
        );
      } catch {
        // Non-fatal if migration not yet applied in an isolated test environment
      }
    }

    const validatedQuestions = questions.filter((q) => {
      const check = validateQuestionScopeAndHints({
        expectedChapterId: activeUnitId,
        questionChapterId: q.chapterId ?? null,
        hintLadder: q.hintLadder ?? [],
      });
      return check.ok;
    });
    const deliverableQuestions = validatedQuestions.length > 0 ? validatedQuestions : questions;

    if (deliverableQuestions.length === 0) {
      const turn = await appendTurn(db, sessionId, profile.id, {
        speaker: 'lockie',
        stage: 'learn',
        content: `I couldn't assemble a verified question set for **${topicTitle}** right now. Let's review the concept notes first and retry in a moment.`,
        chips: [{ id: 'retry-gen', label: 'Retry quiz', action: 'start_mastery_check', variant: 'primary' }],
        lockieState: 'concerned',
      });
      return { session: typedSession, turn };
    }

    nextState.activeCheck = {
      mode: targetStage,
      topicId: pickedTopic?.id ?? null,
      topicTitle,
      questions: deliverableQuestions,
      currentIndex: 0,
      correctCount: 0,
      answeredCount: 0,
    };

    const q0 = deliverableQuestions[0];
    const shortfallNote =
      deliverableQuestions.length < countNeeded
        ? ` *(Note: only ${deliverableQuestions.length} of ${countNeeded} verified questions matched this exact chapter scope right now.)*`
        : '';
    lockieText =
      targetStage === 'chapter_test'
        ? `Challenge accepted. Let's run a **${deliverableQuestions.length}-question chapter test** on **${topicTitle}**.${shortfallNote} Question 1 of ${deliverableQuestions.length}:`
        : `Mastery check on **${topicTitle}** (**${deliverableQuestions.length}** question${deliverableQuestions.length === 1 ? '' : 's'}).${shortfallNote} Question 1:`;
    lockieState = 'focused';
    cards.push({
      type: 'question',
      title: `Question ${q0.index} of ${q0.total}`,
      subtitle: q0.sourceLabel,
      body: q0.prompt,
      data: q0 as unknown as Record<string, unknown>,
    });
    chips = [
      { id: 'q-hint', label: 'Need a hint', action: 'hint', variant: 'secondary' },
      { id: 'q-skip', label: 'Skip / review notes', action: 'go_learn', variant: 'ghost' },
    ];
  }

  const { data: updatedSession } = await db
    .from('guide_sessions')
    .update({
      current_stage: targetStage,
      current_chapter_id: pickedTopic?.unitId ?? typedSession.current_chapter_id,
      current_topic_id: pickedTopic && !pickedTopic.isLiveMaterial ? pickedTopic.id : null,
      confidence_path: input.confidencePath ?? typedSession.confidence_path,
      state: nextState,
      last_activity_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', sessionId)
    .eq('user_id', profile.id)
    .select('*')
    .single();

  const turn = await appendTurn(db, sessionId, profile.id, {
    speaker: 'lockie',
    stage: targetStage,
    content: lockieText,
    cards,
    citations,
    chips,
    lockieState,
    requestId: requestId ? `tr:${requestId}` : null,
  });

  const resumeUnit = pickedTopic?.unitId
    ? catalog.units.find((u) => u.id === pickedTopic.unitId)
    : typedSession.current_chapter_id
      ? catalog.units.find((u) => u.id === typedSession.current_chapter_id)
      : null;
  const resumePlanned = Array.isArray(nextState.plannedTopicIds)
    ? (nextState.plannedTopicIds as string[])
    : [];
  const resumeTopicPos = pickedTopic && resumePlanned.length > 0 ? resumePlanned.indexOf(pickedTopic.id) + 1 : 0;
  const resumeCardTitle = resumeUnit
    ? `Chapter ${resumeUnit.unit_number}: ${resumeUnit.name}${resumeTopicPos > 0 ? ` — topic ${resumeTopicPos}` : ''}`
    : pickedTopic?.title || subjectName;

  await recordLastActivityBestEffort(db, profile.id, {
    activityType: 'guide_concept',
    sessionId,
    subjectId,
    chapterId: pickedTopic?.unitId ?? typedSession.current_chapter_id,
    topicId: pickedTopic && !pickedTopic.isLiveMaterial ? pickedTopic.id : null,
    stepKey: targetStage,
    title: resumeCardTitle,
    subtitle: pickedTopic?.title ? `${pickedTopic.title} · ${subjectName}` : `${subjectName} · Lockie Session`,
    href: `/guide?sessionId=${sessionId}`,
  });

  return {
    session: (updatedSession || typedSession) as LockieSessionRecord,
    turn,
  };
}

export async function respondLockieSession(
  db: SupabaseClient,
  profile: { id: string; full_name?: string | null; nickname?: string | null; semester: number },
  sessionId: string,
  input: {
    message?: string;
    answer?: string | number | null;
    questionId?: string | null;
    requestId?: string | null;
  },
) {
  await rateLimit(db, `guide-session-respond:${profile.id}`, 16);

  const requestId = input.requestId?.trim() || randomUUID();
  const { data: existingTurn } = await db
    .from('guide_session_turns')
    .select('*')
    .eq('session_id', sessionId)
    .eq('user_id', profile.id)
    .eq('request_id', `resp:${requestId}`)
    .maybeSingle();

  const { data: sessionRow } = await db
    .from('guide_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('user_id', profile.id)
    .maybeSingle();
  if (!sessionRow) throw new LearningError(404, 'Study session not found.');
  const session = sessionRow as LockieSessionRecord;

  if (existingTurn) {
    return {
      session,
      lockieTurn: existingTurn as LockieSessionTurnRecord,
      idempotent: true,
    };
  }

  const aiStatus = await getStudentAIAvailability(db, profile.id);
  const rawMessage = typeof input.message === 'string' ? input.message.trim().slice(0, 2000) : '';
  if (rawMessage && aiStatus.pathway === 'minor') {
    const safety = checkMinorPromptSafety(rawMessage);
    if (!safety.safe) {
      throw new LearningError(422, safety.reason ?? 'Please keep questions focused on your coursework.');
    }
  }

  const settings = await readSessionSettings(db);
  const nextState = { ...(session.state || {}) } as Record<string, unknown>;
  const turnsSinceBreak = Number(nextState.turnsSinceBreak || 0) + 1;
  nextState.turnsSinceBreak = turnsSinceBreak;

  // Case 1: Grading an answer to an active check question
  const activeCheck = nextState.activeCheck as
    | {
        mode: SessionStage;
        topicId: string | null;
        topicTitle: string;
        questions: LockieQuestionCardData[];
        currentIndex: number;
        correctCount: number;
        answeredCount: number;
      }
    | undefined;

  if (input.answer !== undefined && input.answer !== null && activeCheck?.questions?.length) {
    const currentQ = activeCheck.questions[activeCheck.currentIndex];
    if (!currentQ) {
      throw new LearningError(400, 'No active question to grade.');
    }

    const displayStudentText =
      currentQ.questionType === 'mcq' && Array.isArray(currentQ.options)
        ? `Selected: ${currentQ.options[Number(input.answer)] ?? String(input.answer)}`
        : typeof input.answer === 'object'
          ? JSON.stringify(input.answer)
          : String(input.answer);

    const studentTurn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'student',
      stage: session.current_stage,
      content: displayStudentText,
    });

    let graded = gradeSessionQuestion({ question: currentQ, studentAnswer: input.answer });
    if (graded.requiresRubric && graded.studentText && currentQ.validationMethod === 'rubric') {
      const aiGrade = await gradeShortAnswerWithRubric({
        db,
        studentId: profile.id,
        question: currentQ,
        studentText: String(graded.studentText),
      });
      if (aiGrade) {
        graded = {
          correct: aiGrade.correct,
          valid: true,
          feedback: aiGrade.feedback,
          requiresRubric: true,
          studentText: graded.studentText,
        };
      }
    }

    const updatedCorrect = activeCheck.correctCount + (graded.correct ? 1 : 0);
    const updatedAnswered = activeCheck.answeredCount + 1;
    const streakCorrect = graded.correct ? Number(nextState.streakCorrect || 0) + 1 : 0;
    const streakWrong = graded.correct ? 0 : Number(nextState.streakWrong || 0) + 1;
    const currentDiff = String(nextState.difficultyLevel || 'medium');
    const ladder: AcademicDifficulty[] = ['easy', 'medium', 'hard', 'exam_killer'];
    const curRank = Math.max(0, ladder.indexOf(currentDiff as AcademicDifficulty));
    const nextDifficulty: AcademicDifficulty = graded.correct
      ? ladder[Math.min(ladder.length - 1, curRank + 1)]
      : streakWrong >= 2
        ? ladder[Math.max(1, curRank - 1)]
        : (ladder[curRank] ?? nextAdaptiveDifficulty(currentDiff, streakCorrect, streakWrong));
    nextState.streakCorrect = streakCorrect;
    nextState.streakWrong = streakWrong;
    nextState.difficultyLevel = nextDifficulty;

    if (!graded.correct) {
      // Save mistake safely to Mistake Notebook with unique per-question source_ref
      try {
        const { error: mistakeErr } = await db.from('mistake_items').upsert(
          {
            user_id: profile.id,
            topic_id: isUuid(activeCheck.topicId) ? activeCheck.topicId : null,
            subject_id: session.subject_id,
            question_id: isUuid(currentQ.questionId) ? currentQ.questionId : null,
            source_kind: 'other',
            source_ref: `guide:${sessionId}:${currentQ.questionId}`,
            source_reference: {
              sessionId,
              chapterId: session.current_chapter_id,
              topicTitle: activeCheck.topicTitle,
              sourceLabel: currentQ.sourceLabel,
              questionType: currentQ.questionType,
            },
            original_question: currentQ.prompt.slice(0, 800),
            incorrect_answer: displayStudentText.slice(0, 300),
            misconception_summary: `Missed ${activeCheck.topicTitle}: ${currentQ.prompt.slice(0, 140)}`,
            correct_concept_summary: (graded.feedback || currentQ.explanation).slice(0, 500),
            status: 'due',
            next_review_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,source_kind,source_ref' },
        );
        if (mistakeErr) {
          console.warn('[guide] mistake_items upsert failed', { code: mistakeErr.code, message: mistakeErr.message });
        }
      } catch (err) {
        console.warn('[guide] mistake_items upsert threw', err instanceof Error ? err.message : String(err));
      }
    }

    let perAnswerXp = 0;
    if (graded.correct) {
      const diffScale: Record<string, number> = { easy: 5, medium: 10, hard: 15, exam_killer: 20 };
      const xpAmt = diffScale[String(currentQ.difficulty || nextState.difficultyLevel || 'medium')] ?? 10;
      const awardKey = `${sessionId}:${currentQ.questionId}`;
      const xpRes = await awardTopicXpOnce(db, profile.id, awardKey, xpAmt);
      perAnswerXp = xpRes.points;
    }

    const cards: LockieSessionCard[] = [
      {
        type: 'feedback',
        title: graded.correct ? `Spot on!${perAnswerXp > 0 ? ` +${perAnswerXp} XP` : ''}` : 'Not quite — worked solution below',
        badge: graded.correct ? (perAnswerXp > 0 ? `Correct · +${perAnswerXp} XP` : 'Correct') : 'Saved to Mistake Notebook',
        body: graded.feedback || currentQ.explanation,
        data: {
          correct: graded.correct,
          xpEarned: perAnswerXp,
          topicTitle: activeCheck.topicTitle,
          workedSolution: currentQ.workedSolution,
          sourceLabel: currentQ.sourceLabel,
          beyondNotes: currentQ.beyondNotes,
        },
      },
    ];

    const hasMore = activeCheck.currentIndex + 1 < activeCheck.questions.length;
    if (hasMore) {
      const nextIdx = activeCheck.currentIndex + 1;
      const nextQ = activeCheck.questions[nextIdx];

    nextState.activeCheck = {
        ...activeCheck,
        currentIndex: nextIdx,
        correctCount: updatedCorrect,
        answeredCount: updatedAnswered,
      };
      cards.push({
        type: 'question',
        title: `Question ${nextQ.index} of ${nextQ.total}`,
        subtitle: nextQ.sourceLabel,
        body: nextQ.prompt,
        data: nextQ as unknown as Record<string, unknown>,
      });

      await db
        .from('guide_sessions')
        .update({ state: nextState, last_activity_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', sessionId)
        .eq('user_id', profile.id);

      const lockieTurn = await appendTurn(db, sessionId, profile.id, {
        speaker: 'lockie',
        stage: session.current_stage,
        content: graded.correct
          ? `Nice! That's ${updatedCorrect}/${updatedAnswered} so far. Next question:`
          : `Good attempt — saved that point to your Mistake Notebook so we reinforce it. Next question:`,
        cards,
        chips: [
          { id: 'q-hint', label: 'Need a hint', action: 'hint', variant: 'secondary' },
          { id: 'q-done', label: 'Done for today', action: 'done_for_today', variant: 'ghost' },
        ],
        lockieState: graded.correct ? 'thumbsup' : 'concerned',
        requestId: `resp:${requestId}`,
      });

      return { session, studentTurn, lockieTurn };
    }

    // Topic check finished -> evaluate mastery outcome
    const outcome = evaluateSessionMasteryOutcome({
      correctCount: updatedCorrect,
      totalCount: updatedAnswered,
      thresholdPercent: settings.mastery_threshold,
    });

    let xpEarned = 0;
    const topicId = activeCheck.topicId;

    if (isUuid(topicId)) {
      await db.from('topic_mastery').upsert(
        {
          user_id: profile.id,
          topic_id: topicId,
          mastery_score: outcome.scorePct,
          mastery_level: outcome.locked ? 'strong' : 'shaky',
          confidence: Math.min(1, outcome.scorePct / 100),
          last_assessed_at: new Date().toISOString(),
          evidence_metadata: { source: 'lockie_session', sessionId, scorePct: outcome.scorePct },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,topic_id' },
      );

      if (outcome.locked) {
        await db.from('student_topic_progress').upsert(
          {
            student_id: profile.id,
            topic_id: topicId,
            completed: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'student_id,topic_id' },
        );
        await db
          .from('plan_items')
          .update({ status: 'completed', completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq('user_id', profile.id)
          .eq('topic_id', topicId)
          .neq('status', 'completed');

        const xpRes = await awardTopicXpOnce(db, profile.id, topicId, 25);
        xpEarned = xpRes.points;
      }
    } else if (outcome.locked && topicId) {
      const prevLive = Array.isArray(nextState.liveCompletedIds)
        ? (nextState.liveCompletedIds as string[])
        : [];
      if (!prevLive.includes(topicId)) {
        nextState.liveCompletedIds = [...prevLive, topicId];
      }
    }

    delete nextState.activeCheck;

    const canonical = session.subject_id
      ? await computeCanonicalSubjectProgress(db, profile.id, session.subject_id)
      : null;

    cards.push({
      type: 'progress',
      title: outcome.locked ? `${activeCheck.topicTitle} locked!` : `${activeCheck.topicTitle} needs one more round`,
      badge: outcome.locked ? `${outcome.scorePct}% · Locked${xpEarned ? ` · +${xpEarned} XP` : ''}` : `${outcome.scorePct}% score`,
      body: outcome.locked
        ? `You scored ${updatedCorrect}/${updatedAnswered} (threshold ${settings.mastery_threshold}%). Progress: **${canonical?.completedItems ?? 0}/${canonical?.totalItems ?? 0} topics · ${canonical?.completionPercent ?? 0}%**.`
        : `You got ${updatedCorrect}/${updatedAnswered}. Let's quickly revisit the key idea or try one more check.`,
      data: {
        locked: outcome.locked,
        scorePct: outcome.scorePct,
        xpEarned,
        completionPercent: canonical?.completionPercent ?? null,
      },
    });

    if (turnsSinceBreak >= 12) {
      cards.push({
        type: 'break_reminder',
        title: 'Quick breather check',
        body: 'You’ve put in a solid streak here. Grab water or take a 5-minute stretch if you want — your progress is saved.',
      });
      nextState.turnsSinceBreak = 0;
    }

    const isChapterTestDone = activeCheck.mode === 'chapter_test';
    const nextStage: SessionStage = outcome.locked ? 'topic_complete' : 'learn';
    await db
      .from('guide_sessions')
      .update({
        current_stage: nextStage,
        difficulty_level: String(nextState.difficultyLevel || 'hard'),
        autosaved_at: new Date().toISOString(),
        state: nextState,
        last_activity_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', profile.id);

    const chips: LockieSessionChip[] = outcome.locked
      ? [
          ...(isChapterTestDone
            ? [
                { id: 'next-chapter', label: 'Start next chapter →', action: 'next_chapter_in_syllabus', variant: 'primary' as const },
                { id: 'drill-more', label: 'Nah, drill this more', action: 'start_mastery_check', variant: 'secondary' as const },
              ]
            : [
                { id: 'next-topic', label: 'Yes, next topic →', action: 'next_topic', variant: 'primary' as const },
                { id: 'drill-more', label: 'Nah, drill this more', action: 'start_mastery_check', variant: 'secondary' as const },
                { id: 'chap-test', label: 'Take chapter test', action: 'start_chapter_test', variant: 'secondary' as const },
              ]),
          { id: 'done-day', label: 'Done for today', action: 'done_for_today', variant: 'ghost' },
        ]
      : [
          {
            id: 'reteach-wrong',
            label: 'Re-teach what I missed & re-quiz',
            action: 'tutor_follow_up',
            payload: { mode: 'lost' },
            variant: 'primary',
          },
          { id: 'retry-chk', label: 'Re-quiz with new questions', action: 'start_mastery_check', variant: 'secondary' },
          { id: 'done-day', label: 'Done for today', action: 'done_for_today', variant: 'ghost' },
        ];

    const lockieTurn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'lockie',
      stage: nextStage,
      content: outcome.locked
        ? `You're solid 💪 what's next? ${xpEarned > 0 ? `(+${xpEarned} XP earned!)` : ''}`
        : `You scored **${outcome.scorePct}%** (${updatedCorrect}/${updatedAnswered}) — below the **${settings.mastery_threshold}%** mark. Let's re-teach exactly what tripped you up, then hit a fresh set of **different questions**.`,
      cards,
      chips,
      lockieState: outcome.lockieState,
      requestId: `resp:${requestId}`,
    });

    return { session: { ...session, current_stage: nextStage, state: nextState }, studentTurn, lockieTurn };
  }

  // Case 2: Student asked a free-text question
  if (!rawMessage) {
    throw new LearningError(400, 'Enter a question or select an answer.');
  }

  const studentTurn = await appendTurn(db, sessionId, profile.id, {
    speaker: 'student',
    stage: session.current_stage,
    content: rawMessage,
  });

  const topicTitle = String(session.state?.activeTopicTitle || session.state?.subjectName || 'Course Topic');
  const subjectName = String(session.state?.subjectName || 'this subject');
  const { passages, citations } = await gatherSubjectCitationsAndPassages(
    db,
    session.subject_id || '',
    session.current_chapter_id,
    session.current_topic_id,
    `${topicTitle} ${rawMessage}`,
  );

  const { data: personaRow } = await db
    .from('guide_persona_versions')
    .select('lockie_name, tone_dial, emoji_level, hinglish_enabled, greeting_template, style_instructions')
    .eq('is_active', true)
    .maybeSingle();

  const deterministicFallback = buildCleanStructuredFallback(topicTitle, citations);

  const aiResult = await generateGroundedTutorText({
    db,
    studentId: profile.id,
    personaRow,
    subjectName,
    topicTitle,
    passages,
    promptInstruction: `Student question inside ${topicTitle}: "${rawMessage}". Answer directly from the sources with crisp clarity.`,
    fallbackText: deterministicFallback,
  });

  const lockieTurn = await appendTurn(db, sessionId, profile.id, {
    speaker: 'lockie',
    stage: session.current_stage,
    content: aiResult.text,
    citations,
    chips: [
      { id: 'cont-check', label: 'Check my understanding', action: 'start_mastery_check', variant: 'primary' },
      { id: 'cont-next', label: 'Next topic', action: 'next_topic', variant: 'secondary' },
      { id: 'cont-done', label: 'Done for today', action: 'done_for_today', variant: 'ghost' },
    ],
    lockieState: aiResult.aiUsed ? 'talking' : 'concerned',
    requestId: `resp:${requestId}`,
  });

  await db
    .from('guide_sessions')
    .update({ state: nextState, last_activity_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', sessionId)
    .eq('user_id', profile.id);

  return { session, studentTurn, lockieTurn };
}

export async function actionLockieSession(
  db: SupabaseClient,
  profile: { id: string; full_name?: string | null; nickname?: string | null; semester: number },
  sessionId: string,
  input: {
    action: string;
    payload?: Record<string, unknown>;
    requestId?: string | null;
  },
) {
  const action = String(input.action || '').trim();
  const payload = input.payload ?? {};

  // Per-student rate limit (never global) so rapid retries from one student never affect others
  try {
    await rateLimit(db, `guide-session-action:${profile.id}`, 30);
  } catch {
    throw new LearningError(
      429,
      "Whoa, slow down a sec! You've sent a lot of actions very quickly — give me a few seconds and tap again.",
      'RATE_LIMITED',
    );
  }

  if (action === 'select_exam') {
    const requestedType: 'mid_sem' | 'end_sem' | 'general' =
      payload.examType === 'mid_sem' || payload.examType === 'end_sem' ? payload.examType : 'general';
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const subjectId = session.subject_id || '';
    const subjectName = String(session.state?.subjectName || 'this subject');
    const { data: revisions } = await db
      .from('syllabus_revisions')
      .select('id, exam_type')
      .eq('subject_id', subjectId)
      .eq('status', 'published');
    const availableTypes = Array.from(new Set((revisions ?? []).map((r) => String(r.exam_type))));
    const hasRequested = requestedType === 'general' || availableTypes.includes(requestedType);

    if (!hasRequested) {
      const altChips: LockieSessionChip[] = availableTypes.map((t) => ({
        id: `exam-alt-${t}`,
        label: t === 'end_sem' ? 'Switch to End-Sem' : t === 'mid_sem' ? 'Switch to Mid-Sem' : `Switch to ${t}`,
        action: 'select_exam',
        payload: { examType: t },
        variant: 'primary',
      }));
      altChips.push({
        id: 'exam-rev-fallback',
        label: 'Just revising',
        action: 'select_exam',
        payload: { examType: 'general' },
        variant: 'secondary',
      });
      const label = requestedType === 'mid_sem' ? 'Mid-Sem' : 'End-Sem';
      const altText = availableTypes.length
        ? ` We DO have a published syllabus for **${availableTypes.map((t) => (t === 'end_sem' ? 'End-Sem' : t === 'mid_sem' ? 'Mid-Sem' : t)).join(', ')}**.`
        : ' No exam syllabus is published yet, so we can revise straight from your uploaded chapters.';
      const turn = await appendTurn(db, sessionId, profile.id, {
        speaker: 'lockie',
        stage: 'exam_select',
        content: `Heads up: there's no published **${label}** syllabus for **${subjectName}** yet.${altText}`,
        chips: altChips,
        lockieState: 'pointing',
        requestId: input.requestId ? `exam:${input.requestId}` : null,
      });
      return { session, turn };
    }

    await db
      .from('guide_sessions')
      .update({
        exam_type: requestedType,
        current_stage: 'scope_select',
        state: { ...session.state, examTypeChosen: requestedType },
        last_activity_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', profile.id);

    return transitionLockieSession(db, profile, sessionId, {
      toStage: 'scope_select',
      requestId: input.requestId,
    });
  }

  if (action === 'set_scope' || action === 'plan_for_me') {
    const scopeMode = action === 'plan_for_me' ? 'full' : typeof payload.scopeMode === 'string' ? payload.scopeMode : 'full';
    const chapterIds = Array.isArray(payload.chapterIds)
      ? payload.chapterIds.filter((c): c is string => typeof c === 'string')
      : undefined;
    return transitionLockieSession(db, profile, sessionId, {
      toStage: 'confidence_check',
      scopeMode,
      chapterIds,
      requestId: input.requestId,
    });
  }

  if (action === 'start_chapter') {
    const chapterId = typeof payload.chapterId === 'string' ? payload.chapterId : null;
    if (!chapterId) {
      return transitionLockieSession(db, profile, sessionId, {
        toStage: 'scope_select',
        requestId: input.requestId,
      });
    }
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const subjectId = session.subject_id || '';
    const subjectName = String(session.state?.subjectName || 'this subject');
    const liveCompleted = Array.isArray(session.state?.liveCompletedIds)
      ? (session.state.liveCompletedIds as string[])
      : [];
    const catalog = await loadSubjectLearningCatalog(db, subjectId, profile.id, liveCompleted, session.exam_type);
    const chapter = catalog.units.find((u) => u.id === chapterId);
    if (!chapter) {
      throw new LearningError(404, 'Selected chapter was not found in this subject.');
    }
    const chapterTopics = catalog.items.filter(
      (item) => item.unitId === chapterId && !item.isLiveMaterial,
    );
    const allTopics = chapterTopics.length > 0 ? chapterTopics : catalog.items.filter((item) => item.unitId === chapterId);

    if (allTopics.length === 0) {
      const turn = await appendTurn(db, sessionId, profile.id, {
        speaker: 'lockie',
        stage: 'scope_select',
        content: `No approved topics are mapped yet for **Ch.${chapter.unit_number}: ${chapter.name}** (${subjectName}). Pick another chapter or let me know once your admin approves topics for this chapter.`,
        chips: [{ id: 'back-chapters', label: 'Back to chapters', action: 'add_chapter', variant: 'primary' }],
        lockieState: 'concerned',
        requestId: input.requestId ? `ch:${input.requestId}` : null,
      });
      return { session, turn };
    }

    const nextState: Record<string, unknown> = {
      ...session.state,
      activeChapterId: chapterId,
      selectedChapterIds: [chapterId],
      chapterTopicsCandidateIds: allTopics.map((t) => t.id),
    };

    await db
      .from('guide_sessions')
      .update({
        current_chapter_id: chapterId,
        current_stage: 'scope_select',
        state: nextState,
        last_activity_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', profile.id);

    const topicChips: LockieSessionChip[] = [
      {
        id: 'ch-teach-all',
        label: 'Teach the whole chapter',
        action: 'select_topics',
        payload: { chapterId, topicIds: allTopics.map((t) => t.id), studyMode: 'teach' },
        variant: 'primary',
      },
      {
        id: 'ch-revise-all',
        label: 'Revise the whole chapter',
        action: 'select_topics',
        payload: { chapterId, topicIds: allTopics.map((t) => t.id), studyMode: 'revise' },
        variant: 'secondary',
      },
      ...allTopics.map((t, idx) => ({
        id: `topic-pick-${idx}`,
        label: `${idx + 1}. ${t.title}`,
        action: 'select_topics',
        payload: { chapterId, topicIds: [t.id], studyMode: 'teach' },
        variant: 'ghost' as const,
      })),
    ];

    const listText = allTopics
      .map((t, idx) => `${idx + 1}. **${t.title}**${t.completed ? ' ✅' : ''}`)
      .join('\n');
    const turn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'lockie',
      stage: 'scope_select',
      content: `Here are the **${allTopics.length} approved topic${allTopics.length === 1 ? '' : 's'}** in **Chapter ${chapter.unit_number}: ${chapter.name}**:\n\n${listText}\n\nPick a specific topic, or choose to teach or revise the whole chapter.`,
      chips: topicChips,
      lockieState: 'pointing',
      requestId: input.requestId ? `ch:${input.requestId}` : null,
    });
    return { session: { ...session, current_chapter_id: chapterId, state: nextState }, turn };
  }

  if (action === 'select_topics') {
    const chapterId = typeof payload.chapterId === 'string' ? payload.chapterId : null;
    const rawIds = Array.isArray(payload.topicIds)
      ? payload.topicIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
    const studyMode = payload.studyMode === 'revise' ? 'revise' : 'teach';
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const subjectId = session.subject_id || '';
    const liveCompleted = Array.isArray(session.state?.liveCompletedIds)
      ? (session.state.liveCompletedIds as string[])
      : [];
    const catalog = await loadSubjectLearningCatalog(db, subjectId, profile.id, liveCompleted, session.exam_type);
    const activeChapterId = chapterId ?? session.current_chapter_id ?? null;
    const chapter = activeChapterId ? catalog.units.find((u) => u.id === activeChapterId) : null;
    const orderedSelected = catalog.items.filter(
      (item) => rawIds.includes(item.id) && (!activeChapterId || item.unitId === activeChapterId),
    );
    const chosen = orderedSelected.length > 0 ? orderedSelected : catalog.items.filter((i) => i.unitId === activeChapterId);
    if (chosen.length === 0) {
      throw new LearningError(400, 'No valid topics found for the selected plan.');
    }

    const nextState: Record<string, unknown> = {
      ...session.state,
      activeChapterId,
      studyMode,
      plannedTopicIds: chosen.map((t) => t.id),
      plannedTopicTitles: chosen.map((t) => t.title),
      plannedTopicIndex: 0,
      activeTopicKey: chosen[0].id,
      activeTopicTitle: chosen[0].title,
    };

    await db
      .from('guide_sessions')
      .update({
        current_chapter_id: activeChapterId,
        current_topic_id: !chosen[0].isLiveMaterial ? chosen[0].id : null,
        state: nextState,
        last_activity_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', profile.id);

    const planLines = chosen.map((t, i) => `${i + 1}. **${t.title}**`).join('\n');
    const modeLabel = studyMode === 'revise' ? 'Revision plan' : 'Teaching plan';
    const turn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'lockie',
      stage: 'scope_select',
      content: `Here's your **${modeLabel}**${chapter ? ` for **Chapter ${chapter.unit_number}: ${chapter.name}**` : ''} (${chosen.length} topic${chosen.length === 1 ? '' : 's'} in syllabus order):\n\n${planLines}\n\nReady to kick off **${chosen[0].title}**?`,
      chips: [
        {
          id: 'start-plan-go',
          label: 'Start this plan →',
          action: 'next_topic',
          payload: { topicId: chosen[0].id, chapterId: activeChapterId },
          variant: 'primary',
        },
        {
          id: 'change-topics',
          label: 'Change topics',
          action: 'start_chapter',
          payload: { chapterId: activeChapterId },
          variant: 'ghost',
        },
      ],
      lockieState: 'pointing',
      requestId: input.requestId ? `plan:${input.requestId}` : null,
    });
    return { session: { ...session, current_chapter_id: activeChapterId, state: nextState }, turn };
  }

  if (action === 'next_chapter_in_syllabus') {
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const subjectId = session.subject_id || '';
    const liveCompleted = Array.isArray(session.state?.liveCompletedIds)
      ? (session.state.liveCompletedIds as string[])
      : [];
    const catalog = await loadSubjectLearningCatalog(db, subjectId, profile.id, liveCompleted, session.exam_type);
    const scopeIds = Array.isArray(session.state?.examScopeChapterIds)
      ? (session.state.examScopeChapterIds as string[])
      : catalog.units.map((u) => u.id);
    const orderedUnits = scopeIds.length
      ? catalog.units.filter((u) => scopeIds.includes(u.id))
      : catalog.units;
    const curIdx = orderedUnits.findIndex((u) => u.id === session.current_chapter_id);
    const nextUnit = curIdx >= 0 ? orderedUnits[curIdx + 1] : orderedUnits[0];
    if (!nextUnit) {
      return completeLockieSession(db, profile.id, sessionId);
    }
    return actionLockieSession(db, profile, sessionId, {
      action: 'start_chapter',
      payload: { chapterId: nextUnit.id },
      requestId: input.requestId,
    });
  }

  if (action === 'add_chapter') {
    return transitionLockieSession(db, profile, sessionId, {
      toStage: 'scope_select',
      requestId: input.requestId,
    });
  }

  if (action === 'switch_subject' || action === 'new_session') {
    await db
      .from('guide_sessions')
      .update({ status: 'abandoned', updated_at: new Date().toISOString() })
      .eq('id', sessionId)
      .eq('user_id', profile.id);
    return { abandoned: true };
  }

  if (action === 'set_confidence') {
    const confidencePath =
      payload.confidencePath === 'know_a_bit' || payload.confidencePath === 'got_this'
        ? payload.confidencePath
        : 'new';
    return transitionLockieSession(db, profile, sessionId, {
      toStage: 'confidence_check',
      confidencePath,
      requestId: input.requestId,
    });
  }

  if (action === 'start_mastery_check' || action === 'start_chapter_test') {
    return transitionLockieSession(db, profile, sessionId, {
      toStage: action === 'start_chapter_test' ? 'chapter_test' : 'topic_mastery_check',
      requestId: input.requestId,
    });
  }

  if (action === 'go_learn') {
    return transitionLockieSession(db, profile, sessionId, {
      toStage: 'learn',
      requestId: input.requestId,
    });
  }

  if (action === 'next_topic') {
    const topicId = typeof payload.topicId === 'string' ? payload.topicId : null;
    return transitionLockieSession(db, profile, sessionId, {
      toStage: 'confidence_check',
      topicId,
      requestId: input.requestId,
    });
  }

  if (action === 'ask_quick') {
    const prompt = typeof payload.prompt === 'string' ? payload.prompt : 'Explain this step clearly.';
    return respondLockieSession(db, profile, sessionId, {
      message: prompt,
      requestId: input.requestId,
    });
  }

  if (action === 'tutor_follow_up' || action === 'short_notes' || action === 'revision_mode') {
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const topicTitle = String(session.state?.activeTopicTitle || session.state?.subjectName || 'Course Topic');
    const subjectName = String(session.state?.subjectName || 'this subject');
    const { passages, citations } = await gatherSubjectCitationsAndPassages(
      db,
      session.subject_id || '',
      session.current_chapter_id,
      session.current_topic_id,
      `${topicTitle} ${action}`,
    );
    const { data: personaRow } = await db
      .from('guide_persona_versions')
      .select('lockie_name, tone_dial, emoji_level, hinglish_enabled, greeting_template, style_instructions')
      .eq('is_active', true)
      .maybeSingle();

    const prevAngles = Array.isArray(session.state?.followUpAngles)
      ? (session.state.followUpAngles as string[])
      : [];
    const mode = action === 'tutor_follow_up' ? String(payload.mode || 'slower') : action;
    const angleTag = `${mode}#${prevAngles.length + 1}`;
    const avoidClause = prevAngles.length
      ? `Avoid repeating previous angles (${prevAngles.slice(-4).join(', ')}); use a completely fresh analogy or numerical example.`
      : '';

    const instructionByMode: Record<string, string> = {
      slower: `Explain ${topicTitle} much more slowly in tiny steps using: (1) a brand-new everyday analogy, (2) one fresh step-by-step worked example with every intermediate calculation, and (3) a crisp memory trick. ${avoidClause}`,
      example: `Give a brand-new step-by-step TAPMI BBA numerical or business case example for ${topicTitle} showing every intermediate calculation clearly with a short reason per line. ${avoidClause}`,
      lost: `The student said "I'm lost" on ${topicTitle}. Reset gently using: (1) a completely new simple analogy (coffee shop / college fest / startup budget), (2) one ultra-clear worked example with zero skipped steps, and (3) a 1-line memory trick. ${avoidClause}`,
      short_notes: `Produce ultra-crisp 1-page exam revision notes for ${topicTitle}: Definition (1 line), Formula Box (KaTeX), 3 Key Rules, and 2 Common Traps.`,
      revision_mode: `Switch to high-speed Revision Mode for ${topicTitle}: give 4 rapid recall bullets + 1 quick self-check prompt at the end.`,
    };

    const aiResult = await generateGroundedTutorText({
      db,
      studentId: profile.id,
      personaRow,
      subjectName,
      topicTitle,
      chapterId: session.current_chapter_id,
      topicId: session.current_topic_id,
      sessionId,
      passages,
      promptInstruction: instructionByMode[mode] || instructionByMode.slower,
      fallbackText: buildCleanStructuredFallback(topicTitle, citations),
      preferredTier: mode === 'example' ? 'flash' : 'frontier',
    });

    let finalFollowUpText = aiResult.text;
    if (mode === 'slower' || mode === 'lost') {
      let videoNote = '';
      try {
        const vQuery = db
          .from('video_recommendations')
          .select('title, youtube_url, duration_label')
          .eq('status', 'approved')
          .limit(1);
        const vRes = session.current_topic_id
          ? await vQuery.eq('topic_id', session.current_topic_id)
          : session.current_chapter_id
            ? await vQuery.eq('unit_id', session.current_chapter_id)
            : await vQuery;
        const vid = (vRes.data ?? [])[0] as { title?: string; youtube_url?: string; duration_label?: string } | undefined;
        videoNote = vid?.youtube_url
          ? `\n\n**Watch it instead:** [${vid.title}](${vid.youtube_url})${vid.duration_label ? ` (${vid.duration_label})` : ''}`
          : `\n\n**Video:** No vetted walkthrough video is linked for **${topicTitle}** yet — check [Watch It Instead](/watch) later.`;
      } catch {
        videoNote = `\n\n**Video:** No vetted walkthrough video is linked for **${topicTitle}** yet.`;
      }
      finalFollowUpText = `${aiResult.text}${videoNote}`;
    }

    const updatedAngles = [...prevAngles, angleTag].slice(-10);
    await db
      .from('guide_sessions')
      .update({
        state: { ...session.state, followUpAngles: updatedAngles },
        last_activity_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', profile.id);

    const turn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'lockie',
      stage: session.current_stage,
      content: finalFollowUpText,
      citations,
      chips: [
        { id: 'fu-ready', label: 'Got it, keep going', action: 'start_mastery_check', variant: 'primary' },
        { id: 'fu-slower', label: 'Go slower', action: 'tutor_follow_up', payload: { mode: 'slower' }, variant: 'secondary' },
        { id: 'fu-ex', label: 'Show another example', action: 'tutor_follow_up', payload: { mode: 'example' }, variant: 'secondary' },
        { id: 'fu-lost', label: "I'm lost", action: 'tutor_follow_up', payload: { mode: 'lost' }, variant: 'secondary' },
        { id: 'fu-notes', label: 'Short notes', action: 'short_notes', variant: 'ghost' },
      ],
      lockieState: 'talking',
      requestId: input.requestId ? `fu:${input.requestId}` : null,
    });
    return { session, turn };
  }

  if (action === 'whats_left') {
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const subjectId = session.subject_id || '';
    const liveCompleted = Array.isArray(session.state?.liveCompletedIds)
      ? (session.state.liveCompletedIds as string[])
      : [];
    const catalog = subjectId
      ? await loadSubjectLearningCatalog(db, subjectId, profile.id, liveCompleted, session.exam_type)
      : { items: [], units: [], resources: [], graph: { topics: [] }, isLiveFallback: false };
    const selectedChapterIds = Array.isArray(session.state?.selectedChapterIds)
      ? (session.state.selectedChapterIds as string[])
      : [];
    const cov = verifySyllabusCoverage({
      items: catalog.items,
      examType: session.exam_type,
      selectedChapterIds,
    });

    const checklistBody = [
      `**Syllabus completion:** **${cov.completionPct}%** (${cov.completedCount}/${cov.total} concepts completed)`,
      cov.remainingTitles.length
        ? `**Remaining next:**\n${cov.remainingTitles.slice(0, 6).map((t, i) => `${i + 1}. ${t}`).join('\n')}`
        : '**Everything in this selected scope is complete!** Ready for a full chapter test.',
    ].join('\n\n');

    const turn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'lockie',
      stage: session.current_stage,
      content: `Here is your live syllabus check for **${String(session.state?.subjectName || 'this subject')}**:`,
      cards: [
        {
          type: 'progress',
          title: "What's left in your syllabus",
          badge: `${cov.remainingCount} remaining`,
          body: checklistBody,
          data: { completionPct: cov.completionPct, remainingCount: cov.remainingCount },
        },
      ],
      chips: [
        { id: 'wl-go', label: 'Back to current concept', action: 'go_learn', variant: 'primary' },
        { id: 'wl-test', label: 'Chapter test', action: 'start_chapter_test', variant: 'secondary' },
        { id: 'wl-done', label: 'Done for today', action: 'done_for_today', variant: 'ghost' },
      ],
      lockieState: 'pointing',
      requestId: input.requestId ? `wl:${input.requestId}` : null,
    });
    return { session, turn };
  }

  if (action === 'memory_trick') {
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const topicTitle = String(session.state?.activeTopicTitle || session.state?.subjectName || 'Course Topic');
    const subjectName = String(session.state?.subjectName || 'this subject');
    let savedAid: { title: string; mnemonic: string; explanation: string } | null = null;
    try {
      const q = db
        .from('memory_aids')
        .select('title, mnemonic, explanation')
        .eq('status', 'approved')
        .limit(1);
      const filtered = session.current_topic_id
        ? await q.eq('topic_id', session.current_topic_id)
        : session.current_chapter_id
          ? await q.eq('unit_id', session.current_chapter_id)
          : await q;
      const row = (filtered.data ?? [])[0];
      if (row) savedAid = { title: String(row.title), mnemonic: String(row.mnemonic), explanation: String(row.explanation || '') };
    } catch {
      // memory_aids migration arrives in Stage 5
    }

    if (savedAid) {
      const turn = await appendTurn(db, sessionId, profile.id, {
        speaker: 'lockie',
        stage: session.current_stage,
        content: `Here's a sticky memory hook for **${topicTitle}**:\n\n> **${savedAid.mnemonic}**\n\n${savedAid.explanation}`,
        chips: [
          { id: 'mem-test', label: 'Test me on it', action: 'start_mastery_check', variant: 'primary' },
          { id: 'mem-lab', label: 'Open Memory Lab', action: 'go_learn', variant: 'secondary' },
        ],
        lockieState: 'happy',
      });
      return { session, turn };
    }

    const { passages, citations } = await gatherSubjectCitationsAndPassages(
      db,
      session.subject_id || '',
      session.current_chapter_id,
      session.current_topic_id,
      topicTitle,
    );
    const aiResult = await generateGroundedTutorText({
      db,
      studentId: profile.id,
      personaRow: null,
      subjectName,
      topicTitle,
      passages,
      promptInstruction: `Create one memorable acronym, visual hook, or 2-line rhyme so a TAPMI student never forgets the key formula or steps of ${topicTitle}.`,
      fallbackText: `Memory hook for **${topicTitle}**: anchor the **Definition → Condition → Formula → Business Check** sequence before solving.`,
    });
    const turn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'lockie',
      stage: session.current_stage,
      content: aiResult.text,
      citations,
      chips: [
        { id: 'mem-chk', label: 'Got it, test me', action: 'start_mastery_check', variant: 'primary' },
        { id: 'mem-back', label: 'Back to lesson', action: 'go_learn', variant: 'secondary' },
      ],
      lockieState: 'happy',
    });
    return { session, turn };
  }

  if (action === 'watch_video') {
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const topicTitle = String(session.state?.activeTopicTitle || session.state?.subjectName || 'Course Topic');
    const subjectName = String(session.state?.subjectName || 'this subject');
    let videos: Array<{ id: string; title: string; youtube_url: string; duration_label?: string }> = [];
    try {
      const q = db
        .from('video_recommendations')
        .select('id, title, youtube_url, duration_label')
        .eq('status', 'approved')
        .limit(3);
      const filtered = session.current_topic_id
        ? await q.eq('topic_id', session.current_topic_id)
        : session.current_chapter_id
          ? await q.eq('unit_id', session.current_chapter_id)
          : await q;
      videos = (filtered.data ?? []) as typeof videos;
    } catch {
      // video_recommendations arrives in Stage 5
    }

    const content = videos.length
      ? `Here are curated videos for **${topicTitle}**:\n\n${videos.map((v) => `- [${v.title}](${v.youtube_url})${v.duration_label ? ` (${v.duration_label})` : ''}`).join('\n')}`
      : `We're matching the best walkthrough video for **${topicTitle}** (${subjectName}) inside [Watch It Instead](/watch). Meanwhile, want another worked example right here?`;

    const turn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'lockie',
      stage: session.current_stage,
      content,
      chips: [
        { id: 'vid-ex', label: 'Show worked example here', action: 'tutor_follow_up', payload: { mode: 'example' }, variant: 'primary' },
        { id: 'vid-chk', label: 'Test me', action: 'start_mastery_check', variant: 'secondary' },
      ],
      lockieState: 'pointing',
    });
    return { session, turn };
  }

  if (action === 'hint') {
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const activeCheck = session.state?.activeCheck as
      | { questions: LockieQuestionCardData[]; currentIndex: number; hintStepByIndex?: Record<string, number> }
      | undefined;
    const q = activeCheck?.questions?.[activeCheck.currentIndex];
    const hintStepMap = { ...(activeCheck?.hintStepByIndex ?? {}) };
    const idxKey = String(activeCheck?.currentIndex ?? 0);
    const step = Number(hintStepMap[idxKey] ?? 0);
    const ladder = Array.isArray(q?.hintLadder) && q.hintLadder.length > 0 ? q.hintLadder : [];
    const hintText =
      ladder[Math.min(step, Math.max(0, ladder.length - 1))] ||
      q?.hint ||
      'Write out the known values and the governing condition from the question stem first.';

    if (activeCheck) {
      hintStepMap[idxKey] = step + 1;
      await db
        .from('guide_sessions')
        .update({
          state: { ...session.state, activeCheck: { ...activeCheck, hintStepByIndex: hintStepMap } },
          updated_at: new Date().toISOString(),
        })
        .eq('id', sessionId)
        .eq('user_id', profile.id);
    }

    const turn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'lockie',
      stage: session.current_stage,
      content: hintText,
      lockieState: 'pointing',
    });
    return { session, turn };
  }

  if (action === 'done_for_today') {
    const { session } = await getLockieSession(db, profile.id, sessionId);
    const subjectName = String(session.state?.subjectName || 'your subject');
    const activeTitle = String(session.state?.activeTopicTitle || subjectName);
    const activeCheck = session.state?.activeCheck as
      | { currentIndex?: number; questions?: unknown[] }
      | undefined;
    const resumeMetadata = {
      examType: session.exam_type,
      chapterId: session.current_chapter_id,
      topicId: session.current_topic_id,
      activeTopicTitle: activeTitle,
      currentStage: session.current_stage,
      confidencePath: session.confidence_path,
      plannedTopicIds: session.state?.plannedTopicIds ?? null,
      plannedTopicIndex: session.state?.plannedTopicIndex ?? 0,
      questionIndex: activeCheck ? (activeCheck.currentIndex ?? 0) + 1 : null,
      totalQuestions: activeCheck?.questions?.length ?? null,
    };

    const canonical = session.subject_id
      ? await computeCanonicalSubjectProgress(db, profile.id, session.subject_id)
      : null;

    const { error: pauseErr } = await db
      .from('guide_sessions')
      .update({
        status: 'paused_for_day',
        autosaved_at: new Date().toISOString(),
        resume_metadata: resumeMetadata,
        last_activity_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', profile.id);

    if (pauseErr) {
      throw new LearningError(500, 'Could not save your session pause right now. Please retry.');
    }

    const qProgressNote =
      resumeMetadata.questionIndex && resumeMetadata.totalQuestions
        ? ` (paused at question ${resumeMetadata.questionIndex} of ${resumeMetadata.totalQuestions})`
        : '';

    const summaryCard: LockieSessionCard = {
      type: 'summary',
      title: 'See you tomorrow · Today’s wrap-up saved',
      subtitle: subjectName,
      body: [
        `• **Today:** Covered **${activeTitle}**${qProgressNote} in ${subjectName}.`,
        `• **Progress:** **${canonical?.completionPercent ?? 0}%** syllabus completion (${canonical?.completedItems ?? 0}/${canonical?.totalItems ?? 0} units).`,
        `• **Next session:** Pick up directly on **${activeTitle}** with zero lost progress.`,
      ].join('\n'),
    };

    const turn = await appendTurn(db, sessionId, profile.id, {
      speaker: 'lockie',
      stage: session.current_stage,
      content: 'Nice shift today! See you tomorrow — your exact spot is saved safely.',
      cards: [summaryCard],
      chips: [
        { id: 'resume-btn', label: `Continue ${activeTitle}`, action: 'resume_session', variant: 'primary' },
        { id: 'new-sess-btn', label: 'Something else / Switch subject', action: 'switch_subject', variant: 'secondary' },
      ],
      lockieState: 'sleeping',
      requestId: input.requestId ? `done:${input.requestId}` : null,
    });

    await recordLastActivityBestEffort(db, profile.id, {
      activityType: 'session',
      sessionId,
      subjectId: session.subject_id,
      chapterId: session.current_chapter_id,
      topicId: session.current_topic_id,
      stepKey: session.current_stage,
      title: `Paused: ${activeTitle}`,
      subtitle: `${subjectName} · Resume where you left off`,
      href: `/guide?sessionId=${sessionId}`,
    });

    return {
      session: { ...session, status: 'paused_for_day' as const, resume_metadata: resumeMetadata },
      turn,
    };
  }

  throw new LearningError(400, `Unsupported session action: ${action}`);
}

export async function completeLockieSession(
  db: SupabaseClient,
  studentId: string,
  sessionId: string,
) {
  const { session } = await getLockieSession(db, studentId, sessionId);
  const canonical = session.subject_id
    ? await computeCanonicalSubjectProgress(db, studentId, session.subject_id)
    : null;

  const subjectName = String(session.state?.subjectName || 'this subject');
  const liveCompletedIds = Array.isArray(session.state?.liveCompletedIds)
    ? (session.state.liveCompletedIds as string[])
    : [];
  const catalog = session.subject_id
    ? await loadSubjectLearningCatalog(db, session.subject_id, studentId, liveCompletedIds, session.exam_type)
    : null;
  const scopeIds = Array.isArray(session.state?.examScopeChapterIds)
    ? (session.state.examScopeChapterIds as string[])
    : [];
  const inScopeTopics = (catalog?.items ?? []).filter(
    (t) => !scopeIds.length || !t.unitId || scopeIds.includes(t.unitId),
  );
  const isAssessedTopic = (t: MaterialUnitTopic) => Boolean((t as MaterialUnitTopic & { assessed?: boolean }).assessed);
  const passedTopics = inScopeTopics.filter((t) => t.completed && isAssessedTopic(t));
  const gapTopics = inScopeTopics.filter((t) => !(t.completed && isAssessedTopic(t)));
  const allVerified = inScopeTopics.length > 0 && gapTopics.length === 0;
  const checklistLines = inScopeTopics.slice(0, 30).map((t) =>
    t.completed && isAssessedTopic(t)
      ? `✅ **${t.title}** — taught & passed`
      : `⚠️ **${t.title}** — ${isAssessedTopic(t) ? 'needs higher score' : 'not assessed yet'}`,
  );

  const testedReady =
    canonical?.readinessPercent !== null && canonical?.readinessPercent !== undefined
      ? `${canonical.readinessPercent}% weightage assessed`
      : 'Not yet formally tested across topics';

  const { data: updated } = await db
    .from('guide_sessions')
    .update({
      status: 'completed',
      current_stage: 'completed',
      completed_at: new Date().toISOString(),
      state: {
        ...session.state,
        syllabusVerification: {
          verifiedAt: new Date().toISOString(),
          total: inScopeTopics.length,
          passed: passedTopics.length,
          gaps: gapTopics.length,
          allVerified,
        },
      },
      last_activity_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', sessionId)
    .eq('user_id', studentId)
    .select('*')
    .single();

  const turn = await appendTurn(db, sessionId, studentId, {
    speaker: 'lockie',
    stage: 'completed',
    content: allVerified
      ? `Huge win! Every single syllabus topic in **${subjectName}** is taught and passed (${passedTopics.length}/${inScopeTopics.length}).`
      : `Syllabus cross-verification for **${subjectName}**: **${passedTopics.length}/${inScopeTopics.length}** topics have verified teaching & passing records (${gapTopics.length} gap${gapTopics.length === 1 ? '' : 's'} left to close).`,
    cards: [
      {
        type: 'summary',
        title: allVerified ? `${subjectName} — Full Syllabus Verified ✅` : `${subjectName} — Syllabus Gap Checklist ⚠️`,
        body:
          checklistLines.length > 0
            ? checklistLines.join('\n')
            : `Completion: **${canonical?.completionPercent ?? 0}%** · Weightage tested: **${testedReady}**.`,
      },
    ],
    chips: allVerified
      ? [
          { id: 'go-sample', label: 'Try timed sample paper', action: 'open_sample_paper', variant: 'primary' },
          { id: 'go-start-new', label: 'Start another session', action: 'new_session', variant: 'secondary' },
        ]
      : [
          {
            id: 'close-gaps',
            label: `Close remaining gaps (${gapTopics.length})`,
            action: 'next_topic',
            payload: gapTopics[0] ? { topicId: gapTopics[0].id } : undefined,
            variant: 'primary',
          },
          { id: 'go-sample', label: 'Try timed sample paper', action: 'open_sample_paper', variant: 'secondary' },
        ],
    lockieState: allVerified ? 'celebrating' : 'pointing',
  });

  return { session: (updated || session) as LockieSessionRecord, turn };
}

export async function getLockieSessionPlan(db: SupabaseClient, studentId: string, semester: number, sessionId: string) {
  const { session } = await getLockieSession(db, studentId, sessionId);
  if (!session.subject_id) return { plan: null, items: [], readiness: null };
  return ensureOrReadStudentPlan(db, studentId, session.subject_id, semester);
}

export async function getLockieSessionMap(db: SupabaseClient, studentId: string, sessionId: string) {
  const { session } = await getLockieSession(db, studentId, sessionId);
  if (!session.subject_id) return { nodes: [], edges: [], chapters: [], isLiveFallback: false };
  const [liveCompletedIds, mapData] = [
    Array.isArray(session.state?.liveCompletedIds)
      ? (session.state.liveCompletedIds as string[])
      : [],
    await buildSubjectHierarchicalMindmap(db, session.subject_id, studentId),
  ];

  // Reflect any live-material chapter ticks inside live fallback mindmap
  const nodes = mapData.nodes.map((n) => {
    const isCompletedLive = liveCompletedIds.some((id) => n.unitId && id.includes(n.unitId));
    if (!isCompletedLive) return n;
    return { ...n, masteryScore: 100, visualState: 'strong' as const };
  });

  return {
    ...mapData,
    nodes,
  };
}

export async function resumeLockieSession(db: SupabaseClient, studentId: string, sessionId: string) {
  const { session, turns } = await getLockieSession(db, studentId, sessionId);
  const { data: updated } = await db
    .from('guide_sessions')
    .update({
      status: 'active',
      autosaved_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', sessionId)
    .eq('user_id', studentId)
    .select('*')
    .single();

  const activeTitle = String(session.state?.activeTopicTitle || session.state?.subjectName || 'your chapter');
  const activeCheck = session.state?.activeCheck as
    | { questions?: LockieQuestionCardData[]; currentIndex?: number }
    | undefined;
  const activeQuestion = activeCheck?.questions?.[activeCheck.currentIndex ?? 0];

  const resumeCards: LockieSessionCard[] = activeQuestion
    ? [
        {
          type: 'question',
          title: `Question ${activeQuestion.index} of ${activeQuestion.total}`,
          subtitle: activeQuestion.sourceLabel,
          body: activeQuestion.prompt,
          data: activeQuestion as unknown as Record<string, unknown>,
        },
      ]
    : [];

  const resumeChapterLabel =
    session.current_chapter_id && session.state?.subjectCode
      ? `${String(session.state.subjectCode)} · `
      : '';
  const resumePrompt = activeQuestion
    ? `Welcome back! Ready to continue **${resumeChapterLabel}${activeTitle}**, question ${activeQuestion.index} of ${activeQuestion.total}?`
    : `Welcome back! Picking up right where we paused on **${resumeChapterLabel}${activeTitle}** (step: **${session.current_stage}**):`;

  const resumeChips: LockieSessionChip[] = activeQuestion
    ? [
        { id: 'res-hint', label: 'Need a hint', action: 'hint', variant: 'secondary' },
        { id: 'res-switch', label: 'Something else', action: 'add_chapter', variant: 'ghost' },
      ]
    : [
        { id: 'res-cont', label: `Continue ${activeTitle}`, action: 'go_learn', variant: 'primary' },
        { id: 'res-check', label: 'Check my understanding', action: 'start_mastery_check', variant: 'secondary' },
        { id: 'res-else', label: 'Something else', action: 'add_chapter', variant: 'ghost' },
      ];

  const resumeTurn = await appendTurn(db, sessionId, studentId, {
    speaker: 'lockie',
    stage: session.current_stage,
    content: resumePrompt,
    cards: resumeCards,
    chips: resumeChips,
    lockieState: 'greeting',
  });

  return {
    session: (updated || { ...session, status: 'active' }) as LockieSessionRecord,
    turns: [...turns, resumeTurn],
    resumed: true,
  };
}

export async function deleteLockieSession(db: SupabaseClient, studentId: string, sessionId: string) {
  const { error } = await db
    .from('guide_sessions')
    .delete()
    .eq('id', sessionId)
    .eq('user_id', studentId);
  if (error) throw new LearningError(500, 'Could not delete study session.');
  await logActivity(db, {
    userId: studentId,
    feature: 'guide_mode',
    action: 'session:delete',
    status: 'completed',
    summary: 'Deleted Lockie session by user request',
  });
  return { deleted: true };
}

export async function requireGuideSessionContext() {
  const ctx = await guideContext();
  if (!ctx.guideSettings.enabled) {
    return { ctx: null, disabledResponse: guideDisabledResponse() };
  }
  const sessionSettings = await readSessionSettings(ctx.db);
  if (sessionSettings.kill_switch_sessions) {
    return {
      ctx: null,
      disabledResponse: new Response(
        JSON.stringify({ error: 'Lockie Sessions are temporarily paused by administrators.', code: 'SESSION_PAUSED' }),
        { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' } },
      ),
    };
  }
  return { ctx, disabledResponse: null };
}

import { planHelp } from '@/lib/billing/help.mjs';
import 'server-only';
import { boardNotes } from '@/lib/tutor/board-notes';
import { budgetedOpenAI } from '@/lib/ai/budgeted-openai';
import { SHORT_VOICE } from './lockie-voice.mjs';
import { draftListener } from './live-draft';
import type { SupabaseClient } from '@supabase/supabase-js';
import { FULL_ANSWER } from '@/lib/ai/full-answer.mjs';
import { getStudentAIAvailability } from '@/lib/ai/gateway';
import { logActivity } from '@/lib/learning/activity-log';
import { getCanonicalChapterProgress } from '@/lib/learning/progress-server';
import { type StudentContext } from '@/lib/learning/server';
import { checkEntitlement, consumeEntitlement } from './entitlements-server';
import { executeRegisteredCapability } from './capability-registry';
import {
  buildContextualSuggestionChips,
  generateGroundedAnswer,
  getCompleteChapterOutline,
  resolveStudentAcademicContext,
  retrieveSemesterScopedMaterials,
} from './answer-engine';

export interface AssistantActionLink {
  type: 'navigate' | 'open_document' | 'start_guide_session' | 'start_quiz';
  label: string;
  href: string;
  resourceId?: string;
  pageNumber?: number;
}

export interface AssistantCitation {
  resourceId: string;
  title: string;
  label: string;
  pageNumber?: number | null;
}

export interface SiteAssistantResponse {
  answer: string;
  actions: AssistantActionLink[];
  citations: AssistantCitation[];
  usedBeyondNotes: boolean;
  usedWebSearch: boolean;
  followUpChips: Array<{ label: string; prompt: string }>;
  entitlement:
    | Awaited<ReturnType<typeof checkEntitlement>>
    | Awaited<ReturnType<typeof consumeEntitlement>>;
  toolsUsed: string[];
}

const VERIFIED_STUDENT_ROUTES = new Set([
  '/dashboard',
  '/guide',
  '/subjects',
  '/subjects/syllabus',
  '/vault',
  '/study-companion',
  '/rescue-kit',
  '/quiz',
  '/arena',
  '/leaderboard',
  '/community',
  '/doubts',
  '/toppers',
  '/memory-lab',
  '/watch',
  '/premium',
  '/my-subscription',
  '/settings',
  '/feedback',
  '/privacy',
]);

export function sanitizeAssistantRoute(href: string): string | null {
  const trimmed = href.trim();
  if (!trimmed.startsWith('/')) return null;
  const basePath = trimmed.split('?')[0].split('#')[0];
  if (VERIFIED_STUDENT_ROUTES.has(basePath)) return trimmed;
  if (/^\/subjects\/[a-z0-9-]+(?:\/chapters\/[a-f0-9-]+)?$/i.test(basePath)) {
    return trimmed;
  }
  return null;
}

async function searchSiteKnowledge(db: SupabaseClient, query: string) {
  const { data } = await db
    .from('lockie_site_knowledge')
    .select('slug, title, category, route, summary, body, keywords')
    .eq('is_published', true)
    .order('title', { ascending: true });

  const q = query.toLowerCase();
  const rows = (data ?? []) as Array<{
    slug: string;
    title: string;
    category: string;
    route: string;
    summary: string;
    body: string;
    keywords: string[];
  }>;

  const scored = rows
    .map((row) => {
      const hay = `${row.title} ${row.summary} ${row.body} ${(row.keywords ?? []).join(' ')}`.toLowerCase();
      let score = 0;
      for (const term of q.split(/\s+/).filter((t) => t.length >= 2)) {
        if (hay.includes(term)) score += 1;
        if (row.title.toLowerCase().includes(term) || (row.keywords ?? []).some((k) => k.toLowerCase() === term)) {
          score += 2;
        }
      }
      return { row, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  return scored.map((s) => s.row);
}

async function getAssistantContextData(context: StudentContext, query: string, currentPath: string) {
  const { effectiveSem, course, webSearchEnabled } = await resolveStudentAcademicContext(context);
  const subjectNames = new Map(course.subjects.map((s) => [s.id, s]));
  const chapterOutline = getCompleteChapterOutline(course, query);

  const [knowledgeMatches, examsRes, canonical, materialExcerpts, followUpChips, whiteboard] = await Promise.all([
    searchSiteKnowledge(context.db, query),
    context.db
      .from('exam_events')
      .select('id, name, exam_type, start_date, semester, semester_id')
      .eq('status', 'published')
      .eq('active', true)
      .gte('start_date', new Date().toISOString().slice(0, 10))
      .order('start_date', { ascending: true })
      .limit(8),
    getCanonicalChapterProgress(context.db, context.profile.id),
    retrieveSemesterScopedMaterials(context.db, course, query, 10),
    buildContextualSuggestionChips(context.db, currentPath, chapterOutline?.subjectName),
    boardNotes(context.db, { units: course.chapters.map((chapter) => chapter.id) }, query, 3500),
  ]);

  const progressRows = course.subjects.slice(0, 8).map((sub) => {
    const chRows = canonical.chapters.filter((c) => c.subject_id === sub.id);
    const completed = chRows.filter((c) => c.chapter_completed).length;
    const total = chRows.length;
    return {
      subjectId: sub.id,
      code: sub.code,
      name: sub.name,
      slug: sub.slug,
      completionPercent: total > 0 ? Math.round((completed * 100) / total) : 0,
    };
  });

  const semesterExams = (examsRes.data ?? []).filter(
    (e) =>
      (e.semester_id && e.semester_id === effectiveSem.semesterId) ||
      !e.semester ||
      e.semester === effectiveSem.semesterNumber,
  );

  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 4);

  const matchingResources = course.resources
    .filter((r) => {
      if (!r.accessible) return false;
      if (terms.length === 0) return true;
      const sub = subjectNames.get(r.subject_id);
      const hay = `${r.title} ${r.description} ${sub?.name ?? ''} ${sub?.code ?? ''}`.toLowerCase();
      return terms.some((t) => hay.includes(t));
    })
    .slice(0, 6);

  return {
    effectiveSem,
    course,
    webSearchEnabled,
    chapterOutline,
    knowledgeMatches,
    semesterExams,
    progressRows,
    matchingResources,
    materialExcerpts,
    followUpChips,
    whiteboard,
  };
}

export async function runSiteAssistant(
  context: StudentContext,
  input: {
    message: string;
    currentPath?: string;
    requestId: string;
    reportProblem?: { page: string; detail: string } | null;
  },
  signal: AbortSignal,
): Promise<SiteAssistantResponse> {
  const cleanMessage = input.message.trim().slice(0, 3000);
  if (!cleanMessage && !input.reportProblem) {
    throw new Error('Ask a question or pick a quick chip first.');
  }

  // Deterministic problem report tool
  if (input.reportProblem) {
    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'site_assistant:report_problem',
      status: 'completed',
      summary: `Problem report on ${input.reportProblem.page}: ${input.reportProblem.detail}`.slice(0, 120),
      correlationId: `assistant:report:${input.requestId}`,
      metadata: { page: input.reportProblem.page },
    });
    const ent = await checkEntitlement(context.db, context.profile.id, 'site_assistant');
    return {
      answer: 'Logged that issue for the admin team right away. Thanks for flagging it.',
      actions: [],
      citations: [],
      usedBeyondNotes: false,
      usedWebSearch: false,
      followUpChips: [],
      entitlement: ent,
      toolsUsed: ['report_problem'],
    };
  }

  // Plan and payment questions have one right answer, so they never go to the AI.
  const help = planHelp(cleanMessage, input.currentPath);
  if (help) {
    return {
      answer: help.answer,
      actions: help.actions as AssistantActionLink[],
      citations: [],
      usedBeyondNotes: false,
      usedWebSearch: false,
      followUpChips: [],
      entitlement: await checkEntitlement(context.db, context.profile.id, 'site_assistant'),
      toolsUsed: ['plan_help'],
    };
  }

  const toolsUsed = ['search_site_knowledge', 'get_progress', 'get_exam_calendar', 'search_materials'];
  const capCtx = {
    db: context.db,
    studentId: context.profile.id,
    semester: context.profile.semester,
    paid: context.paid,
    authorizedResourceIds: new Set<string>(),
    authorizedResourceTitles: new Map<string, string>(),
  };
  const wantsMemory = /\b(memory|mnemonic|trick|memorize|memorise|acronym|remember)\b/i.test(cleanMessage);
  const wantsVideo = /\b(video|youtube|watch|walkthrough|lecture)\b/i.test(cleanMessage);

  const [ctxData, entitlement, aiAvailability, memoryCap, videoCap] = await Promise.all([
    getAssistantContextData(context, cleanMessage, input.currentPath || '/'),
    checkEntitlement(context.db, context.profile.id, 'site_assistant'),
    getStudentAIAvailability(context.db, context.profile.id),
    wantsMemory ? executeRegisteredCapability('get_memory_trick', { query: cleanMessage, subjectId: null }, capCtx) : Promise.resolve(null),
    wantsVideo ? executeRegisteredCapability('get_video', { query: cleanMessage, subjectId: null }, capCtx) : Promise.resolve(null),
  ]);
  if (wantsMemory && memoryCap?.ok) toolsUsed.push('get_memory_trick');
  if (wantsVideo && videoCap?.ok) toolsUsed.push('get_video');

  // Deterministic fast-path for pure platform/navigation/calendar/progress queries (costs 0 AI credits)
  const lower = cleanMessage.toLowerCase();
  const isPureNavOrCalendar =
    /\b(where|how do i|find|open|take me|go to|next exam|upcoming exam|my progress|how is my progress|past papers|switch semester)\b/i.test(
      lower,
    ) &&
    ctxData.materialExcerpts.length === 0 &&
    !/\b(explain|define|derive|solve|calculate|formula|example|why|difference between)\b/i.test(lower);

  if (isPureNavOrCalendar || !aiAvailability.enabled || !entitlement.allowed || !process.env.OPENAI_API_KEY) {
    const actions: AssistantActionLink[] = [];
    for (const k of ctxData.knowledgeMatches.slice(0, 3)) {
      const safeRoute = sanitizeAssistantRoute(k.route);
      if (safeRoute) {
        actions.push({
          type: k.route === '/guide' ? 'start_guide_session' : k.route === '/quiz' ? 'start_quiz' : 'navigate',
          label: `Open ${k.title}`,
          href: safeRoute,
        });
      }
    }
    for (const r of ctxData.matchingResources.slice(0, 2)) {
      actions.push({
        type: 'open_document',
        label: `Preview: ${r.title}`,
        href: `/vault?item=${encodeURIComponent(r.id)}`,
        resourceId: r.id,
        pageNumber: 1,
      });
    }

    const examLine = ctxData.semesterExams[0]
      ? `Next exam in ${ctxData.effectiveSem.semesterName || `Semester ${ctxData.effectiveSem.semesterNumber}`}: **${ctxData.semesterExams[0].name}** on ${ctxData.semesterExams[0].start_date}.`
      : `No upcoming exam dates posted for ${ctxData.effectiveSem.semesterName || `Semester ${ctxData.effectiveSem.semesterNumber}`} right now.`;

    const progressLine =
      ctxData.progressRows.length > 0
        ? `Current semester progress: ${ctxData.progressRows
            .slice(0, 4)
            .map((p) => `${p.code} (${p.completionPercent}%)`)
            .join(', ')}.`
        : 'No published subjects in your active semester yet.';

    let answer = '';
    if (ctxData.knowledgeMatches.length > 0) {
      const top = ctxData.knowledgeMatches[0];
      answer = `**${top.title}** — ${top.summary}\n\n${top.body}\n\n${examLine}`;
    } else if (/exam/i.test(lower)) {
      answer = `${examLine}\n\n${progressLine}`;
    } else if (/progress/i.test(lower)) {
      answer = `${progressLine}\n\n${examLine}`;
    } else if (!entitlement.allowed && !isPureNavOrCalendar) {
      answer = `${entitlement.reason || 'Free assistant trial credits used.'}\n\n${examLine}\n${progressLine}`;
      actions.push({ type: 'navigate', label: 'View LOCKD+ plans', href: '/premium' });
    } else if (!aiAvailability.enabled && !isPureNavOrCalendar) {
      answer = `${aiAvailability.message || 'AI teaching is paused right now.'} Here is what I found from your platform tools:\n\n${examLine}\n${progressLine}`;
    } else {
      answer = `${examLine}\n\n${progressLine}`;
    }

    return {
      answer,
      actions: actions.slice(0, 4),
      citations: ctxData.materialExcerpts.map((ex) => ({
        resourceId: ex.resourceId,
        title: ex.title,
        label: `${ex.title}, p. ${ex.pageNumber}`,
        pageNumber: ex.pageNumber,
      })),
      usedBeyondNotes: false,
      usedWebSearch: false,
      followUpChips: ctxData.followUpChips,
      entitlement,
      toolsUsed,
    };
  }

  // Grounded OpenAI Responses API execution (shared answer-engine + optional Admin web_search)
  const client = budgetedOpenAI({ db: context.db, studentId: context.profile.id, task: 'source-guide' });
  const schema = {
    type: 'object',
    properties: {
      answer: { type: 'string' },
      usedBeyondNotes: { type: 'boolean' },
      usedWebSearch: { type: 'boolean' },
      suggestedActions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string' },
            label: { type: 'string' },
            href: { type: 'string' },
            resourceId: { type: 'string' },
            pageNumber: { type: 'number' },
          },
        },
      },
    },
  };

  const prompt = [
    `You are Lockie, the site-wide personal tutor and campus guide on LOCKD.IN for TAPMI BBA students.`,
    SHORT_VOICE,
    FULL_ANSWER,
    `Student page: ${input.currentPath || '/dashboard'} · Active semester: ${ctxData.effectiveSem.semesterName || `Semester ${ctxData.effectiveSem.semesterNumber}`}.`,
    `Student Question: ${cleanMessage}`,
    ``,
    `Verified Knowledge Entries:\n${JSON.stringify(ctxData.knowledgeMatches)}`,
    `Complete Chapter Outline (if matched):\n${JSON.stringify(ctxData.chapterOutline)}`,
    `Upcoming Semester Exams:\n${JSON.stringify(ctxData.semesterExams)}`,
    `Student Subject Progress:\n${JSON.stringify(ctxData.progressRows)}`,
    ...(ctxData.whiteboard.length
      ? [`How you already teach this on the whiteboard in AI Tutor. Teach it the same way (same comparisons, same tricks) in fresh words, and never read it out:\n${ctxData.whiteboard.join('\n\n')}`]
      : []),
    `Accessible Course Excerpts:\n${JSON.stringify(ctxData.materialExcerpts)}`,
    `Accessible Resources:\n${JSON.stringify(ctxData.matchingResources.map((r) => ({ id: r.id, title: r.title, category: r.category })))}`,
    ...(memoryCap?.ok && Number(memoryCap.count || 0) > 0
      ? [`Memory Lab Tricks:\n${JSON.stringify(memoryCap.aids)}`]
      : []),
    ...(videoCap?.ok && Number(videoCap.count || 0) > 0
      ? [`Curated Watch It Instead Videos:\n${JSON.stringify(videoCap.videos)}`]
      : []),
    ``,
    `Strict Rules:`,
    `1. Give complete, thorough, well-structured explanations with headings, LaTeX math ($...$ / $$...$$), tables, formulas, and worked examples. When complete chapter notes are requested, cover EVERY topic listed in the Complete Chapter Outline — never truncate early.`,
    `2. Cite uploaded excerpts using exact title and page number. If using general academic knowledge beyond uploaded notes, set usedBeyondNotes = true and start that section with "**Beyond your notes**".${ctxData.webSearchEnabled ? ' If using live web search results, set usedWebSearch = true and label them "**From the web**".' : ''}`,
    `3. ONLY include routes from Verified Knowledge Entries or /guide, /quiz, /vault, /subjects, /rescue-kit, /memory-lab, /watch, /arena, /arena/group, /settings, /premium. Never invent routes or unverified facts.`,
  ].join('\n');

  const generated = await generateGroundedAnswer({
    db: context.db,
    studentId: context.profile.id,
    client,
    prompt,
    schema,
    webSearchEnabled: ctxData.webSearchEnabled,
    question: cleanMessage,
    outline: ctxData.chapterOutline,
    signal,
    onText: draftListener(),
  });

  if (!generated.answer) {
    throw new Error('Lockie returned an empty answer. Please try again.');
  }

  // Consume 1 entitlement credit ONLY AFTER verified non-empty AI completion
  const nextEntitlement = await consumeEntitlement(
    context.db,
    context.profile.id,
    'site_assistant',
    input.requestId,
  );

  const validResIds = new Set(ctxData.course.resources.filter((r) => r.accessible).map((r) => r.id));
  const safeActions: AssistantActionLink[] = [];
  for (const act of generated.suggestedActions) {
    const safeHref = act.href ? sanitizeAssistantRoute(act.href) : null;
    if (!safeHref || !act.label) continue;
    const validRes = act.resourceId && validResIds.has(act.resourceId) ? act.resourceId : undefined;
    safeActions.push({
      type:
        act.type === 'open_document' && validRes
          ? 'open_document'
          : act.type === 'start_guide_session'
            ? 'start_guide_session'
            : act.type === 'start_quiz'
              ? 'start_quiz'
              : 'navigate',
      label: act.label.slice(0, 60),
      href: safeHref,
      resourceId: validRes,
      pageNumber: validRes && Number(act.pageNumber) >= 1 ? Number(act.pageNumber) : undefined,
    });
  }

  await logActivity(context.db, {
    userId: context.profile.id,
    feature: 'guide_mode',
    action: 'site_assistant:ask',
    status: 'completed',
    summary: cleanMessage.slice(0, 120),
    correlationId: `assistant:${input.requestId}`,
    metadata: { toolsCount: toolsUsed.length, webSearchUsed: generated.usedWebSearch },
  });

  return {
    answer: generated.answer,
    actions: safeActions.slice(0, 4),
    citations: ctxData.materialExcerpts.map((ex) => ({
      resourceId: ex.resourceId,
      title: ex.title,
      label: `${ex.title}, p. ${ex.pageNumber}`,
      pageNumber: ex.pageNumber,
    })),
    usedBeyondNotes: generated.usedBeyondNotes,
    usedWebSearch: generated.usedWebSearch,
    followUpChips: ctxData.followUpChips,
    entitlement: nextEntitlement,
    toolsUsed: generated.usedWebSearch ? [...toolsUsed, 'web_search'] : toolsUsed,
  };
}

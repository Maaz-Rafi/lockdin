import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { openAIModels, openAIRequest } from '@/lib/ai/openai-responses.mjs';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
import { catalog, type StudentContext } from '@/lib/learning/server';
import { draftView, fieldSoFar, keepWhole } from './draft-view.mjs';
import { runHybridGuideJson } from './hybrid-ai';

export interface CompleteChapterOutline {
  subjectName: string;
  subjectCode: string;
  chapterName: string;
  topics: Array<{ id: string; name: string; description: string }>;
  resourceTitles: string[];
}

export interface RetrievedMaterialExcerpt {
  resourceId: string;
  title: string;
  pageNumber: number;
  excerpt: string;
}

export async function resolveStudentAcademicContext(context: StudentContext) {
  const [effectiveSem, course, guideCfg] = await Promise.all([
    getEffectiveStudentSemester(context.db, context.profile),
    catalog(context),
    context.db
      .from('guide_settings')
      .select('web_search_enabled')
      .eq('singleton', true)
      .maybeSingle()
      .then((res) => res.data, () => null),
  ]);
  return {
    effectiveSem,
    course,
    webSearchEnabled: Boolean(guideCfg?.web_search_enabled),
  };
}

export function getCompleteChapterOutline(
  course: Awaited<ReturnType<typeof catalog>>,
  query: string,
): CompleteChapterOutline | null {
  const q = query.toLowerCase();
  const matchedChapter = course.chapters.find((c) => {
    const numLabel = `chapter ${c.display_label?.trim() || c.unit_number}`.toLowerCase();
    return q.includes(c.name.toLowerCase()) || q.includes(numLabel);
  });
  const targetChapter =
    matchedChapter ??
    course.chapters.find((c) => {
      const sub = course.subjects.find((s) => s.id === c.subject_id);
      return sub ? q.includes(sub.name.toLowerCase()) || q.includes(sub.code.toLowerCase()) : false;
    });

  if (!targetChapter) return null;
  const sub = course.subjects.find((s) => s.id === targetChapter.subject_id);
  const topics = course.topics
    .filter((t) => t.unit_id === targetChapter.id)
    .map((t) => ({ id: t.id, name: t.name, description: t.description }));
  const resourceTitles = course.resources
    .filter((r) => r.unit_id === targetChapter.id && r.accessible)
    .map((r) => r.title);

  return {
    subjectName: sub?.name ?? 'Subject',
    subjectCode: sub?.code ?? '',
    chapterName: targetChapter.name,
    topics,
    resourceTitles,
  };
}

export async function retrieveSemesterScopedMaterials(
  db: SupabaseClient,
  course: Awaited<ReturnType<typeof catalog>>,
  query: string,
  limit = 10,
): Promise<RetrievedMaterialExcerpt[]> {
  const accessible = course.resources.filter((r) => r.accessible);
  if (!accessible.length) return [];

  const resourceIds = accessible.slice(0, 30).map((r) => r.id);
  const resMap = new Map(accessible.map((r) => [r.id, r]));
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 4);
  const asksSpecificSlide = /\b(slide|page|pg|p\.?)\s*#?\s*(\d+)\b/i.exec(query);
  const targetPage = asksSpecificSlide ? Number(asksSpecificSlide[2]) : null;

  // 1. Approved Guide-first: pull centralized admin-approved document explanations first
  const results: RetrievedMaterialExcerpt[] = [];
  const approvedResourceIds = new Set<string>();
  const { data: approvedGuides } = await db
    .from('guide_document_explanations')
    .select('resource_id, overview, sections_json')
    .in('resource_id', resourceIds)
    .eq('is_shared', true)
    .eq('status', 'approved');

  for (const guide of approvedGuides ?? []) {
    const rid = String(guide.resource_id ?? '');
    const res = resMap.get(rid);
    if (!res) continue;
    approvedResourceIds.add(rid);

    const sections = (guide.sections_json as Record<string, unknown> | null) ?? {};
    const walkthrough = Array.isArray(sections.walkthrough) ? sections.walkthrough : [];
    const keyTerms = Array.isArray(sections.keyTerms) ? sections.keyTerms : [];
    const formulas = Array.isArray(sections.formulas) ? sections.formulas : [];
    const workedExamples = Array.isArray(sections.workedExamples) ? sections.workedExamples : [];
    const examFocus = Array.isArray(sections.examFocus) ? sections.examFocus : [];

    const guideChunks: Array<{ page: number; text: string }> = [];
    const ov = String(guide.overview ?? '').trim();
    if (ov) {
      guideChunks.push({ page: 1, text: `[Approved Guide Overview] ${ov}` });
    }
    for (const w of walkthrough as Array<{ pageNumber?: number; title?: string; summary?: string; keyConcept?: string }>) {
      const txt = `${w.title ?? ''}: ${w.summary ?? ''}${w.keyConcept ? ` (${w.keyConcept})` : ''}`.trim();
      if (txt) guideChunks.push({ page: Number(w.pageNumber ?? 1), text: `[Approved Guide] ${txt}` });
    }
    for (const t of keyTerms as Array<{ term?: string; definition?: string; pageNumber?: number | null }>) {
      const txt = `${t.term ?? ''}: ${t.definition ?? ''}`.trim();
      if (txt) guideChunks.push({ page: Number(t.pageNumber ?? 1), text: `[Key Term] ${txt}` });
    }
    for (const f of formulas as Array<{ name?: string; expression?: string; note?: string; pageNumber?: number | null }>) {
      const txt = `${f.name ?? ''}: ${f.expression ?? ''}${f.note ? ` — ${f.note}` : ''}`.trim();
      if (txt) guideChunks.push({ page: Number(f.pageNumber ?? 1), text: `[Formula] ${txt}` });
    }
    for (const ex of workedExamples as Array<{ title?: string; steps?: string[]; answer?: string; pageNumber?: number | null }>) {
      const txt = `${ex.title ?? ''}: ${(ex.steps ?? []).join(' -> ')}${ex.answer ? ` | Ans: ${ex.answer}` : ''}`.trim();
      if (txt) guideChunks.push({ page: Number(ex.pageNumber ?? 1), text: `[Worked Example] ${txt}` });
    }
    if (examFocus.length > 0) {
      guideChunks.push({ page: 1, text: `[Exam Focus] ${examFocus.map(String).join(' | ')}` });
    }

    const matched = guideChunks
      .map((c) => {
        const lower = c.text.toLowerCase();
        const score =
          (targetPage && c.page === targetPage ? 5 : 0) +
          words.reduce((acc, w) => acc + (lower.includes(w) ? 2 : 0), 0);
        return { ...c, score };
      })
      .sort((a, b) => b.score - a.score);

    const picks = matched.filter((m) => m.score > 0 || words.length === 0).slice(0, 3);
    const fallbackPick = picks.length > 0 ? picks : matched.slice(0, 1);
    for (const p of fallbackPick) {
      if (results.length >= limit) break;
      results.push({
        resourceId: res.id,
        title: `${res.title} (Approved Guide)`,
        pageNumber: p.page,
        excerpt: p.text.slice(0, 650),
      });
    }
  }

  // 2. Fetch raw document_chunks ONLY for resources without an approved guide,
  //    or when the student asked about a specific slide/page number.
  const rawResourceIds = targetPage
    ? resourceIds
    : resourceIds.filter((id) => !approvedResourceIds.has(id));

  if (rawResourceIds.length > 0 && results.length < limit) {
    let q = db
      .from('document_chunks')
      .select('resource_id, page_number, content')
      .in('resource_id', rawResourceIds)
      .limit(Math.max(1, limit - results.length));

    if (targetPage) {
      q = q.eq('page_number', targetPage);
    } else if (words.length > 0) {
      q = q.ilike('content', `%${words[0]}%`);
    }

    const { data: chunks } = await q;
    for (const c of chunks ?? []) {
      const res = resMap.get(String(c.resource_id));
      if (!res) continue;
      results.push({
        resourceId: res.id,
        title: res.title,
        pageNumber: Number(c.page_number ?? 1),
        excerpt: String(c.content ?? '').slice(0, 500),
      });
    }
  }

  return results.slice(0, limit);
}

export function validateAnswerCompleteness(
  question: string,
  answer: string,
  outline: CompleteChapterOutline | null,
): { complete: boolean; missingTopics: string[] } {
  const isBroadChapterRequest =
    /\b(complete|full|all|everything|entire|whole|chapter notes|unit notes|notes on)\b/i.test(question);
  if (!isBroadChapterRequest || !outline || outline.topics.length === 0) {
    return { complete: answer.trim().length >= 80, missingTopics: [] };
  }
  const lowerAns = answer.toLowerCase();
  const missingTopics = outline.topics
    .filter((t) => !t.name.toLowerCase().includes('whole chapter'))
    .filter((t) => {
      const firstWord = t.name.toLowerCase().split(/\s+/).find((w) => w.length >= 4);
      return firstWord ? !lowerAns.includes(firstWord) : false;
    })
    .map((t) => t.name);

  return {
    complete: missingTopics.length <= Math.floor(outline.topics.length / 3) && answer.length >= 450,
    missingTopics,
  };
}

export async function generateGroundedAnswer(params: {
  db?: SupabaseClient;
  studentId?: string;
  client: OpenAI;
  prompt: string;
  schema: Record<string, unknown>;
  webSearchEnabled: boolean;
  question: string;
  outline: CompleteChapterOutline | null;
  signal: AbortSignal;
  /** Gets the answer so far while it is being written. */
  onText?: (text: string) => void;
}) {
  type GroundedParsed = {
    answer?: string;
    usedBeyondNotes?: boolean;
    usedWebSearch?: boolean;
    suggestedActions?: Array<{
      type?: string;
      label?: string;
      href?: string;
      resourceId?: string;
      pageNumber?: number;
    }>;
  };
  let parsed: GroundedParsed | null = null;
  let written = '';

  if (params.db && params.studentId && !params.webSearchEnabled) {
    try {
      const hybrid = await runHybridGuideJson<GroundedParsed>({
        db: params.db,
        studentId: params.studentId,
        feature: 'guide_mode',
        task: params.outline ? 'study-pack' : 'source-guide',
        preferredTier: params.outline ? 'frontier' : 'flash',
        instructions:
          'You are Lockie, the site-wide personal tutor on LOCKD.IN. Return ONLY valid JSON with keys: answer (string), usedBeyondNotes (boolean), usedWebSearch (boolean), suggestedActions (array of {type,label,href,resourceId,pageNumber}).',
        input: params.prompt,
        maxOutputTokens: 9000,
        timeoutMs: 90000,
        onText: (text: string) => {
          written = text;
          params.onText?.(draftView(fieldSoFar(text, 'answer')));
        },
        signal: params.signal,
      });
      if (hybrid?.data?.answer) {
        parsed = hybrid.data;
      }
    } catch {
      // Fallback to OpenAI below
    }
    // Cut off near the end: the student was already reading it, so it stays.
    const kept = parsed ? '' : keepWhole(fieldSoFar(written, 'answer'));
    if (kept) parsed = { answer: kept };
  }

  if (!parsed) {
    const basePayload = openAIRequest({
      model: openAIModels[0],
      prompt: params.prompt,
      schema: params.schema,
      maxOutput: 9000,
      effort: 'medium',
    }) as Record<string, unknown>;

    if (params.webSearchEnabled) {
      basePayload.tools = [{ type: 'web_search' }];
    }

    const res = await params.client.responses.create(
      basePayload as unknown as Parameters<typeof params.client.responses.create>[0],
      { signal: AbortSignal.any([params.signal, AbortSignal.timeout(90000)]) },
    );

    const rawText = String((res as { output_text?: string }).output_text ?? '').trim();
    if (!rawText) throw new Error('Lockie returned an empty response. Please try again.');
    parsed = JSON.parse(rawText) as GroundedParsed;
  }

  let answer = String(parsed.answer ?? '').trim();
  const check = validateAnswerCompleteness(params.question, answer, params.outline);

  if (!check.complete && check.missingTopics.length > 0 && !params.signal.aborted) {
    const continuationPrompt = [
      `Continue and expand the previous explanation to ensure complete coverage.`,
      `Missing chapter topics to cover clearly with formulas/examples: ${check.missingTopics.join(', ')}.`,
      `Previous output end: ${answer.slice(-400)}`,
    ].join('\n');

    const contSchema = {
      type: 'object',
      properties: { continuation: { type: 'string' } },
    };
    const contRes = await params.client.responses.create(
      openAIRequest({
        model: openAIModels[0],
        prompt: continuationPrompt,
        schema: contSchema,
        maxOutput: 6000,
        effort: 'low',
      }) as Parameters<typeof params.client.responses.create>[0],
      { signal: AbortSignal.any([params.signal, AbortSignal.timeout(60000)]) },
    );
    const extraRaw = String((contRes as { output_text?: string }).output_text ?? '').trim();
    if (extraRaw) {
      try {
        const contParsed = JSON.parse(extraRaw) as { continuation?: string };
        if (contParsed.continuation?.trim()) {
          answer = `${answer}\n\n${contParsed.continuation.trim()}`;
        }
      } catch {
        answer = `${answer}\n\n${extraRaw}`;
      }
    }
  }

  return {
    answer,
    usedBeyondNotes: Boolean(parsed.usedBeyondNotes),
    usedWebSearch: Boolean(params.webSearchEnabled && parsed.usedWebSearch),
    suggestedActions: parsed.suggestedActions ?? [],
  };
}

export async function buildContextualSuggestionChips(
  db: SupabaseClient,
  currentPath: string,
  subjectName?: string | null,
): Promise<Array<{ label: string; prompt: string }>> {
  const { data } = await db
    .from('lockie_contextual_chips')
    .select('route_prefix, label, prompt_template, sort_order')
    .eq('enabled', true)
    .order('sort_order', { ascending: true });

  const normalized = currentPath || '/';
  const rows = (data ?? []) as Array<{
    route_prefix: string;
    label: string;
    prompt_template: string;
  }>;

  const matched = rows.filter(
    (r) => r.route_prefix !== '/' && normalized.startsWith(r.route_prefix),
  );
  const fallback = rows.filter((r) => r.route_prefix === '/');
  const combined = [...matched, ...fallback].slice(0, 4);

  return combined.map((c) => ({
    label: subjectName ? c.label.replace(/this subject|current chapter/gi, subjectName) : c.label,
    prompt: subjectName ? c.prompt_template.replace(/this subject|current chapter/gi, subjectName) : c.prompt_template,
  }));
}

export function createInternalNavigationAction(
  label: string,
  href: string,
  sanitize: (route: string) => string | null,
) {
  const cleanHref = sanitize(href);
  if (!cleanHref) return null;
  return {
    type: cleanHref.startsWith('/guide')
      ? ('start_guide_session' as const)
      : cleanHref.startsWith('/quiz')
        ? ('start_quiz' as const)
        : ('navigate' as const),
    label: label.slice(0, 60),
    href: cleanHref,
  };
}

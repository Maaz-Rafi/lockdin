import 'server-only';
import { FULL_ANSWER } from '@/lib/ai/full-answer.mjs';
import { SHORT_VOICE } from './lockie-voice.mjs';
import OpenAI from 'openai';
import { sha256 } from '@/lib/hub/server';
import { aiOperation, getStudentAIAvailability } from '@/lib/ai/gateway';
import { adminOpenAI } from '@/lib/ai/admin-charge';
import { budgetedOpenAI } from '@/lib/ai/budgeted-openai';
import { openAIModels, openAIRequest, openAITaskLimits } from '@/lib/ai/openai-responses.mjs';
import { logActivity } from '@/lib/learning/activity-log';
import { canPreview } from '@/lib/learning/policy.mjs';
import { catalog, LearningError, rateLimit, type StudentContext } from '@/lib/learning/server';
import { checkEntitlement, consumeEntitlement, refundEntitlement } from './entitlements-server';
import { runHybridGuideJson, runHybridGuideText } from './hybrid-ai';
import {
  buildExplainInsufficientMessage,
  EXPLAIN_MODE_META,
  formatSourceCitation,
  isSlideTextSufficient,
  normalizeExplainMode,
} from './explain.mjs';

async function upsertPrivateDocumentExplanation(
  db: StudentContext['db'],
  row: {
    resource_id: string;
    resource_version_id: string | null;
    source_checksum: string;
    format_version: number;
    overview: string;
    sections_json: FullDocSections;
    citations_json: SourceRef[];
    status: string;
    total_pages: number;
    processed_pages: number;
    error_message: string | null;
    is_shared: boolean;
    requested_by: string;
  },
): Promise<{ data: { id: string } | null; error: { message?: string; code?: string } | null }> {
  const { data: existing } = await db
    .from('guide_document_explanations')
    .select('id')
    .eq('requested_by', row.requested_by)
    .eq('resource_id', row.resource_id)
    .eq('source_checksum', row.source_checksum)
    .eq('format_version', row.format_version)
    .eq('is_shared', false)
    .maybeSingle();

  if (existing?.id) {
    const { data, error } = await db
      .from('guide_document_explanations')
      .update({
        ...row,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select('id')
      .maybeSingle();
    return { data: data ? { id: String(data.id) } : null, error };
  }

  const { data, error } = await db
    .from('guide_document_explanations')
    .insert(row)
    .select('id')
    .maybeSingle();
  return { data: data ? { id: String(data.id) } : null, error };
}

export async function upsertSharedDocumentExplanation(
  db: StudentContext['db'],
  row: {
    resource_id: string;
    resource_version_id: string;
    source_checksum: string;
    format_version: number;
    overview: string;
    sections_json: FullDocSections;
    citations_json: SourceRef[];
    status: 'draft' | 'approved' | 'rejected';
    total_pages: number;
    processed_pages: number;
    error_message: string | null;
    is_shared: boolean;
    requested_by: string | null;
    edited_by?: string | null;
    approved_by?: string | null;
    approved_at?: string | null;
  },
): Promise<{ data: { id: string } | null; error: { message?: string; code?: string } | null }> {
  const { data: existing } = await db
    .from('guide_document_explanations')
    .select('id')
    .eq('resource_id', row.resource_id)
    .eq('source_checksum', row.source_checksum)
    .eq('format_version', row.format_version)
    .eq('is_shared', true)
    .maybeSingle();

  if (existing?.id) {
    const { data, error } = await db
      .from('guide_document_explanations')
      .update({
        ...row,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select('id')
      .maybeSingle();
    return { data: data ? { id: String(data.id) } : null, error };
  }

  const { data, error } = await db
    .from('guide_document_explanations')
    .insert(row)
    .select('id')
    .maybeSingle();
  return { data: data ? { id: String(data.id) } : null, error };
}

export function formatGuideSectionsAsKnowledge(
  overview: string,
  rawSections: Partial<FullDocSections> | null | undefined,
): string {
  const sections: FullDocSections = {
    walkthrough: Array.isArray(rawSections?.walkthrough) ? rawSections.walkthrough : [],
    keyTerms: Array.isArray(rawSections?.keyTerms) ? rawSections.keyTerms : [],
    formulas: Array.isArray(rawSections?.formulas) ? rawSections.formulas : [],
    workedExamples: Array.isArray(rawSections?.workedExamples) ? rawSections.workedExamples : [],
    examFocus: Array.isArray(rawSections?.examFocus) ? rawSections.examFocus : [],
    practiceQuestions: Array.isArray(rawSections?.practiceQuestions) ? rawSections.practiceQuestions : [],
    beyondNotes: Array.isArray(rawSections?.beyondNotes) ? rawSections.beyondNotes : [],
  };
  const parts: string[] = [];
  if (overview.trim()) {
    parts.push(`OVERVIEW:\n${overview.trim()}`);
  }
  if (sections.walkthrough.length > 0) {
    parts.push(
      `WALKTHROUGH:\n${sections.walkthrough
        .map((w) => `- Slide ${w.pageNumber || 1} — ${w.title}: ${w.summary}${w.keyConcept ? ` [Key: ${w.keyConcept}]` : ''}`)
        .join('\n')}`,
    );
  }
  if (sections.keyTerms.length > 0) {
    parts.push(
      `KEY TERMS:\n${sections.keyTerms
        .map((t) => `- ${t.term}: ${t.definition}${t.pageNumber ? ` (Slide ${t.pageNumber})` : ''}`)
        .join('\n')}`,
    );
  }
  if (sections.formulas.length > 0) {
    parts.push(
      `FORMULAS:\n${sections.formulas
        .map((f) => `- ${f.name}: ${f.expression}${f.note ? ` — ${f.note}` : ''}${f.pageNumber ? ` (Slide ${f.pageNumber})` : ''}`)
        .join('\n')}`,
    );
  }
  if (sections.workedExamples.length > 0) {
    parts.push(
      `WORKED EXAMPLES:\n${sections.workedExamples
        .map((ex) => `- ${ex.title}${ex.pageNumber ? ` (Slide ${ex.pageNumber})` : ''}: ${(ex.steps || []).join(' -> ')}${ex.answer ? ` | Ans: ${ex.answer}` : ''}`)
        .join('\n')}`,
    );
  }
  if (sections.examFocus.length > 0) {
    parts.push(`EXAM FOCUS:\n${sections.examFocus.map((e) => `- ${e}`).join('\n')}`);
  }
  if (sections.practiceQuestions.length > 0) {
    parts.push(
      `PRACTICE QUESTIONS:\n${sections.practiceQuestions
        .map((q) => `- Q: ${q.question} | A: ${q.answer}${q.pageNumber ? ` (Slide ${q.pageNumber})` : ''}`)
        .join('\n')}`,
    );
  }
  return parts.join('\n\n');
}

export type ExplainMode = 'eli5' | 'exam_answer' | 'tapmi_case';

export type SourceRef = {
  resource_id: string;
  title: string;
  page: number | null;
  version_id: string | null;
  citation: string;
};

export type ExplainPayload = {
  id: string | null;
  resourceId: string;
  resourceTitle: string;
  pageNumber: number;
  mode: ExplainMode;
  status: 'approved' | 'draft' | 'rejected' | 'insufficient_text';
  isShared: boolean;
  adminPinned: boolean;
  cached: boolean;
  readable: boolean;
  content: string;
  citations: SourceRef[];
  entitlement: Awaited<ReturnType<typeof checkEntitlement>> | Awaited<ReturnType<typeof consumeEntitlement>>;
};

async function resolveAccessibleResource(context: StudentContext, resourceId: string) {
  const course = await catalog(context);
  const resource = course.resources.find((item) => item.id === resourceId);
  if (!resource || !canPreview(resource, context.paid) || !resource.active_version_id) {
    throw new LearningError(404, 'Resource preview is unavailable for your account.');
  }
  return { course, resource };
}

async function readSlideEvidence(
  context: StudentContext,
  resourceId: string,
  versionId: string,
  pageNumber: number,
  subjectId: string,
) {
  const [{ data: pageChunks, error: pageErr }, { data: versionRow }, { data: subjectChunks }] =
    await Promise.all([
      context.db
        .from('document_chunks')
        .select('chunk_index, content, page_number')
        .eq('resource_id', resourceId)
        .eq('version_id', versionId)
        .eq('page_number', pageNumber)
        .order('chunk_index', { ascending: true })
        .limit(12),
      context.db
        .from('resource_versions')
        .select('id, checksum, page_count')
        .eq('id', versionId)
        .maybeSingle(),
      context.db
        .from('document_chunks')
        .select('resource_id, page_number, content')
        .eq('resource_id', resourceId)
        .eq('version_id', versionId)
        .neq('page_number', pageNumber)
        .limit(4),
    ]);
  if (pageErr) throw pageErr;

  const pageText = (pageChunks ?? [])
    .map((chunk) => String(chunk.content || '').trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 6000);

  const nearbyContext = (subjectChunks ?? [])
    .map((chunk) => `[Page ${chunk.page_number}] ${String(chunk.content || '').trim().slice(0, 500)}`)
    .filter(Boolean)
    .join('\n');

  const versionToken = versionRow?.checksum || versionId;
  const sourceHash = sha256(`${versionToken}:${pageNumber}:${pageText.slice(0, 2000)}`);

  return {
    pageText,
    nearbyContext,
    sourceHash,
    pageCount: Number(versionRow?.page_count ?? 0),
    subjectId,
  };
}

async function findCachedExplanation(
  db: StudentContext['db'],
  userId: string,
  resourceId: string,
  versionId: string,
  pageNumber: number,
  mode: ExplainMode,
  sourceHash: string,
) {
  const [sharedRes, ownRes] = await Promise.all([
    db
      .from('guide_explanations')
      .select('*')
      .eq('resource_id', resourceId)
      .eq('resource_version_id', versionId)
      .eq('page_number', pageNumber)
      .eq('mode', mode)
      .eq('source_hash', sourceHash)
      .eq('is_shared', true)
      .eq('status', 'approved')
      .maybeSingle(),
    db
      .from('guide_explanations')
      .select('*')
      .eq('requested_by', userId)
      .eq('resource_id', resourceId)
      .eq('resource_version_id', versionId)
      .eq('page_number', pageNumber)
      .eq('mode', mode)
      .eq('source_hash', sourceHash)
      .eq('is_shared', false)
      .maybeSingle(),
  ]);
  if (sharedRes.error) throw sharedRes.error;
  if (ownRes.error) throw ownRes.error;
  return sharedRes.data ?? ownRes.data ?? null;
}

export async function getSlideExplanation(
  context: StudentContext,
  resourceId: string,
  pageNumber: number,
  rawMode: string,
): Promise<ExplainPayload> {
  const mode = normalizeExplainMode(rawMode) as ExplainMode | null;
  if (!mode) throw new LearningError(400, 'Choose eli5, exam_answer, or tapmi_case.');
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    throw new LearningError(400, 'Choose a valid page number.');
  }

  const { resource } = await resolveAccessibleResource(context, resourceId);
  const versionId = resource.active_version_id!;
  const evidence = await readSlideEvidence(context, resourceId, versionId, pageNumber, resource.subject_id);
  const entitlement = await checkEntitlement(context.db, context.profile.id, 'explain_this');

  if (!isSlideTextSufficient(evidence.pageText)) {
    return {
      id: null,
      resourceId,
      resourceTitle: resource.title,
      pageNumber,
      mode,
      status: 'insufficient_text',
      isShared: false,
      adminPinned: false,
      cached: false,
      readable: false,
      content: buildExplainInsufficientMessage(resource.title, pageNumber),
      citations: [],
      entitlement,
    };
  }

  const cached = await findCachedExplanation(
    context.db,
    context.profile.id,
    resourceId,
    versionId,
    pageNumber,
    mode,
    evidence.sourceHash,
  );

  if (cached) {
    return {
      id: cached.id,
      resourceId,
      resourceTitle: resource.title,
      pageNumber,
      mode,
      status: cached.status,
      isShared: Boolean(cached.is_shared),
      adminPinned: Boolean(cached.admin_pinned),
      cached: true,
      readable: true,
      content: cached.explanation_content,
      citations: Array.isArray(cached.source_references) ? cached.source_references : [],
      entitlement,
    };
  }

  return {
    id: null,
    resourceId,
    resourceTitle: resource.title,
    pageNumber,
    mode,
    status: 'draft',
    isShared: false,
    adminPinned: false,
    cached: false,
    readable: true,
    content: '',
    citations: [],
    entitlement,
  };
}

export async function generateSlideExplanation(
  context: StudentContext,
  resourceId: string,
  pageNumber: number,
  rawMode: string,
  requestId: string,
  signal: AbortSignal,
): Promise<ExplainPayload> {
  const mode = normalizeExplainMode(rawMode) as ExplainMode | null;
  if (!mode) throw new LearningError(400, 'Choose eli5, exam_answer, or tapmi_case.');
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    throw new LearningError(400, 'Choose a valid page number.');
  }

  const { resource } = await resolveAccessibleResource(context, resourceId);
  const versionId = resource.active_version_id!;
  const evidence = await readSlideEvidence(context, resourceId, versionId, pageNumber, resource.subject_id);
  const entitlement = await checkEntitlement(context.db, context.profile.id, 'explain_this');

  if (!isSlideTextSufficient(evidence.pageText)) {
    return {
      id: null,
      resourceId,
      resourceTitle: resource.title,
      pageNumber,
      mode,
      status: 'insufficient_text',
      isShared: false,
      adminPinned: false,
      cached: false,
      readable: false,
      content: buildExplainInsufficientMessage(resource.title, pageNumber),
      citations: [],
      entitlement,
    };
  }

  const existing = await findCachedExplanation(
    context.db,
    context.profile.id,
    resourceId,
    versionId,
    pageNumber,
    mode,
    evidence.sourceHash,
  );
  if (existing) {
    return {
      id: existing.id,
      resourceId,
      resourceTitle: resource.title,
      pageNumber,
      mode,
      status: existing.status,
      isShared: Boolean(existing.is_shared),
      adminPinned: Boolean(existing.admin_pinned),
      cached: true,
      readable: true,
      content: existing.explanation_content,
      citations: Array.isArray(existing.source_references) ? existing.source_references : [],
      entitlement,
    };
  }

  if (!entitlement.allowed) {
    throw new LearningError(
      403,
      entitlement.reason || 'Upgrade to LOCKD+ or use a free trial credit for Explain This.',
      'SUBSCRIPTION_REQUIRED',
    );
  }

  const aiState = await getStudentAIAvailability(context.db, context.profile.id);
  if (!aiState.enabled) {
    throw new LearningError(503, aiState.message || 'AI explanations are currently paused.', 'AI_DISABLED');
  }

  await rateLimit(context.db, `guide-explain:${context.profile.id}`, 24, 3600);

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new LearningError(503, 'AI provider is not configured.', 'AI_NOT_CONFIGURED');
  }

  const citationRef: SourceRef = {
    resource_id: resourceId,
    title: resource.title,
    page: pageNumber,
    version_id: versionId,
    citation: formatSourceCitation({ title: resource.title, page: pageNumber }),
  };

  const operation = aiOperation(context.db, context.profile.id, 'study', requestId);
  const modeMeta = EXPLAIN_MODE_META[mode];

  try {
    const prompt = [
      `You are Lockie, a grounded academic tutor for TAPMI BBA students.`,
      SHORT_VOICE,
      `Task: Explain ONLY the visible slide/page below in "${modeMeta.label}" mode (${modeMeta.description}).`,
      `Rules:`,
      `- Ground every claim strictly in the provided slide text and nearby course context.`,
      `- Never invent facts, formulas, or professor commentary not present in the slide.`,
      `- For TAPMI case style, only connect to a business/management case if the provided text supports it; otherwise state that no specific case is in this slide and give a brief grounded business application.`,
      `- End with "${citationRef.citation}".`,
      FULL_ANSWER,
      ``,
      `Resource: ${resource.title} (Page/Slide ${pageNumber})`,
      `Slide Text:\n${evidence.pageText}`,
      evidence.nearbyContext ? `\nAdjacent Context:\n${evidence.nearbyContext}` : '',
    ].join('\n');

    const hybridResult = await runHybridGuideText({
      db: context.db,
      studentId: context.profile.id,
      feature: 'guide_mode',
      task: 'source-guide',
      preferredTier: 'flash',
      instructions: `You are Lockie, a top-tier TAPMI BBA personal tutor. Explain ONLY the visible slide/page thoroughly in "${modeMeta.label}" mode (${modeMeta.description}). Use clean Markdown headings (Core Intuition, Key Definitions & Formulas using KaTeX $...$/$$...$$, Step-by-Step Walkthrough / Example, Common Exam Traps), aim for deep clarity and completeness with no artificial brevity cap, and end with "${citationRef.citation}".`,
      input: prompt,
      maxOutputTokens: 9000,
      timeoutMs: 90000,
      signal,
    });

    const outputText = String(hybridResult?.text ?? '').trim();
    if (!outputText) {
      throw new LearningError(502, 'Empty explanation returned. Please try again.', 'AI_EMPTY_RESPONSE');
    }

    await operation.complete();

    // Consume entitlement atomically ONLY after verified non-empty output
    const consumed = await consumeEntitlement(context.db, context.profile.id, 'explain_this', requestId);

    const { data: existingExpRow } = await context.db
      .from('guide_explanations')
      .select('id')
      .eq('requested_by', context.profile.id)
      .eq('resource_id', resourceId)
      .eq('page_number', pageNumber)
      .eq('mode', mode)
      .eq('source_hash', evidence.sourceHash)
      .eq('is_shared', false)
      .maybeSingle();

    const slideRowPayload = {
      resource_id: resourceId,
      resource_version_id: versionId,
      page_number: pageNumber,
      mode,
      source_hash: evidence.sourceHash,
      explanation_content: outputText,
      source_references: [citationRef],
      status: 'draft',
      is_shared: false,
      requested_by: context.profile.id,
      readable_status: 'readable',
      version: 1,
    };

    const { data: saved, error: saveErr } = existingExpRow?.id
      ? await context.db
          .from('guide_explanations')
          .update(slideRowPayload)
          .eq('id', existingExpRow.id)
          .select('*')
          .maybeSingle()
      : await context.db
          .from('guide_explanations')
          .insert(slideRowPayload)
          .select('*')
          .maybeSingle();

    if (saveErr) {
      // Fallback insert if functional unique index isn't matched by PostgREST upsert syntax
      const { data: inserted } = await context.db
        .from('guide_explanations')
        .insert({
          resource_id: resourceId,
          resource_version_id: versionId,
          page_number: pageNumber,
          mode,
          source_hash: evidence.sourceHash,
          explanation_content: outputText,
          source_references: [citationRef],
          status: 'draft',
          is_shared: false,
          requested_by: context.profile.id,
          readable_status: 'readable',
          version: 1,
        })
        .select('*')
        .maybeSingle();

      await logActivity(context.db, {
        userId: context.profile.id,
        feature: 'guide_mode',
        action: 'guide:explain_slide',
        status: 'completed',
        summary: `Explained ${resource.title} p.${pageNumber} (${mode})`.slice(0, 120),
        correlationId: `guide:explain:${requestId}`,
        metadata: { resourceId, pageNumber, mode },
      });

      return {
        id: inserted?.id ?? null,
        resourceId,
        resourceTitle: resource.title,
        pageNumber,
        mode,
        status: 'draft',
        isShared: false,
        adminPinned: false,
        cached: false,
        readable: true,
        content: outputText,
        citations: [citationRef],
        entitlement: consumed,
      };
    }

    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'guide:explain_slide',
      status: 'completed',
      summary: `Explained ${resource.title} p.${pageNumber} (${mode})`.slice(0, 120),
      correlationId: `guide:explain:${requestId}`,
      metadata: { resourceId, pageNumber, mode },
    });

    return {
      id: saved?.id ?? null,
      resourceId,
      resourceTitle: resource.title,
      pageNumber,
      mode,
      status: 'draft',
      isShared: false,
      adminPinned: false,
      cached: false,
      readable: true,
      content: outputText,
      citations: [citationRef],
      entitlement: consumed,
    };
  } catch (err) {
    await context.db.from('guide_generation_jobs').insert({
      job_type: 'explanation',
      target_key: `${resourceId}:${versionId}:${pageNumber}:${mode}`,
      user_id: context.profile.id,
      status: 'failed',
      attempts: 1,
      error_message: err instanceof Error ? err.message.slice(0, 300) : 'Explanation failed',
      payload: { resourceId, pageNumber, mode },
    });
    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'guide:explain_slide',
      status: 'failed',
      summary: `Explain failed: ${resource.title} p.${pageNumber}`.slice(0, 120),
      correlationId: `guide:explain:${requestId}`,
      metadata: { resourceId, pageNumber, mode },
    });
    throw err;
  }
}

export interface FullDocSections {
  walkthrough: Array<{ pageNumber: number; title: string; summary: string; keyConcept?: string }>;
  keyTerms: Array<{ term: string; definition: string; pageNumber?: number | null }>;
  formulas: Array<{ name: string; expression: string; note?: string; pageNumber?: number | null }>;
  workedExamples: Array<{ title: string; steps: string[]; answer?: string; pageNumber?: number | null }>;
  examFocus: string[];
  practiceQuestions: Array<{ question: string; answer: string; pageNumber?: number | null }>;
  beyondNotes: string[];
}

export interface FullDocumentExplainPayload {
  id: string | null;
  jobId?: string | null;
  resourceId: string;
  resourceTitle: string;
  fileKind: string;
  pageCount: number;
  processedPages?: number;
  totalPages?: number;
  status: 'queued' | 'processing' | 'approved' | 'draft' | 'rejected' | 'failed' | 'insufficient_text';
  errorMessage?: string | null;
  isShared: boolean;
  adminPinned: boolean;
  cached: boolean;
  readable: boolean;
  overview: string;
  sections: FullDocSections;
  citations: SourceRef[];
  entitlement: Awaited<ReturnType<typeof checkEntitlement>> | Awaited<ReturnType<typeof consumeEntitlement>>;
  followUpAnswer?: string;
}

const EXPLAIN_BATCH_SIZE = 6;

const EMPTY_DOC_SECTIONS: FullDocSections = {
  walkthrough: [],
  keyTerms: [],
  formulas: [],
  workedExamples: [],
  examFocus: [],
  practiceQuestions: [],
  beyondNotes: [],
};

async function readFullDocumentEvidence(
  context: StudentContext,
  resourceId: string,
  versionId: string,
) {
  const [{ data: chunks, error: chunksErr }, { data: versionRow }] = await Promise.all([
    context.db
      .from('document_chunks')
      .select('page_number, chunk_index, content')
      .eq('resource_id', resourceId)
      .eq('version_id', versionId)
      .order('page_number', { ascending: true })
      .order('chunk_index', { ascending: true })
      .limit(1000),
    context.db
      .from('resource_versions')
      .select('id, checksum, page_count')
      .eq('id', versionId)
      .maybeSingle(),
  ]);
  if (chunksErr) throw chunksErr;

  const byPage = new Map<number, string[]>();
  for (const row of chunks ?? []) {
    const page = Number(row.page_number ?? 1);
    const list = byPage.get(page) ?? [];
    const txt = String(row.content ?? '').trim();
    if (txt) list.push(txt);
    byPage.set(page, list);
  }

  const orderedPages = [...byPage.entries()].sort((a, b) => a[0] - b[0]);
  const fullJoined = orderedPages.map(([page, texts]) => `[Page/Slide ${page}]\n${texts.join(' ').slice(0, 2400)}`).join('\n\n');
  const perPageBudget = Math.max(400, Math.min(2000, Math.floor(32000 / Math.max(orderedPages.length, 1))));
  const pageBlocks = orderedPages.map(([page, texts]) => ({
    page,
    text: texts.join(' ').slice(0, 2200),
    compactText: texts.join(' ').slice(0, perPageBudget),
  }));

  const combinedText = pageBlocks.map((b) => `[Page/Slide ${b.page}]\n${b.compactText}`).join('\n\n').slice(0, 34000);
  const versionChecksum = String(versionRow?.checksum || versionId);

  return {
    pageCount: Math.max(Number(versionRow?.page_count ?? 0), orderedPages.length),
    pageBlocks,
    combinedText,
    sourceChecksum: sha256(`${versionChecksum}:full_doc_v2:${sha256(fullJoined)}`),
  };
}

async function findCachedDocumentExplanation(
  db: StudentContext['db'],
  userId: string,
  resourceId: string,
  sourceChecksum: string,
) {
  const [sharedRes, ownRes] = await Promise.all([
    db
      .from('guide_document_explanations')
      .select('*')
      .eq('resource_id', resourceId)
      .eq('source_checksum', sourceChecksum)
      .eq('format_version', 1)
      .eq('is_shared', true)
      .eq('status', 'approved')
      .maybeSingle(),
    db
      .from('guide_document_explanations')
      .select('*')
      .eq('requested_by', userId)
      .eq('resource_id', resourceId)
      .eq('source_checksum', sourceChecksum)
      .eq('format_version', 1)
      .eq('is_shared', false)
      .neq('status', 'failed')
      .maybeSingle(),
  ]);
  if (sharedRes.error && !String(sharedRes.error.message || '').includes('guide_document_explanations')) {
    throw sharedRes.error;
  }
  if (ownRes.error && !String(ownRes.error.message || '').includes('guide_document_explanations')) {
    throw ownRes.error;
  }
  return sharedRes.data ?? ownRes.data ?? null;
}

export async function getFullDocumentExplanation(
  context: StudentContext,
  resourceId: string,
): Promise<FullDocumentExplainPayload> {
  const { resource } = await resolveAccessibleResource(context, resourceId);
  const versionId = resource.active_version_id!;
  const [evidence, entitlement] = await Promise.all([
    readFullDocumentEvidence(context, resourceId, versionId),
    checkEntitlement(context.db, context.profile.id, 'explain_this'),
  ]);

  if (!isSlideTextSufficient(evidence.combinedText, 60)) {
    return {
      id: null,
      resourceId,
      resourceTitle: resource.title,
      fileKind: resource.file_kind,
      pageCount: evidence.pageCount,
      status: 'insufficient_text',
      isShared: false,
      adminPinned: false,
      cached: false,
      readable: false,
      overview:
        'This file currently contains scanned images or minimal extractable text. Browse pages directly or ask Lockie a specific question.',
      sections: EMPTY_DOC_SECTIONS,
      citations: [],
      entitlement,
    };
  }

  const cached = await findCachedDocumentExplanation(
    context.db,
    context.profile.id,
    resourceId,
    evidence.sourceChecksum,
  );

  if (cached) {
    return {
      id: cached.id,
      resourceId,
      resourceTitle: resource.title,
      fileKind: resource.file_kind,
      pageCount: evidence.pageCount,
      processedPages: Number(cached.processed_pages ?? (cached.status === 'processing' ? 0 : evidence.pageCount)),
      totalPages: Number(cached.total_pages ?? evidence.pageCount),
      status: cached.status,
      errorMessage: cached.error_message ?? null,
      isShared: Boolean(cached.is_shared),
      adminPinned: Boolean(cached.admin_pinned),
      cached: true,
      readable: true,
      overview: String(cached.overview ?? ''),
      sections: { ...EMPTY_DOC_SECTIONS, ...(cached.sections_json as Partial<FullDocSections> | null) },
      citations: Array.isArray(cached.citations_json) ? (cached.citations_json as SourceRef[]) : [],
      entitlement,
    };
  }

  return {
    id: null,
    resourceId,
    resourceTitle: resource.title,
    fileKind: resource.file_kind,
    pageCount: evidence.pageCount,
    processedPages: 0,
    totalPages: evidence.pageCount,
    status: 'draft',
    isShared: false,
    adminPinned: false,
    cached: false,
    readable: true,
    overview: '',
    sections: EMPTY_DOC_SECTIONS,
    citations: [],
    entitlement,
  };
}

function dedupeBy<T>(items: T[], keyFn: (item: T) => string, max = 60): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const k = keyFn(item).toLowerCase().trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

const batchExplainSchema = {
  type: 'object',
  properties: {
    batchSummary: { type: 'string' },
    walkthrough: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          pageNumber: { type: 'number' },
          title: { type: 'string' },
          summary: { type: 'string' },
          keyConcept: { type: 'string' },
        },
      },
    },
    keyTerms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          term: { type: 'string' },
          definition: { type: 'string' },
          pageNumber: { type: 'number' },
        },
      },
    },
    formulas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          expression: { type: 'string' },
          note: { type: 'string' },
          pageNumber: { type: 'number' },
        },
      },
    },
    workedExamples: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          steps: { type: 'array', items: { type: 'string' } },
          answer: { type: 'string' },
          pageNumber: { type: 'number' },
        },
      },
    },
    practiceQuestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          answer: { type: 'string' },
          pageNumber: { type: 'number' },
        },
      },
    },
    beyondNotes: { type: 'array', items: { type: 'string' } },
  },
};

const reduceOverviewSchema = {
  type: 'object',
  properties: {
    overview: { type: 'string' },
    examFocus: { type: 'array', items: { type: 'string' } },
  },
};

type ExplainJobPayload = {
  explanationId: string;
  resourceId: string;
  versionId: string;
  sourceChecksum: string;
  resourceTitle: string;
  requestId: string;
  totalPages: number;
  batches: Array<Array<{ page: number; text: string }>>;
  nextBatchIndex: number;
  batchSummaries: string[];
};

export async function advanceDocumentExplainJob(
  db: StudentContext['db'],
  job: { id: string; user_id: string | null; target_key: string; attempts: number; payload: ExplainJobPayload },
  signal?: AbortSignal,
): Promise<{ done: boolean; processedPages: number; totalPages: number; failed?: boolean; errorMessage?: string }> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new LearningError(503, 'AI provider is not configured.', 'AI_NOT_CONFIGURED');

  const payload = job.payload;
  const { explanationId, resourceId, versionId, resourceTitle, requestId, totalPages, batches } = payload;
  const nextIdx = Number(payload.nextBatchIndex ?? 0);

  const { data: expRow } = await db
    .from('guide_document_explanations')
    .select('*')
    .eq('id', explanationId)
    .maybeSingle();

  if (!expRow) {
    await db
      .from('guide_generation_jobs')
      .update({ status: 'failed', error_message: 'Missing document explanation target.' })
      .eq('id', job.id);
    return { done: true, processedPages: 0, totalPages, failed: true, errorMessage: 'Missing explanation target.' };
  }

  const prevSections: FullDocSections = {
    ...EMPTY_DOC_SECTIONS,
    ...((expRow.sections_json as Partial<FullDocSections> | null) ?? {}),
  };

  try {
    const client = job.user_id
      ? budgetedOpenAI({ db, studentId: job.user_id, task: 'source-guide' })
      : new OpenAI({ apiKey, maxRetries: 0 });
    // A student's calls are booked by their own client. Shared ones are booked for LOCKD.IN.
    const booked = <T,>(prompt: string, output: number, run: () => Promise<T>) => (job.user_id
      ? run()
      : adminOpenAI(db, { owner: 'explain', task: 'explain-document', model: openAIModels[0], prompt, output }, run));
    if (nextIdx < batches.length) {
      const batch = batches[nextIdx];
      const batchText = batch.map((b) => `[Page/Slide ${b.page}]\n${b.text}`).join('\n\n');
      const startPage = batch[0]?.page ?? 1;
      const endPage = batch[batch.length - 1]?.page ?? startPage;

      const batchPrompt = [
        `You are Lockie, a senior BBA tutor explaining pages ${startPage}–${endPage} of "${resourceTitle}" (${totalPages} total pages).`,
        `Create full, detailed teaching entries strictly for these pages:`,
        `- batchSummary: a clear summary, 5 to 8 full sentences, of pages ${startPage}–${endPage}.`,
        `- walkthrough: entry per slide/page with pageNumber, title, summary and keyConcept. Each summary teaches that page fully in 120 to 250 words: what it says, every term explained, why it is so, and a small everyday example. Never one-line bullets.`,
        `- keyTerms, formulas (KaTeX $...$/$$...$$), workedExamples, practiceQuestions grounded ONLY in pages ${startPage}–${endPage}.`,
        `- beyondNotes: leave empty unless external clarification is genuinely needed.`,
        `Return ONLY valid JSON matching keys: batchSummary, walkthrough, keyTerms, formulas, workedExamples, examFocus, practiceQuestions, beyondNotes.`,
        `\nPages ${startPage}–${endPage}:\n${batchText}`,
      ].join('\n');

      let parsed: ({ batchSummary?: string } & Partial<FullDocSections>) | null = null;
      if (job.user_id) {
        const hybridBatch = await runHybridGuideJson<{ batchSummary?: string } & Partial<FullDocSections>>({
          db,
          studentId: job.user_id,
          feature: 'guide_mode',
          task: 'source-guide',
          preferredTier: 'lite',
          instructions: 'Return thorough, deeply clear batch explanation JSON grounded strictly in the provided pages, with clean Markdown formatting, KaTeX math, worked examples, and zero artificial truncation.',
          input: batchPrompt,
          maxOutputTokens: 9000,
          timeoutMs: 100000,
          signal,
        });
        if (hybridBatch?.data) parsed = hybridBatch.data;
      }
      if (!parsed) {
        const resp = await booked(batchPrompt, 9000, () => client.responses.create(
          {
            ...openAIRequest({
              model: openAIModels[0],
              prompt: batchPrompt,
              schema: batchExplainSchema,
              maxOutput: 9000,
              effort: 'low',
            }),
          } as Parameters<typeof client.responses.create>[0],
          {
            signal: signal
              ? AbortSignal.any([signal, AbortSignal.timeout(90000)])
              : AbortSignal.timeout(90000),
          },
        ));
        const raw = String((resp as { output_text?: string }).output_text ?? '').trim();
        if (!raw) throw new LearningError(502, 'Empty batch response.', 'AI_EMPTY_RESPONSE');
        parsed = JSON.parse(raw) as { batchSummary?: string } & Partial<FullDocSections>;
      }

      const merged: FullDocSections = {
        walkthrough: dedupeBy(
          [...prevSections.walkthrough, ...(Array.isArray(parsed.walkthrough) ? parsed.walkthrough : [])],
          (w) => `${w.pageNumber}:${w.title}`,
          120,
        ).sort((a, b) => Number(a.pageNumber) - Number(b.pageNumber)),
        keyTerms: dedupeBy(
          [...prevSections.keyTerms, ...(Array.isArray(parsed.keyTerms) ? parsed.keyTerms : [])],
          (t) => t.term,
          80,
        ),
        formulas: dedupeBy(
          [...prevSections.formulas, ...(Array.isArray(parsed.formulas) ? parsed.formulas : [])],
          (f) => `${f.name}:${f.expression}`,
          50,
        ),
        workedExamples: dedupeBy(
          [...prevSections.workedExamples, ...(Array.isArray(parsed.workedExamples) ? parsed.workedExamples : [])],
          (e) => e.title,
          30,
        ),
        examFocus: prevSections.examFocus,
        practiceQuestions: dedupeBy(
          [...prevSections.practiceQuestions, ...(Array.isArray(parsed.practiceQuestions) ? parsed.practiceQuestions : [])],
          (p) => p.question,
          20,
        ),
        beyondNotes: dedupeBy(
          [...prevSections.beyondNotes, ...(Array.isArray(parsed.beyondNotes) ? parsed.beyondNotes : [])],
          (b) => b,
          15,
        ),
      };

      const nextSummaries = [
        ...(Array.isArray(payload.batchSummaries) ? payload.batchSummaries : []),
        String(parsed.batchSummary || `Pages ${startPage}–${endPage} covered.`).trim(),
      ];
      const pagesDone = Math.min(
        totalPages,
        batches.slice(0, nextIdx + 1).reduce((sum, b) => sum + b.length, 0),
      );
      const interimOverview =
        String(expRow.overview || '').trim() ||
        `${nextSummaries[0]} (Generating detailed walkthrough across ${totalPages} pages: ${pagesDone}/${totalPages} ready.)`;

      const citations: SourceRef[] = merged.walkthrough.slice(0, 12).map((w) => ({
        resource_id: resourceId,
        title: resourceTitle,
        page: Number(w.pageNumber) || 1,
        version_id: versionId,
        citation: formatSourceCitation({ title: resourceTitle, page: Number(w.pageNumber) || 1 }),
      }));

      const nextBatchIdx = nextIdx + 1;
      const moreBatches = nextBatchIdx < batches.length;

      if (moreBatches) {
        await Promise.all([
          db
            .from('guide_document_explanations')
            .update({
              overview: interimOverview,
              sections_json: merged,
              citations_json: citations,
              processed_pages: pagesDone,
              status: 'processing',
              updated_at: new Date().toISOString(),
            })
            .eq('id', explanationId),
          db
            .from('guide_generation_jobs')
            .update({
              status: 'queued',
              payload: { ...payload, nextBatchIndex: nextBatchIdx, batchSummaries: nextSummaries },
              updated_at: new Date().toISOString(),
            })
            .eq('id', job.id),
        ]);
        return { done: false, processedPages: pagesDone, totalPages };
      }

      // Final Reduce synthesis pass across all batch summaries
      let finalOverview = nextSummaries.slice(0, 3).join(' ');
      let examFocus = merged.examFocus;
      try {
        const reducePrompt = [
          `Write a clear overview of 6-10 sentences that shows how the ideas build on each other, and 6-10 examFocus takeaways with a sentence each on why they matter, for "${resourceTitle}" (${totalPages} pages) from these section summaries:`,
          nextSummaries.map((s, idx) => `Section ${idx + 1}: ${s}`).join('\n'),
        ].join('\n\n');
        let reduced: { overview?: string; examFocus?: string[] } | null = null;
        if (job.user_id) {
          const hybridRed = await runHybridGuideJson<{ overview?: string; examFocus?: string[] }>({
            db,
            studentId: job.user_id,
            feature: 'guide_mode',
            task: 'study-pack',
            preferredTier: 'frontier',
            instructions: 'Return ONLY JSON with keys: overview (detailed 6-10 sentence synthesis), examFocus (6-10 high-yield exam takeaways, each explained).',
            input: reducePrompt,
            maxOutputTokens: 2400,
            timeoutMs: 40000,
          });
          if (hybridRed?.data) reduced = hybridRed.data;
        }
        if (!reduced) {
          const reduceResp = await booked(reducePrompt, 3000, () => client.responses.create(
            {
              ...openAIRequest({
                model: openAIModels[0],
                prompt: reducePrompt,
                schema: reduceOverviewSchema,
                maxOutput: 3000,
                effort: 'low',
              }),
            } as Parameters<typeof client.responses.create>[0],
            { signal: AbortSignal.timeout(45000) },
          ));
          const reduceRaw = String((reduceResp as { output_text?: string }).output_text ?? '').trim();
          if (reduceRaw) reduced = JSON.parse(reduceRaw) as { overview?: string; examFocus?: string[] };
        }
        if (reduced) {
          if (reduced.overview?.trim()) finalOverview = reduced.overview.trim();
          if (Array.isArray(reduced.examFocus) && reduced.examFocus.length > 0) {
            examFocus = reduced.examFocus.slice(0, 8);
          }
        }
      } catch {
        // Fallback overview from mapped batch summaries stays valid and complete
      }

      const finalSections: FullDocSections = { ...merged, examFocus };
      await Promise.all([
        db
          .from('guide_document_explanations')
          .update({
            overview: finalOverview,
            sections_json: finalSections,
            citations_json: citations,
            processed_pages: totalPages,
            status: 'draft',
            error_message: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', explanationId),
        db
          .from('guide_generation_jobs')
          .update({
            status: 'completed',
            payload: { ...payload, nextBatchIndex: nextBatchIdx, batchSummaries: nextSummaries },
            updated_at: new Date().toISOString(),
          })
          .eq('id', job.id),
      ]);

      if (job.user_id) {
        await logActivity(db, {
          userId: job.user_id,
          feature: 'guide_mode',
          action: 'guide:explain_document',
          status: 'completed',
          summary: `Map-reduce document guide complete: ${resourceTitle}`.slice(0, 120),
          correlationId: `guide:explain-doc:${requestId}`,
          metadata: { resourceId, pageCount: totalPages },
        });
      }

      return { done: true, processedPages: totalPages, totalPages };
    }

    await db.from('guide_document_explanations').update({ status: 'draft', processed_pages: totalPages }).eq('id', explanationId);
    await db.from('guide_generation_jobs').update({ status: 'completed' }).eq('id', job.id);
    return { done: true, processedPages: totalPages, totalPages };
  } catch (err) {
    const nextAttempts = Number(job.attempts ?? 0) + 1;
    const msg = err instanceof LearningError ? err.message : 'Document batch could not complete.';
    if (nextAttempts >= 3) {
      await Promise.all([
        db
          .from('guide_document_explanations')
          .update({ status: 'failed', error_message: 'Could not finish explaining this document cleanly. Please retry.' })
          .eq('id', explanationId),
        db
          .from('guide_generation_jobs')
          .update({ status: 'failed', attempts: nextAttempts, error_message: msg })
          .eq('id', job.id),
      ]);
      if (job.user_id && requestId) {
        await refundEntitlement(db, job.user_id, 'explain_this', requestId);
      }
      return { done: true, processedPages: Number(expRow.processed_pages ?? 0), totalPages, failed: true, errorMessage: msg };
    }

    await db
      .from('guide_generation_jobs')
      .update({ status: 'queued', attempts: nextAttempts, error_message: msg, updated_at: new Date().toISOString() })
      .eq('id', job.id);
    return { done: false, processedPages: Number(expRow.processed_pages ?? 0), totalPages, errorMessage: msg };
  }
}

export async function processDocumentExplainWorkerTick(db: StudentContext['db']) {
  const { data: queued } = await db
    .from('guide_generation_jobs')
    .select('*')
    .eq('job_type', 'full_doc_explain')
    .eq('status', 'queued')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!queued) return { processed: false };

  const { data: claimed } = await db
    .from('guide_generation_jobs')
    .update({ status: 'running', updated_at: new Date().toISOString() })
    .eq('id', queued.id)
    .eq('status', 'queued')
    .select('*')
    .maybeSingle();

  if (!claimed) return { processed: false };

  const step = await advanceDocumentExplainJob(
    db,
    claimed as unknown as {
      id: string;
      user_id: string | null;
      target_key: string;
      attempts: number;
      payload: ExplainJobPayload;
    },
  );
  return { processed: true, jobId: claimed.id, ...step };
}

export async function getOrAdvanceDocumentExplainStatus(
  context: StudentContext,
  resourceId: string,
  advanceOneStep = false,
): Promise<FullDocumentExplainPayload> {
  const current = await getFullDocumentExplanation(context, resourceId);
  if (!current.readable || current.status !== 'processing') {
    return current;
  }
  if (advanceOneStep && current.id) {
    const { data: job } = await context.db
      .from('guide_generation_jobs')
      .select('*')
      .eq('job_type', 'full_doc_explain')
      .eq('user_id', context.profile.id)
      .in('status', ['queued'])
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (job && (job.payload as ExplainJobPayload)?.explanationId === current.id) {
      const { data: claimed } = await context.db
        .from('guide_generation_jobs')
        .update({ status: 'running', updated_at: new Date().toISOString() })
        .eq('id', job.id)
        .eq('status', 'queued')
        .select('*')
        .maybeSingle();
      if (claimed) {
        await advanceDocumentExplainJob(
          context.db,
          claimed as unknown as {
            id: string;
            user_id: string | null;
            target_key: string;
            attempts: number;
            payload: ExplainJobPayload;
          },
        );
        return getFullDocumentExplanation(context, resourceId);
      }
    }
  }
  return current;
}

export async function generateFullDocumentExplanation(
  context: StudentContext,
  resourceId: string,
  requestId: string,
  signal: AbortSignal,
  followUpQuestion?: string,
): Promise<FullDocumentExplainPayload> {
  const { resource } = await resolveAccessibleResource(context, resourceId);
  const versionId = resource.active_version_id!;
  const [evidence, entitlement] = await Promise.all([
    readFullDocumentEvidence(context, resourceId, versionId),
    checkEntitlement(context.db, context.profile.id, 'explain_this'),
  ]);

  if (!isSlideTextSufficient(evidence.combinedText, 60)) {
    return {
      id: null,
      resourceId,
      resourceTitle: resource.title,
      fileKind: resource.file_kind,
      pageCount: evidence.pageCount,
      status: 'insufficient_text',
      isShared: false,
      adminPinned: false,
      cached: false,
      readable: false,
      overview:
        'This file currently contains scanned images or insufficient extractable text. Ask Lockie about a concept directly.',
      sections: EMPTY_DOC_SECTIONS,
      citations: [],
      entitlement,
    };
  }

  const existing = await findCachedDocumentExplanation(
    context.db,
    context.profile.id,
    resourceId,
    evidence.sourceChecksum,
  );

  // If answering a follow-up question against an existing/readable document
  if (followUpQuestion?.trim()) {
    if (!entitlement.allowed) {
      throw new LearningError(
        403,
        entitlement.message || 'Upgrade to LOCKD+ to continue document Q&A.',
        'SUBSCRIPTION_REQUIRED',
      );
    }
    const aiState = await getStudentAIAvailability(context.db, context.profile.id);
    if (!aiState.enabled) {
      throw new LearningError(503, aiState.message || 'AI explanations are currently paused.', 'AI_DISABLED');
    }
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new LearningError(503, 'AI provider is not configured.', 'AI_NOT_CONFIGURED');

    const consumed = await consumeEntitlement(context.db, context.profile.id, 'explain_this', requestId);
    if (!consumed.allowed) {
      throw new LearningError(
        403,
        consumed.message || 'Monthly free document allowance reached. Upgrade to LOCKD+ to continue.',
        'SUBSCRIPTION_REQUIRED',
      );
    }

    try {
      const approvedGuideContext =
        existing && existing.status === 'approved' && existing.is_shared
          ? formatGuideSectionsAsKnowledge(
              String(existing.overview ?? ''),
              existing.sections_json as Partial<FullDocSections> | null,
            ).slice(0, 28000)
          : '';
      const hybridAns = await runHybridGuideText({
        db: context.db,
        studentId: context.profile.id,
        feature: 'guide_mode',
        task: 'source-guide',
        preferredTier: 'lite',
        instructions: `Give a detailed, well-structured teaching answer with clear Markdown headings, step-by-step reasoning, and clean KaTeX math ($...$/$$...$$). Cite exact page/slide numbers (e.g., "Slide 6"). If answering beyond the slides, label clearly under "**Beyond your notes**".`,
        input: [
          `You are Lockie teaching from "${resource.title}" (${evidence.pageCount} pages).`,
          SHORT_VOICE,
          FULL_ANSWER,
          `Student follow-up question: ${followUpQuestion.trim().slice(0, 3000)}`,
          approvedGuideContext
            ? `Admin-approved official document guide (primary source):\n${approvedGuideContext}\n\nCompact raw slide reference (for exact wording verification):\n${evidence.combinedText.slice(0, 14000)}`
            : `Source document text:\n${evidence.combinedText.slice(0, 48000)}`,
        ].join('\n\n'),
        maxOutputTokens: 9000,
        timeoutMs: 90000,
        signal,
      });
      const ans = String(hybridAns?.text ?? '').trim();
      if (!ans) throw new LearningError(502, 'Empty answer returned. Please try again.', 'AI_EMPTY_RESPONSE');

      const base = existing
        ? {
            id: existing.id,
            resourceId,
            resourceTitle: resource.title,
            fileKind: resource.file_kind,
            pageCount: evidence.pageCount,
            processedPages: Number(existing.processed_pages ?? evidence.pageCount),
            totalPages: Number(existing.total_pages ?? evidence.pageCount),
            status: existing.status,
            isShared: Boolean(existing.is_shared),
            adminPinned: Boolean(existing.admin_pinned),
            cached: true,
            readable: true,
            overview: String(existing.overview ?? ''),
            sections: { ...EMPTY_DOC_SECTIONS, ...(existing.sections_json as Partial<FullDocSections> | null) },
            citations: Array.isArray(existing.citations_json) ? (existing.citations_json as SourceRef[]) : [],
          }
        : {
            id: null,
            resourceId,
            resourceTitle: resource.title,
            fileKind: resource.file_kind,
            pageCount: evidence.pageCount,
            processedPages: 0,
            totalPages: evidence.pageCount,
            status: 'draft' as const,
            isShared: false,
            adminPinned: false,
            cached: false,
            readable: true,
            overview: '',
            sections: EMPTY_DOC_SECTIONS,
            citations: [],
          };

      return { ...base, entitlement: consumed, followUpAnswer: ans };
    } catch (err) {
      await refundEntitlement(context.db, context.profile.id, 'explain_this', requestId);
      throw err;
    }
  }

  if (existing) {
    if (existing.status === 'processing') {
      return getOrAdvanceDocumentExplainStatus(context, resourceId, true);
    }
    return {
      id: existing.id,
      resourceId,
      resourceTitle: resource.title,
      fileKind: resource.file_kind,
      pageCount: evidence.pageCount,
      processedPages: Number(existing.processed_pages ?? evidence.pageCount),
      totalPages: Number(existing.total_pages ?? evidence.pageCount),
      status: existing.status,
      errorMessage: existing.error_message ?? null,
      isShared: Boolean(existing.is_shared),
      adminPinned: Boolean(existing.admin_pinned),
      cached: true,
      readable: true,
      overview: String(existing.overview ?? ''),
      sections: { ...EMPTY_DOC_SECTIONS, ...(existing.sections_json as Partial<FullDocSections> | null) },
      citations: Array.isArray(existing.citations_json) ? (existing.citations_json as SourceRef[]) : [],
      entitlement,
    };
  }

  if (!entitlement.allowed) {
    throw new LearningError(
      403,
      entitlement.message || 'Monthly free document allowance reached. Upgrade to LOCKD+ for unlimited explanations.',
      'SUBSCRIPTION_REQUIRED',
    );
  }

  const aiState = await getStudentAIAvailability(context.db, context.profile.id);
  if (!aiState.enabled) {
    throw new LearningError(503, aiState.message || 'AI explanations are currently paused.', 'AI_DISABLED');
  }

  await rateLimit(context.db, `guide-explain-doc:${context.profile.id}`, 12, 3600);
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new LearningError(503, 'AI provider is not configured.', 'AI_NOT_CONFIGURED');

  // Consume atomically BEFORE spawning expensive multi-page or full-doc generation (idempotent on requestId)
  const consumed = await consumeEntitlement(context.db, context.profile.id, 'explain_this', requestId);
  if (!consumed.allowed) {
    throw new LearningError(
      403,
      consumed.message || 'Monthly free document allowance reached. Upgrade to LOCKD+ for unlimited explanations.',
      'SUBSCRIPTION_REQUIRED',
    );
  }

  // Heavy documents (> 8 pages, e.g. 49-page decks) use progressive Map-Reduce batches via guide_generation_jobs
  if (evidence.pageBlocks.length > 8) {
    const batches: Array<Array<{ page: number; text: string }>> = [];
    for (let i = 0; i < evidence.pageBlocks.length; i += EXPLAIN_BATCH_SIZE) {
      batches.push(
        evidence.pageBlocks.slice(i, i + EXPLAIN_BATCH_SIZE).map((b) => ({ page: b.page, text: b.text })),
      );
    }

    const { data: createdExp, error: expErr } = await upsertPrivateDocumentExplanation(context.db, {
      resource_id: resourceId,
      resource_version_id: versionId,
      source_checksum: evidence.sourceChecksum,
      format_version: 1,
      overview: `Processing "${resource.title}" (${evidence.pageCount} pages)… Overview and walkthrough appear as each section finishes.`,
      sections_json: EMPTY_DOC_SECTIONS,
      citations_json: [],
      status: 'processing',
      total_pages: evidence.pageCount,
      processed_pages: 0,
      error_message: null,
      is_shared: false,
      requested_by: context.profile.id,
    });

    if (expErr || !createdExp?.id) {
      console.error('guide_document_explanations save failed', { code: expErr?.code, message: expErr?.message });
      await refundEntitlement(context.db, context.profile.id, 'explain_this', requestId);
      throw new LearningError(503, 'Could not queue document explanation. Please retry.');
    }

    const jobPayload: ExplainJobPayload = {
      explanationId: String(createdExp.id),
      resourceId,
      versionId,
      sourceChecksum: evidence.sourceChecksum,
      resourceTitle: resource.title,
      requestId,
      totalPages: evidence.pageCount,
      batches,
      nextBatchIndex: 0,
      batchSummaries: [],
    };

    const { data: jobRow, error: jobErr } = await context.db
      .from('guide_generation_jobs')
      .insert({
        job_type: 'full_doc_explain',
        target_key: `${resourceId}:${evidence.sourceChecksum}`,
        user_id: context.profile.id,
        status: 'running',
        attempts: 0,
        payload: jobPayload,
      })
      .select('id, user_id, target_key, attempts, payload')
      .single();

    if (jobErr || !jobRow) {
      await refundEntitlement(context.db, context.profile.id, 'explain_this', requestId);
      throw new LearningError(503, 'Could not schedule progressive document analysis. Please retry.');
    }

    // Immediately execute batch 0 so Overview + first 6 pages appear right away
    await advanceDocumentExplainJob(
      context.db,
      jobRow as unknown as { id: string; user_id: string | null; target_key: string; attempts: number; payload: ExplainJobPayload },
      signal,
    );

    const updatedPayload = await getFullDocumentExplanation(context, resourceId);
    return { ...updatedPayload, jobId: String(jobRow.id), entitlement: consumed };
  }

  const docSchema = {
    type: 'object',
    properties: {
      overview: { type: 'string' },
      walkthrough: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            pageNumber: { type: 'number' },
            title: { type: 'string' },
            summary: { type: 'string' },
            keyConcept: { type: 'string' },
          },
        },
      },
      keyTerms: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            term: { type: 'string' },
            definition: { type: 'string' },
            pageNumber: { type: 'number' },
          },
        },
      },
      formulas: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            expression: { type: 'string' },
            note: { type: 'string' },
            pageNumber: { type: 'number' },
          },
        },
      },
      workedExamples: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            steps: { type: 'array', items: { type: 'string' } },
            answer: { type: 'string' },
            pageNumber: { type: 'number' },
          },
        },
      },
      examFocus: { type: 'array', items: { type: 'string' } },
      practiceQuestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            answer: { type: 'string' },
            pageNumber: { type: 'number' },
          },
        },
      },
      beyondNotes: { type: 'array', items: { type: 'string' } },
    },
  };

  try {
    const docPrompt = [
      `You are Lockie, a senior BBA tutor teaching from "${resource.title}" (${evidence.pageCount} pages).`,
      `Create a complete, high-clarity structured teaching breakdown covering ALL slides/pages provided:`,
      `- overview: 6-10 clear sentences on the whole document and how the ideas build on each other.`,
      `- walkthrough: slide/section-by-slide teaching entries with accurate pageNumber, title, summary and keyConcept. Each summary teaches that part fully in 120 to 250 words: what it says, every term explained, why it is so, and a small everyday example. Never one-line bullets.`,
      `- keyTerms: essential definitions grounded in the document with pageNumber.`,
      `- formulas: mathematical formulas/rules using KaTeX notation ($...$ or $$...$$) where relevant (or empty array if purely conceptual).`,
      `- workedExamples: full step-by-step solved numerical/case examples grounded in the slides.`,
      `- examFocus: common traps, exam angles, and must-remember takeaways.`,
      `- practiceQuestions: 4-6 self-test questions with full answers that explain the reasoning, and pageNumber.`,
      `- beyondNotes: ONLY external clarifications clearly beyond the slides (keep empty if slides cover everything).`,
      `Never invent slide numbers or fake professor hints.`,
      `Return ONLY valid JSON matching keys: overview, walkthrough, keyTerms, formulas, workedExamples, examFocus, practiceQuestions, beyondNotes.`,
      `\nFull Extracted Document Content:\n${evidence.combinedText}`,
    ].join('\n');

    let parsed: ({ overview?: string } & Partial<FullDocSections>) | null = null;
    const hybridDoc = await runHybridGuideJson<{ overview?: string } & Partial<FullDocSections>>({
      db: context.db,
      studentId: context.profile.id,
      feature: 'guide_mode',
      task: 'study-pack',
      preferredTier: 'frontier',
      instructions: 'Return a thorough, richly formatted full-document teaching breakdown JSON grounded strictly in the slides, with clear headings, KaTeX formulas, worked examples, and exam traps.',
      input: docPrompt,
      maxOutputTokens: 14000,
      timeoutMs: 120000,
      signal,
    });
    if (hybridDoc?.data) {
      parsed = hybridDoc.data;
    } else {
      const client = budgetedOpenAI({ db: context.db, studentId: context.profile.id, task: 'source-guide' });
      const response = await client.responses.create(
        {
          ...openAIRequest({
            model: openAIModels[0],
            prompt: docPrompt,
            schema: docSchema,
            maxOutput: 14000,
            effort: 'low',
          }),
        } as Parameters<typeof client.responses.create>[0],
        { signal: AbortSignal.any([signal, AbortSignal.timeout(110000)]) },
      );
      const rawText = String((response as { output_text?: string }).output_text ?? '').trim();
      if (!rawText) {
        throw new LearningError(502, 'Empty document explanation returned. Please retry.', 'AI_EMPTY_RESPONSE');
      }
      parsed = JSON.parse(rawText) as { overview?: string } & Partial<FullDocSections>;
    }
    const overview = String(parsed.overview ?? '').trim();
    if (!overview) {
      throw new LearningError(502, 'Incomplete document explanation returned. Please retry.', 'AI_EMPTY_RESPONSE');
    }

    const sections: FullDocSections = {
      walkthrough: Array.isArray(parsed.walkthrough) ? parsed.walkthrough : [],
      keyTerms: Array.isArray(parsed.keyTerms) ? parsed.keyTerms : [],
      formulas: Array.isArray(parsed.formulas) ? parsed.formulas : [],
      workedExamples: Array.isArray(parsed.workedExamples) ? parsed.workedExamples : [],
      examFocus: Array.isArray(parsed.examFocus) ? parsed.examFocus : [],
      practiceQuestions: Array.isArray(parsed.practiceQuestions) ? parsed.practiceQuestions : [],
      beyondNotes: Array.isArray(parsed.beyondNotes) ? parsed.beyondNotes : [],
    };

    const citations: SourceRef[] = sections.walkthrough.slice(0, 8).map((w) => ({
      resource_id: resourceId,
      title: resource.title,
      page: Number(w.pageNumber) || 1,
      version_id: versionId,
      citation: formatSourceCitation({ title: resource.title, page: Number(w.pageNumber) || 1 }),
    }));

    const { data: saved } = await upsertPrivateDocumentExplanation(context.db, {
      resource_id: resourceId,
      resource_version_id: versionId,
      source_checksum: evidence.sourceChecksum,
      format_version: 1,
      overview,
      sections_json: sections,
      citations_json: citations,
      status: 'draft',
      total_pages: evidence.pageCount,
      processed_pages: evidence.pageCount,
      error_message: null,
      is_shared: false,
      requested_by: context.profile.id,
    });

    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'guide:explain_document',
      status: 'completed',
      summary: `Full document explanation: ${resource.title}`.slice(0, 120),
      correlationId: `guide:explain-doc:${requestId}`,
      metadata: { resourceId, pageCount: evidence.pageCount },
    });

    return {
      id: saved?.id ?? null,
      resourceId,
      resourceTitle: resource.title,
      fileKind: resource.file_kind,
      pageCount: evidence.pageCount,
      processedPages: evidence.pageCount,
      totalPages: evidence.pageCount,
      status: 'draft',
      isShared: false,
      adminPinned: false,
      cached: false,
      readable: true,
      overview,
      sections,
      citations,
      entitlement: consumed,
    };
  } catch (err) {
    await refundEntitlement(context.db, context.profile.id, 'explain_this', requestId);
    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: 'guide:explain_document',
      status: 'failed',
      summary: `Full document explain failed: ${resource.title}`.slice(0, 120),
      correlationId: `guide:explain-doc:${requestId}`,
      metadata: { resourceId },
    });
    throw err;
  }
}

export async function generateAdminDocumentExplanation({
  db,
  actor,
  resourceId,
  model = 'gpt-6.1-terra',
  signal,
}: {
  db: StudentContext['db'];
  actor: string;
  resourceId: string;
  model?: 'gpt-6.1-terra' | 'gpt-6-luna';
  signal?: AbortSignal;
}) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new LearningError(503, 'OPENAI_API_KEY is not configured for Admin Terra generation.', 'AI_NOT_CONFIGURED');
  }

  const { data: resource, error: resErr } = await db
    .from('resources')
    .select('id, title, file_kind, active_version_id')
    .eq('id', resourceId)
    .maybeSingle();
  if (resErr || !resource) {
    throw new LearningError(404, 'Resource not found.');
  }
  const versionId = resource.active_version_id as string | null;
  if (!versionId) {
    throw new LearningError(400, 'This resource does not have an active processed version yet.');
  }

  const pseudoContext = { db } as StudentContext;
  const evidence = await readFullDocumentEvidence(pseudoContext, resourceId, versionId);
  if (!isSlideTextSufficient(evidence.combinedText, 40)) {
    throw new LearningError(400, 'This document has insufficient extractable text (possibly scanned images).');
  }

  const terraPrompt = [
    `You are a master TAPMI BBA academic author creating the SINGLE OFFICIAL centralized study guide for "${resource.title}" (${evidence.pageCount} pages/slides).`,
    `Your output will be reviewed by the Admin and published to ALL students AND reused as primary RAG knowledge by Lockie.`,
    `Make every section thorough, clear, well-structured, accurate, and exam-ready:`,
    `- overview: Rich multi-paragraph executive summary explaining the big picture, how concepts connect, and why this topic matters in BBA exams.`,
    `- walkthrough: Complete slide/page-by-slide teaching entries covering the entire document with accurate pageNumber, crisp title, detailed explanation summary, and keyConcept.`,
    `- keyTerms: Every essential academic term with a clear definition and accurate pageNumber.`,
    `- formulas: Every mathematical formula/rule using clean KaTeX ($...$ or $$...$$) with variable note and pageNumber (empty array if conceptual).`,
    `- workedExamples: Thorough step-by-step solved numerical or business case examples grounded in the slides, with explicit steps, final answer, and pageNumber.`,
    `- examFocus: High-yield exam angles, common mistakes/traps, and must-remember takeaways.`,
    `- practiceQuestions: 5-8 medium-to-hard exam-style practice questions with complete answers and pageNumber.`,
    `- beyondNotes: Optional extra context, explained fully and clearly separated from the slides.`,
    `Never invent slide numbers or fake professor hints.`,
    `Return ONLY valid JSON with keys: overview, walkthrough, keyTerms, formulas, workedExamples, examFocus, practiceQuestions, beyondNotes.`,
    `\nExtracted Document Content:\n${evidence.combinedText.slice(0, 64000)}`,
  ].join('\n');

  const docSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['overview', 'walkthrough', 'keyTerms', 'formulas', 'workedExamples', 'examFocus', 'practiceQuestions', 'beyondNotes'],
    properties: {
      overview: { type: 'string' },
      walkthrough: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['pageNumber', 'title', 'summary'],
          properties: {
            pageNumber: { type: 'number' },
            title: { type: 'string' },
            summary: { type: 'string' },
            keyConcept: { type: 'string' },
          },
        },
      },
      keyTerms: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['term', 'definition'],
          properties: {
            term: { type: 'string' },
            definition: { type: 'string' },
            pageNumber: { type: 'number' },
          },
        },
      },
      formulas: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'expression'],
          properties: {
            name: { type: 'string' },
            expression: { type: 'string' },
            note: { type: 'string' },
            pageNumber: { type: 'number' },
          },
        },
      },
      workedExamples: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['title', 'steps'],
          properties: {
            title: { type: 'string' },
            steps: { type: 'array', items: { type: 'string' } },
            answer: { type: 'string' },
            pageNumber: { type: 'number' },
          },
        },
      },
      examFocus: { type: 'array', items: { type: 'string' } },
      practiceQuestions: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['question', 'answer'],
          properties: {
            question: { type: 'string' },
            answer: { type: 'string' },
            pageNumber: { type: 'number' },
          },
        },
      },
      beyondNotes: { type: 'array', items: { type: 'string' } },
    },
  };

  const client = new OpenAI({ apiKey, maxRetries: 0 });
  const timeoutSignal = AbortSignal.timeout(120000);
  const effectiveSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  const targetModel = openAIModels.includes(model) ? model : 'gpt-6.1-terra';

  const response = await adminOpenAI(
    db,
    { owner: 'explain', task: 'explain-document', model: targetModel, prompt: terraPrompt + JSON.stringify(docSchema), output: 12000 },
    () => client.responses.create(
    {
      ...openAIRequest({
        model: targetModel,
        prompt: terraPrompt,
        schema: docSchema,
        maxOutput: 12000,
        effort: 'medium',
      }),
    } as Parameters<typeof client.responses.create>[0],
    { signal: effectiveSignal },
  ),
  );

  const rawText = String((response as { output_text?: string }).output_text ?? '').trim();
  if (!rawText) {
    throw new LearningError(502, `Empty response from ${targetModel}. Please retry.`, 'AI_EMPTY_RESPONSE');
  }
  const parsed = JSON.parse(rawText) as { overview?: string } & Partial<FullDocSections>;
  const overview = String(parsed.overview ?? '').trim();
  if (!overview) {
    throw new LearningError(502, `Incomplete response from ${targetModel}. Please retry.`, 'AI_EMPTY_RESPONSE');
  }

  const sections: FullDocSections = {
    walkthrough: Array.isArray(parsed.walkthrough) ? parsed.walkthrough : [],
    keyTerms: Array.isArray(parsed.keyTerms) ? parsed.keyTerms : [],
    formulas: Array.isArray(parsed.formulas) ? parsed.formulas : [],
    workedExamples: Array.isArray(parsed.workedExamples) ? parsed.workedExamples : [],
    examFocus: Array.isArray(parsed.examFocus) ? parsed.examFocus : [],
    practiceQuestions: Array.isArray(parsed.practiceQuestions) ? parsed.practiceQuestions : [],
    beyondNotes: Array.isArray(parsed.beyondNotes) ? parsed.beyondNotes : [],
  };

  const citations: SourceRef[] = sections.walkthrough.slice(0, 12).map((w) => ({
    resource_id: resourceId,
    title: String(resource.title),
    page: Number(w.pageNumber) || 1,
    version_id: versionId,
    citation: formatSourceCitation({ title: String(resource.title), page: Number(w.pageNumber) || 1 }),
  }));

  // Resolve admin email actor -> profiles.id UUID so Postgres never throws 22P02 on uuid columns (requested_by, activity_log.user_id)
  const isUuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actor.trim());
  let adminProfileId: string | null = isUuidLike ? actor.trim() : null;
  if (!adminProfileId && actor.includes('@')) {
    const { data: adminProfile } = await db
      .from('profiles')
      .select('id')
      .ilike('email', actor.trim())
      .maybeSingle();
    if (adminProfile?.id) adminProfileId = String(adminProfile.id);
  }

  const { data: saved, error: saveErr } = await upsertSharedDocumentExplanation(db, {
    resource_id: resourceId,
    resource_version_id: versionId,
    source_checksum: evidence.sourceChecksum,
    format_version: 1,
    overview,
    sections_json: sections,
    citations_json: citations,
    status: 'draft',
    total_pages: evidence.pageCount,
    processed_pages: evidence.pageCount,
    error_message: null,
    is_shared: true,
    requested_by: adminProfileId,
    edited_by: actor,
  });

  if (saveErr || !saved) {
    throw new LearningError(500, saveErr?.message || 'Could not save centralized document explanation.');
  }

  if (adminProfileId) {
    await logActivity(db, {
      userId: adminProfileId,
      feature: 'guide_mode',
      action: 'guide:admin_generate_document',
      status: 'completed',
      summary: `Admin (${targetModel}) generated doc guide: ${String(resource.title)}`.slice(0, 120),
      correlationId: `guide:admin-doc:${resourceId}:${Date.now()}`,
      metadata: { resourceId, model: targetModel, pageCount: evidence.pageCount, adminEmail: actor },
    });
  }

  return {
    id: saved.id,
    model: targetModel,
    resourceId,
    resourceTitle: String(resource.title),
    overview,
    sections,
    citations,
    status: 'draft',
    isShared: true,
  };
}

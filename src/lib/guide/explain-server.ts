import 'server-only';
import OpenAI from 'openai';
import { sha256 } from '@/lib/hub/server';
import { aiOperation, getStudentAIAvailability } from '@/lib/ai/gateway';
import { openAIModels, openAIRequest, openAITaskLimits } from '@/lib/ai/openai-responses.mjs';
import { logActivity } from '@/lib/learning/activity-log';
import { canPreview } from '@/lib/learning/policy.mjs';
import { catalog, LearningError, rateLimit, type StudentContext } from '@/lib/learning/server';
import { checkEntitlement, consumeEntitlement } from './entitlements-server';
import {
  buildExplainInsufficientMessage,
  EXPLAIN_MODE_META,
  formatSourceCitation,
  isSlideTextSufficient,
  normalizeExplainMode,
} from './explain.mjs';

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
    const client = new OpenAI({ apiKey });
    const [maxOutput] = openAITaskLimits('source-guide', openAIModels[0]);
    const prompt = [
      `You are Lockie, a grounded academic tutor for TAPMI BBA students.`,
      `Task: Explain ONLY the visible slide/page below in "${modeMeta.label}" mode (${modeMeta.description}).`,
      `Rules:`,
      `- Ground every claim strictly in the provided slide text and nearby course context.`,
      `- Never invent facts, formulas, or professor commentary not present in the slide.`,
      `- For TAPMI case style, only connect to a business/management case if the provided text supports it; otherwise state that no specific case is in this slide and give a brief grounded business application.`,
      `- Keep it concise (120-240 words), structured, and include "${citationRef.citation}" at the end.`,
      ``,
      `Resource: ${resource.title} (Page/Slide ${pageNumber})`,
      `Slide Text:\n${evidence.pageText}`,
      evidence.nearbyContext ? `\nAdjacent Context:\n${evidence.nearbyContext}` : '',
    ].join('\n');

    const response = await client.responses.create(
      {
        ...openAIRequest({
          model: openAIModels[0],
          prompt,
          schema: null,
          maxOutput: Math.min(maxOutput, 1800),
          effort: 'low',
        }),
        text: { format: { type: 'text' } },
      } as Parameters<typeof client.responses.create>[0],
      { signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]) },
    );

    const outputText = String((response as { output_text?: string }).output_text ?? '').trim();
    if (!outputText) {
      throw new LearningError(502, 'Empty explanation returned. Please try again.', 'AI_EMPTY_RESPONSE');
    }

    await operation.complete();

    // Consume entitlement atomically ONLY after verified non-empty output
    const consumed = await consumeEntitlement(context.db, context.profile.id, 'explain_this', requestId);

    const { data: saved, error: saveErr } = await context.db
      .from('guide_explanations')
      .upsert(
        {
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
        },
        {
          onConflict: 'requested_by,resource_id,page_number,mode,COALESCE(resource_version_id::text, \'\'),source_hash',
          ignoreDuplicates: false,
        },
      )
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
  resourceId: string;
  resourceTitle: string;
  fileKind: string;
  pageCount: number;
  status: 'approved' | 'draft' | 'rejected' | 'insufficient_text';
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
      .limit(220),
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
  const perPageBudget = Math.max(400, Math.min(1800, Math.floor(32000 / Math.max(orderedPages.length, 1))));
  const pageBlocks = orderedPages.map(([page, texts]) => ({
    page,
    text: texts.join(' ').slice(0, perPageBudget),
  }));

  const combinedText = pageBlocks.map((b) => `[Page/Slide ${b.page}]\n${b.text}`).join('\n\n').slice(0, 34000);
  const versionChecksum = String(versionRow?.checksum || versionId);

  return {
    pageCount: Number(versionRow?.page_count ?? orderedPages.length ?? 0),
    pageBlocks,
    combinedText,
    sourceChecksum: sha256(`${versionChecksum}:full_doc:${combinedText.slice(0, 2000)}`),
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
      status: cached.status,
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
        entitlement.reason || 'Upgrade to LOCKD+ or use a free trial credit for document Q&A.',
        'SUBSCRIPTION_REQUIRED',
      );
    }
    const aiState = await getStudentAIAvailability(context.db, context.profile.id);
    if (!aiState.enabled) {
      throw new LearningError(503, aiState.message || 'AI explanations are currently paused.', 'AI_DISABLED');
    }
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new LearningError(503, 'AI provider is not configured.', 'AI_NOT_CONFIGURED');

    const client = new OpenAI({ apiKey });
    const response = await client.responses.create(
      {
        ...openAIRequest({
          model: openAIModels[0],
          prompt: [
            `You are Lockie teaching from "${resource.title}" (${evidence.pageCount} pages).`,
            `Student follow-up question: ${followUpQuestion.trim().slice(0, 600)}`,
            `Source document text:\n${evidence.combinedText.slice(0, 24000)}`,
            `Rules: Cite exact page/slide numbers (e.g., "Slide 6"). Use clear KaTeX math ($...$/$$...$$). If answering beyond the slides, label clearly under "**Beyond your notes**".`,
          ].join('\n\n'),
          schema: null,
          maxOutput: 1800,
          effort: 'low',
        }),
        text: { format: { type: 'text' } },
      } as Parameters<typeof client.responses.create>[0],
      { signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]) },
    );
    const ans = String((response as { output_text?: string }).output_text ?? '').trim();
    if (!ans) throw new LearningError(502, 'Empty answer returned. Please try again.', 'AI_EMPTY_RESPONSE');
    const consumed = await consumeEntitlement(context.db, context.profile.id, 'explain_this', requestId);

    const base = existing
      ? {
          id: existing.id,
          resourceId,
          resourceTitle: resource.title,
          fileKind: resource.file_kind,
          pageCount: evidence.pageCount,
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
  }

  if (existing) {
    return {
      id: existing.id,
      resourceId,
      resourceTitle: resource.title,
      fileKind: resource.file_kind,
      pageCount: evidence.pageCount,
      status: existing.status,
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
      entitlement.reason || 'Upgrade to LOCKD+ or use a free trial credit for Explain This.',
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

  const operation = aiOperation(context.db, context.profile.id, 'study', requestId);
  try {
    const client = new OpenAI({ apiKey });
    const response = await client.responses.create(
      {
        ...openAIRequest({
          model: openAIModels[0],
          prompt: [
            `You are Lockie, a senior BBA tutor teaching from "${resource.title}" (${evidence.pageCount} pages).`,
            `Create a complete, high-clarity structured teaching breakdown covering ALL slides/pages provided:`,
            `- overview: 3-4 clear sentences summarizing the whole document and how concepts build.`,
            `- walkthrough: slide/section-by-slide teaching entries with accurate pageNumber, crisp title, complete explanation summary, and keyConcept.`,
            `- keyTerms: essential definitions grounded in the document with pageNumber.`,
            `- formulas: mathematical formulas/rules using KaTeX notation ($...$ or $$...$$) where relevant (or empty array if purely conceptual).`,
            `- workedExamples: full step-by-step solved numerical/case examples grounded in the slides.`,
            `- examFocus: common traps, exam angles, and must-remember takeaways.`,
            `- practiceQuestions: 3-4 self-test questions with crisp answers and pageNumber.`,
            `- beyondNotes: ONLY external clarifications clearly beyond the slides (keep empty if slides cover everything).`,
            `Never invent slide numbers or fake professor hints.`,
            `\nFull Extracted Document Content:\n${evidence.combinedText}`,
          ].join('\n'),
          schema: docSchema,
          maxOutput: 4500,
          effort: 'low',
        }),
      } as Parameters<typeof client.responses.create>[0],
      { signal: AbortSignal.any([signal, AbortSignal.timeout(55000)]) },
    );

    const rawText = String((response as { output_text?: string }).output_text ?? '').trim();
    if (!rawText) {
      throw new LearningError(502, 'Empty document explanation returned. Please retry.', 'AI_EMPTY_RESPONSE');
    }

    const parsed = JSON.parse(rawText) as { overview?: string } & Partial<FullDocSections>;
    const overview = String(parsed.overview ?? '').trim();
    if (!overview) {
      throw new LearningError(502, 'Incomplete document explanation returned. Please retry.', 'AI_EMPTY_RESPONSE');
    }

    await operation.complete();

    // Consume credit ONLY after verified full response
    const consumed = await consumeEntitlement(context.db, context.profile.id, 'explain_this', requestId);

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

    const { data: saved } = await context.db
      .from('guide_document_explanations')
      .insert({
        resource_id: resourceId,
        resource_version_id: versionId,
        source_checksum: evidence.sourceChecksum,
        format_version: 1,
        overview,
        sections_json: sections,
        citations_json: citations,
        status: 'draft',
        is_shared: false,
        requested_by: context.profile.id,
      })
      .select('id')
      .maybeSingle();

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

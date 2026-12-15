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

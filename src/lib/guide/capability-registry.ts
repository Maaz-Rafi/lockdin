import 'server-only';
import type OpenAI from 'openai';
import { logActivity } from '@/lib/learning/activity-log';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
import { checkEntitlement } from './entitlements-server';
import { listApprovedMemoryAidsForStudent } from './memory-lab';
import { listApprovedVideosForStudent } from './video-library';
import { executeGuideTool, GUIDE_OPENAI_TOOLS, type GuideToolRuntimeContext } from './tools';

export interface CapabilityDescriptor {
  name: string;
  description: string;
  toolSchema: OpenAI.Responses.FunctionTool;
  requiresEntitlement?: string;
}

const STAGE5_CAPABILITY_TOOLS: OpenAI.Responses.FunctionTool[] = [
  {
    type: 'function',
    name: 'get_memory_trick',
    description:
      'Fetch approved semester-scoped mnemonics and memory aids from LOCKD.IN Memory Lab for a topic or keyword.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Concept, formula, or topic name.' },
        subjectId: { type: ['string', 'null'], description: 'Optional subject UUID filter.' },
      },
      required: ['query', 'subjectId'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'get_video',
    description:
      'Fetch curated, approved Watch It Instead YouTube walkthrough videos for the student active semester.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Concept or chapter keyword.' },
        subjectId: { type: ['string', 'null'], description: 'Optional subject UUID filter.' },
      },
      required: ['query', 'subjectId'],
      additionalProperties: false,
    },
  },
];

export const CAPABILITY_OPENAI_TOOLS: OpenAI.Responses.FunctionTool[] = [
  ...GUIDE_OPENAI_TOOLS,
  ...STAGE5_CAPABILITY_TOOLS,
];

export const ALLOWLISTED_CAPABILITY_NAMES = new Set(
  CAPABILITY_OPENAI_TOOLS.map((tool) => tool.name),
);

export const LOCKIE_CAPABILITY_REGISTRY: CapabilityDescriptor[] = CAPABILITY_OPENAI_TOOLS.map(
  (toolSchema) => ({
    name: toolSchema.name,
    description: toolSchema.description ?? '',
    toolSchema,
    requiresEntitlement:
      toolSchema.name === 'update_plan' ? 'guide_replan' : undefined,
  }),
);

/**
 * Unified, allowlisted capability executor used by both Guide Lockie agent and site-wide Lockie assistant.
 * Validates allowlist, semester scoping, entitlement (when required), and logs sanitized telemetry.
 */
export async function executeRegisteredCapability(
  capabilityName: string,
  rawArgs: Record<string, unknown>,
  ctx: GuideToolRuntimeContext,
): Promise<Record<string, unknown>> {
  if (!ALLOWLISTED_CAPABILITY_NAMES.has(capabilityName)) {
    return { ok: false, error: 'Capability is not allowlisted.' };
  }
  if (!ctx.studentId) {
    return { ok: false, error: 'Authenticated student context required.' };
  }

  const descriptor = LOCKIE_CAPABILITY_REGISTRY.find((c) => c.name === capabilityName);
  if (descriptor?.requiresEntitlement) {
    const ent = await checkEntitlement(ctx.db, ctx.studentId, descriptor.requiresEntitlement);
    if (!ent.allowed) {
      return { ok: false, error: ent.reason || 'Capability requires active entitlement.' };
    }
  }

  // Verify subject scope when subjectId argument is present
  const requestedSubjectId =
    typeof rawArgs.subjectId === 'string' && rawArgs.subjectId.trim()
      ? rawArgs.subjectId.trim()
      : null;
  if (requestedSubjectId) {
    const effectiveSem = await getEffectiveStudentSemester(ctx.db, {
      id: ctx.studentId,
      semester: ctx.semester,
    });
    if (
      effectiveSem.allowedSubjectIds.size > 0 &&
      !effectiveSem.allowedSubjectIds.has(requestedSubjectId)
    ) {
      return { ok: false, error: 'Subject is outside your active academic semester.' };
    }
  }

  let result: Record<string, unknown>;
  if (capabilityName === 'get_memory_trick') {
    const query = typeof rawArgs.query === 'string' ? rawArgs.query.trim().slice(0, 120) : '';
    const res = await listApprovedMemoryAidsForStudent(
      ctx.db,
      { id: ctx.studentId, semester: ctx.semester },
      { subjectId: requestedSubjectId, query, limit: 5 },
    );
    result = {
      ok: true,
      count: res.items.length,
      aids: res.items.map((a) => ({
        id: a.id,
        title: a.title,
        aidType: a.aid_type,
        mnemonic: a.mnemonic,
        explanation: a.explanation,
        formulaCue: a.formula_cue,
        subjectCode: a.subject_code,
        href: `/memory-lab?subject=${encodeURIComponent(a.subject_id)}`,
      })),
    };
  } else if (capabilityName === 'get_video') {
    const query = typeof rawArgs.query === 'string' ? rawArgs.query.trim().slice(0, 120) : '';
    const res = await listApprovedVideosForStudent(
      ctx.db,
      { id: ctx.studentId, semester: ctx.semester },
      { subjectId: requestedSubjectId, query, limit: 5 },
    );
    result = {
      ok: true,
      count: res.items.length,
      videos: res.items.map((v) => ({
        id: v.id,
        title: v.title,
        youtubeUrl: v.youtube_url,
        channelTitle: v.channel_title,
        durationLabel: v.duration_label,
        whyItHelps: v.why_it_helps,
        subjectCode: v.subject_code,
        href: `/watch?subject=${encodeURIComponent(v.subject_id)}`,
      })),
    };
  } else {
    result = await executeGuideTool(capabilityName, rawArgs, ctx);
  }

  await logActivity(ctx.db, {
    userId: ctx.studentId,
    feature: 'guide_mode',
    action: `capability:${capabilityName}`,
    status: result.ok === false ? 'failed' : 'completed',
    summary: `Executed ${capabilityName}`.slice(0, 120),
    metadata: { ok: Boolean(result.ok), subjectScoped: Boolean(requestedSubjectId) },
  });

  return result;
}

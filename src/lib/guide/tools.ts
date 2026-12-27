import 'server-only';
import { boardNotes } from '@/lib/tutor/board-notes';
import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type OpenAI from 'openai';
import { canPreview } from '@/lib/learning/policy.mjs';
import { logActivity } from '@/lib/learning/activity-log';
import { readApprovedSubjectGraph } from './topic-graph';
import { ensureOrReadStudentPlan, readNearestExamForSubject, runStudentReplan } from './plans-server';
import { checkEntitlement, consumeEntitlement } from './entitlements-server';
import { istDateKey } from './entitlements.mjs';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';

export const GUIDE_OPENAI_TOOLS: OpenAI.Responses.FunctionTool[] = [
  {
    type: 'function',
    name: 'get_syllabus',
    description: 'Fetch approved published subjects, approved topic hierarchy, and published syllabus details for the signed-in student.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        subjectId: { type: ['string', 'null'], description: 'Optional subject UUID filter.' },
      },
      required: ['subjectId'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'get_exam_calendar',
    description: 'Fetch real published upcoming exam dates and days remaining in Asia/Kolkata.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        subjectId: { type: ['string', 'null'], description: 'Optional subject UUID.' },
      },
      required: ['subjectId'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'get_progress',
    description: 'Fetch the signed-in student progress, mastery scores, exam readiness percentage, and today missions.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        subjectId: { type: ['string', 'null'], description: 'Optional subject UUID.' },
      },
      required: ['subjectId'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'search_materials',
    description: 'Search indexed published LOCKD.IN course notes and slides accessible to this student. Always call this before explaining course concepts.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Concise topic or concept search query (2-120 chars).' },
        subjectId: { type: ['string', 'null'], description: 'Optional subject UUID.' },
      },
      required: ['query', 'subjectId'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'create_plan',
    description: 'Create or load a deterministic study roadmap for a published subject with approved topics.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        subjectId: { type: 'string', description: 'Subject UUID.' },
        availableHoursPerDay: { type: ['number', 'null'], description: 'Preferred daily study hours (0.5-6).' },
      },
      required: ['subjectId', 'availableHoursPerDay'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'update_plan',
    description: 'Deterministically replan a student schedule while preserving completed work.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        subjectId: { type: 'string', description: 'Subject UUID.' },
        availableHoursPerDay: { type: ['number', 'null'], description: 'Updated daily hours if requested.' },
        force: { type: ['boolean', 'null'], description: 'Force recalculation even if no missed items.' },
      },
      required: ['subjectId', 'availableHoursPerDay', 'force'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'open_resource',
    description: 'Return an authorized deep link and citation metadata for a published course resource accessible to the student.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        resourceId: { type: 'string', description: 'Resource ID.' },
        pageNumber: { type: ['integer', 'null'], description: 'Optional target page/slide number.' },
      },
      required: ['resourceId', 'pageNumber'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'check_entitlement',
    description: 'Check real server-side entitlement and limits for a Guide Mode feature key.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        featureKey: { type: 'string', description: 'Feature key such as guide_chat or guide_mindmap_export.' },
      },
      required: ['featureKey'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'log_event',
    description: 'Record a brief sanitized telemetry milestone into activity_log.',
    strict: true,
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'Short action key, e.g. agent:mission_suggested.' },
        summary: { type: 'string', description: 'Short non-PII summary up to 100 chars.' },
      },
      required: ['action', 'summary'],
      additionalProperties: false,
    },
  },
];

export const ALLOWLISTED_GUIDE_TOOL_NAMES = new Set(GUIDE_OPENAI_TOOLS.map((t) => t.name));

export interface GuideToolRuntimeContext {
  db: SupabaseClient;
  studentId: string;
  semester: number;
  paid: boolean;
  authorizedResourceIds: Set<string>;
  authorizedResourceTitles: Map<string, string>;
}

export async function executeGuideTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: GuideToolRuntimeContext,
): Promise<Record<string, unknown>> {
  if (!ALLOWLISTED_GUIDE_TOOL_NAMES.has(toolName)) {
    return { ok: false, error: 'Tool not allowlisted.' };
  }

  switch (toolName) {
    case 'get_syllabus': {
      const subjectId = typeof rawArgs.subjectId === 'string' ? rawArgs.subjectId : null;
      const effectiveSem = await getEffectiveStudentSemester(ctx.db, { id: ctx.studentId, semester: ctx.semester });
      const { data: subjects } = await ctx.db
        .from('subjects')
        .select('id, name, code, slug, semester')
        .eq('status', 'published')
        .order('sort_order');

      const semSubjects = (subjects ?? []).filter((s) => effectiveSem.allowedSubjectIds.has(s.id));
      const targetSubjects = subjectId ? semSubjects.filter((s) => s.id === subjectId) : semSubjects;
      const chosenSubject = targetSubjects[0] ?? null;
      if (!chosenSubject) {
        return { ok: true, subjects: [], approvedTopics: [], syllabus: null };
      }

      const [graph, syllabusRes] = await Promise.all([
        readApprovedSubjectGraph(ctx.db, chosenSubject.id, ctx.studentId),
        ctx.db
          .from('syllabus_revisions')
          .select('id, title, exam_type, instructions')
          .eq('subject_id', chosenSubject.id)
          .eq('status', 'published')
          .limit(4),
      ]);

      return {
        ok: true,
        subjects: targetSubjects,
        approvedTopics: graph.topics.slice(0, 40).map((t) => ({
          id: t.id,
          name: t.name,
          level: t.level,
          importance: t.importance,
          examWeightage: t.exam_weightage,
          adminPin: t.admin_pin,
          pinNote: t.pin_note,
        })),
        syllabus: syllabusRes.data ?? [],
      };
    }

    case 'get_exam_calendar': {
      const subjectId = typeof rawArgs.subjectId === 'string' ? rawArgs.subjectId : null;
      const effectiveSem = await getEffectiveStudentSemester(ctx.db, { id: ctx.studentId, semester: ctx.semester });
      const todayKey = istDateKey();
      const { data: exams } = await ctx.db
        .from('exam_events')
        .select('id, name, semester, exam_type, start_date, start_time, end_date, featured')
        .eq('status', 'published')
        .eq('active', true)
        .eq('semester', effectiveSem.semesterNumber)
        .gte('start_date', todayKey)
        .order('start_date', { ascending: true })
        .limit(10);

      const nearest = await readNearestExamForSubject(ctx.db, effectiveSem.semesterNumber, subjectId);
      const daysRemaining = nearest?.start_date
        ? Math.max(
            0,
            Math.round(
              (Date.parse(`${nearest.start_date}T00:00:00Z`) -
                Date.parse(`${todayKey}T00:00:00Z`)) /
                86_400_000,
            ),
          )
        : null;

      return { ok: true, todayIst: todayKey, nearestExam: nearest, daysRemaining, upcomingExams: exams ?? [] };
    }

    case 'get_progress': {
      const subjectId = typeof rawArgs.subjectId === 'string' ? rawArgs.subjectId : null;
      const effectiveSem = await getEffectiveStudentSemester(ctx.db, { id: ctx.studentId, semester: ctx.semester });
      let chosenSubjectId =
        subjectId && effectiveSem.allowedSubjectIds.has(subjectId) ? subjectId : null;
      if (!chosenSubjectId && effectiveSem.allowedSubjectIds.size > 0) {
        const { data: sub } = await ctx.db
          .from('subjects')
          .select('id')
          .eq('status', 'published')
          .in('id', [...effectiveSem.allowedSubjectIds])
          .order('sort_order')
          .limit(1)
          .maybeSingle();
        chosenSubjectId = sub?.id ?? null;
      }
      if (!chosenSubjectId) return { ok: true, readiness: null, missions: [] };

      const state = await ensureOrReadStudentPlan(ctx.db, ctx.studentId, chosenSubjectId, effectiveSem.semesterNumber);
      return {
        ok: true,
        subjectId: chosenSubjectId,
        readiness: state.graph.readiness,
        missions: state.items.slice(0, 10).map((m) => ({
          id: m.id,
          topicId: m.topic_id,
          missionType: m.mission_type,
          title: m.title,
          scheduledDate: m.scheduled_date,
          estimatedMinutes: m.estimated_minutes,
          status: m.status,
        })),
      };
    }

    case 'search_materials': {
      const query = String(rawArgs.query || '').trim().slice(0, 120);
      const subjectId = typeof rawArgs.subjectId === 'string' ? rawArgs.subjectId : null;
      if (query.length < 2) return { ok: true, passages: [] };

      const effectiveSem = await getEffectiveStudentSemester(ctx.db, { id: ctx.studentId, semester: ctx.semester });
      if (effectiveSem.allowedSubjectIds.size === 0) {
        return { ok: true, passages: [] };
      }
      if (subjectId && !effectiveSem.allowedSubjectIds.has(subjectId)) {
        return { ok: true, passages: [], crossSemester: true };
      }

      let resQuery = ctx.db
        .from('resources')
        .select('id, subject_id, unit_id, title, category, file_kind, preview_enabled, requires_subscription, is_ai_enabled, status, active_version_id')
        .eq('status', 'published')
        .eq('is_ai_enabled', true)
        .neq('file_kind', 'link');

      if (subjectId) {
        resQuery = resQuery.eq('subject_id', subjectId);
      } else {
        resQuery = resQuery.in('subject_id', [...effectiveSem.allowedSubjectIds]);
      }
      const { data: resources } = await resQuery.limit(40);

      const allowed = (resources ?? []).filter((r) => canPreview(r, ctx.paid) && r.active_version_id);
      const versionIds = allowed.map((r) => r.active_version_id as string);
      const whiteboard = await boardNotes(ctx.db, { subjects: subjectId ? [subjectId] : [...effectiveSem.allowedSubjectIds] }, query, 2500);
      const taught = whiteboard.length ? { howYouTeachThisOnTheWhiteboard: whiteboard } : {};
      if (versionIds.length === 0) return { ok: true, passages: [], ...taught };

      const { data: passages } = await ctx.db.rpc('study_passages', {
        p_versions: versionIds.slice(0, 12),
        p_question: query,
        p_overview: false,
      });

      const byResource = new Map(allowed.map((r) => [r.id as string, r]));
      const results = [];
      for (const p of (passages ?? []).slice(0, 6) as Array<{
        resource_id: string;
        page_number: number;
        content: string;
      }>) {
        const res = byResource.get(p.resource_id);
        if (!res) continue;
        ctx.authorizedResourceIds.add(res.id);
        ctx.authorizedResourceTitles.set(res.id, res.title);
        results.push({
          resourceId: res.id,
          title: res.title,
          pageNumber: p.page_number,
          citationLabel: `${res.title}, p. ${p.page_number}`,
          excerpt: String(p.content || '').slice(0, 420),
        });
      }

      return { ok: true, passages: results, ...taught };
    }

    case 'create_plan': {
      const subjectId = typeof rawArgs.subjectId === 'string' ? rawArgs.subjectId : '';
      if (!subjectId) return { ok: false, error: 'Missing subjectId.' };
      const hours = typeof rawArgs.availableHoursPerDay === 'number' ? rawArgs.availableHoursPerDay : 2;
      const state = await ensureOrReadStudentPlan(ctx.db, ctx.studentId, subjectId, ctx.semester, hours);
      return {
        ok: true,
        planId: state.plan?.id ?? null,
        itemsCount: state.items.length,
        missions: state.items.slice(0, 6),
      };
    }

    case 'update_plan': {
      const subjectId = typeof rawArgs.subjectId === 'string' ? rawArgs.subjectId : '';
      if (!subjectId) return { ok: false, error: 'Missing subjectId.' };
      const ent = await consumeEntitlement(ctx.db, ctx.studentId, 'guide_replan', `tool:${randomUUID()}`);
      if (!ent.allowed) return { ok: false, error: ent.message || 'Replan limit reached.' };

      const hours = typeof rawArgs.availableHoursPerDay === 'number' ? rawArgs.availableHoursPerDay : undefined;
      const result = await runStudentReplan(ctx.db, ctx.studentId, subjectId, ctx.semester, {
        force: Boolean(rawArgs.force),
        availableHoursPerDay: hours,
      });
      return { ok: true, changed: result.changed, reason: result.reason, missions: result.items.slice(0, 6) };
    }

    case 'open_resource': {
      const resourceId = typeof rawArgs.resourceId === 'string' ? rawArgs.resourceId.trim() : '';
      const pageNumber = typeof rawArgs.pageNumber === 'number' ? rawArgs.pageNumber : null;
      if (!resourceId) return { ok: false, error: 'Missing resourceId.' };

      const { data: res } = await ctx.db
        .from('resources')
        .select('id, subject_id, unit_id, title, category, file_kind, preview_enabled, requires_subscription, status, subjects(slug)')
        .eq('id', resourceId)
        .eq('status', 'published')
        .maybeSingle();

      if (!res || !canPreview(res, ctx.paid)) {
        return { ok: false, error: 'Resource is unavailable or requires LOCKD+.' };
      }
      ctx.authorizedResourceIds.add(res.id);
      ctx.authorizedResourceTitles.set(res.id, res.title);
      const slug = (res.subjects as { slug?: string } | null)?.slug;
      const href = slug && res.unit_id ? `/subjects/${slug}/chapters/${res.unit_id}` : '/vault';
      return {
        ok: true,
        resourceId: res.id,
        title: res.title,
        fileKind: res.file_kind,
        pageNumber,
        href,
      };
    }

    case 'check_entitlement': {
      const featureKey = typeof rawArgs.featureKey === 'string' ? rawArgs.featureKey.trim() : 'guide_chat';
      const entitlement = await checkEntitlement(ctx.db, ctx.studentId, featureKey);
      return { ok: true, featureKey, entitlement };
    }

    case 'log_event': {
      const action = String(rawArgs.action || 'agent:event').replace(/[^a-zA-Z0-9:_-]/g, '_').slice(0, 60);
      const summary = String(rawArgs.summary || '').slice(0, 100);
      await logActivity(ctx.db, {
        userId: ctx.studentId,
        feature: 'guide_mode',
        action,
        status: 'completed',
        summary,
      });
      return { ok: true };
    }

    default:
      return { ok: false, error: 'Unhandled tool.' };
  }
}

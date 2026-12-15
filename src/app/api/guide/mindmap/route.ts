import { failure, json, LearningError } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { checkEntitlement } from '@/lib/guide/entitlements-server';
import { readApprovedSubjectGraph } from '@/lib/guide/topic-graph';

export async function GET(request: Request) {
  try {
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();

    const entitlement = await checkEntitlement(context.db, context.profile.id, 'guide_mindmap');
    if (!entitlement.allowed) return json({ error: entitlement.message, entitlement }, 403);

    const exportEntitlement = await checkEntitlement(context.db, context.profile.id, 'guide_mindmap_export');

    const url = new URL(request.url);
    let subjectId = url.searchParams.get('subjectId');
    if (!subjectId) {
      const { data: firstSub } = await context.db
        .from('subjects')
        .select('id')
        .eq('status', 'published')
        .order('sort_order')
        .limit(1)
        .maybeSingle();
      subjectId = firstSub?.id ?? null;
    }

    if (!subjectId) throw new LearningError(404, 'No published subjects found.');

    const graph = await readApprovedSubjectGraph(context.db, subjectId, context.profile.id);
    const focusId = graph.readiness.focusTopicId;

    const nodes = graph.topics.map((topic, index) => {
      const mastery = graph.masteryByTopic.get(topic.id);
      const completed = graph.completedTopicIds.has(topic.id);
      const score = mastery
        ? Number(mastery.mastery_score ?? 0)
        : completed
          ? 85
          : 0;
      const visualState =
        topic.id === focusId
          ? 'focus_now'
          : score >= 75
            ? 'strong'
            : score > 0 || mastery?.last_assessed_at
              ? 'shaky'
              : 'untouched';

      return {
        id: topic.id,
        title: topic.name,
        description: topic.description,
        level: topic.level,
        parentTopicId: topic.parent_topic_id,
        unitId: topic.unit_id,
        importance: topic.importance,
        examWeightage: Number(topic.exam_weightage ?? 1),
        adminPin: topic.admin_pin,
        pinNote: topic.pin_note,
        sortOrder: topic.sort_order ?? index,
        masteryScore: score,
        visualState,
        resources: (graph.resourcesByTopic.get(topic.id) ?? []).map((r) => ({
          resourceId: r.resource_id,
          title: r.title || 'Course resource',
          fileKind: r.file_kind || 'pdf',
          pageStart: r.page_start,
          pageEnd: r.page_end,
          relationshipType: r.relationship_type,
        })),
        questionCount: graph.questionCountByTopic.get(topic.id) ?? 0,
      };
    });

    const edges = [
      ...graph.prerequisites.map((p) => ({
        id: `prereq:${p.prerequisite_topic_id}->${p.topic_id}`,
        source: p.prerequisite_topic_id,
        target: p.topic_id,
        kind: 'prerequisite',
      })),
      ...graph.topics
        .filter((t) => Boolean(t.parent_topic_id))
        .map((t) => ({
          id: `parent:${t.parent_topic_id}->${t.id}`,
          source: t.parent_topic_id as string,
          target: t.id,
          kind: 'hierarchy',
        })),
    ];

    return json({
      subjectId,
      nodes,
      edges,
      readiness: graph.readiness,
      exportAllowed: exportEntitlement.allowed,
      exportEntitlement,
      studentWatermark: `${context.profile.full_name || context.profile.nickname || 'Student'} · tapmi-lockd.in`,
    });
  } catch (error) {
    return failure(error);
  }
}

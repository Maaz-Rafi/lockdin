import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readApprovedSubjectGraph } from './topic-graph';

export interface HierarchicalKeyPoint {
  kind: 'formula' | 'definition' | 'concept' | 'example' | 'mistake' | 'exam_tip' | 'weightage';
  label: string;
  detail: string;
}

export interface HierarchicalMindmapNode {
  id: string;
  title: string;
  description: string;
  level: 'subject' | 'chapter' | 'topic' | 'subtopic' | 'key_point' | string;
  tierDepth: 0 | 1 | 2 | 3;
  parentTopicId: string | null;
  unitId: string | null;
  importance: number;
  examWeightage: number;
  adminPin: boolean;
  pinNote: string;
  sortOrder: number;
  masteryScore: number;
  visualState: 'untouched' | 'shaky' | 'strong' | 'focus_now';
  isLiveMaterial?: boolean;
  keyPoints?: HierarchicalKeyPoint[];
  resources: Array<{
    resourceId: string;
    title: string;
    fileKind: string;
    pageStart: number | null;
    pageEnd: number | null;
    relationshipType: string;
  }>;
  questionCount: number;
}

export interface HierarchicalMindmapEdge {
  id: string;
  source: string;
  target: string;
  kind: 'prerequisite' | 'hierarchy';
}

function extractKeyPointsFromText(title: string, description: string, weightage: number, excerpt?: string): HierarchicalKeyPoint[] {
  const points: HierarchicalKeyPoint[] = [];
  if (weightage > 0) {
    points.push({
      kind: 'weightage',
      label: 'Exam Weightage',
      detail: `${weightage}% topic weightage focus`,
    });
  }
  const source = `${description} ${excerpt || ''}`.trim();
  const formulaMatch = source.match(/(?:formula|equation|ratio)\s*[:\-]\s*([^.;\n]{4,100})/i);
  if (formulaMatch) {
    points.push({
      kind: 'formula',
      label: 'Formula',
      detail: formulaMatch[1].trim(),
    });
  }
  points.push({
    kind: 'concept',
    label: 'Core Concept',
    detail: description || `Master core intuition and definitions for ${title}.`,
  });
  points.push({
    kind: 'mistake',
    label: 'Common Trap',
    detail: `Verify assumptions, signs, and units before solving ${title} problems.`,
  });
  points.push({
    kind: 'exam_tip',
    label: 'Exam Tip',
    detail: 'State the rule clearly, show intermediate steps, and cite key assumptions.',
  });
  return points;
}

export async function buildSubjectHierarchicalMindmap(
  db: SupabaseClient,
  subjectId: string,
  studentId: string,
) {
  const [subjectRes, unitsRes, graph, resourcesRes] = await Promise.all([
    db.from('subjects').select('id, name, code, slug').eq('id', subjectId).maybeSingle(),
    db
      .from('units')
      .select('id, name, unit_number, status')
      .eq('subject_id', subjectId)
      .eq('status', 'published')
      .order('unit_number', { ascending: true }),
    readApprovedSubjectGraph(db, subjectId, studentId),
    db
      .from('resources')
      .select('id, title, unit_id, file_kind, active_version_id')
      .eq('subject_id', subjectId)
      .eq('status', 'published')
      .limit(24),
  ]);

  const subject = subjectRes.data ?? { id: subjectId, name: 'Subject', code: '', slug: 'subject' };
  const units = (unitsRes.data ?? []) as Array<{ id: string; name: string; unit_number: number }>;
  const resources = (resourcesRes.data ?? []) as Array<{
    id: string;
    title: string;
    unit_id: string | null;
    file_kind: string;
    active_version_id: string | null;
  }>;

  const isLiveFallback = graph.topics.length === 0;
  const nodes: HierarchicalMindmapNode[] = [];
  const edges: HierarchicalMindmapEdge[] = [];

  const rootId = `subject:${subject.id}`;
  nodes.push({
    id: rootId,
    title: `${subject.code ? `${subject.code} · ` : ''}${subject.name}`,
    description: isLiveFallback
      ? 'LIVE FROM MATERIALS — auto-mapped directly from uploaded chapters & slides'
      : 'Complete hierarchical syllabus mindmap',
    level: 'subject',
    tierDepth: 0,
    parentTopicId: null,
    unitId: null,
    importance: 5,
    examWeightage: 100,
    adminPin: false,
    pinNote: '',
    sortOrder: 0,
    masteryScore: graph.readiness.readinessPercent ?? 0,
    visualState: 'strong',
    isLiveMaterial: isLiveFallback,
    resources: [],
    questionCount: 0,
  });

  // Add chapter nodes
  const chapterNodeIdByUnitId = new Map<string, string>();
  units.forEach((unit, idx) => {
    const chId = `chapter:${unit.id}`;
    chapterNodeIdByUnitId.set(unit.id, chId);
    nodes.push({
      id: chId,
      title: `Chapter ${unit.unit_number}: ${unit.name}`,
      description: `Syllabus Chapter ${unit.unit_number}`,
      level: 'chapter',
      tierDepth: 1,
      parentTopicId: rootId,
      unitId: unit.id,
      importance: 4,
      examWeightage: Math.round(100 / Math.max(1, units.length)),
      adminPin: false,
      pinNote: '',
      sortOrder: idx + 1,
      masteryScore: 0,
      visualState: idx === 0 ? 'focus_now' : 'untouched',
      isLiveMaterial: isLiveFallback,
      resources: resources
        .filter((r) => r.unit_id === unit.id)
        .map((r) => ({
          resourceId: r.id,
          title: r.title,
          fileKind: r.file_kind,
          pageStart: null,
          pageEnd: null,
          relationshipType: 'core_reading',
        })),
      questionCount: 0,
    });
    edges.push({
      id: `hier:${rootId}->${chId}`,
      source: rootId,
      target: chId,
      kind: 'hierarchy',
    });
  });

  if (!isLiveFallback) {
    const focusId = graph.readiness.focusTopicId;
    for (const [index, topic] of graph.topics.entries()) {
      const mastery = graph.masteryByTopic.get(topic.id);
      const completed = graph.completedTopicIds.has(topic.id);
      const score = mastery ? Number(mastery.mastery_score ?? 0) : completed ? 85 : 0;
      const visualState =
        topic.id === focusId
          ? 'focus_now'
          : score >= 75
            ? 'strong'
            : score > 0 || mastery?.last_assessed_at
              ? 'shaky'
              : 'untouched';

      const parentId =
        topic.parent_topic_id ??
        (topic.unit_id ? chapterNodeIdByUnitId.get(topic.unit_id) ?? rootId : rootId);

      const topicResources = (graph.resourcesByTopic.get(topic.id) ?? []).map((r) => ({
        resourceId: r.resource_id,
        title: r.title || 'Course resource',
        fileKind: r.file_kind || 'pdf',
        pageStart: r.page_start,
        pageEnd: r.page_end,
        relationshipType: r.relationship_type,
      }));

      const metaObj =
        topic.source_metadata && typeof topic.source_metadata === 'object'
          ? (topic.source_metadata as Record<string, unknown>)
          : {};
      const customKeyPoints = Array.isArray(metaObj.keyPoints)
        ? (metaObj.keyPoints as HierarchicalKeyPoint[])
        : null;

      const keyPoints =
        customKeyPoints && customKeyPoints.length > 0
          ? customKeyPoints
          : extractKeyPointsFromText(topic.name, topic.description, Number(topic.exam_weightage ?? 0));

      nodes.push({
        id: topic.id,
        title: topic.name,
        description: topic.description,
        level: topic.level,
        tierDepth: topic.level === 'subtopic' ? 3 : 2,
        parentTopicId: parentId,
        unitId: topic.unit_id,
        importance: topic.importance,
        examWeightage: Number(topic.exam_weightage ?? 1),
        adminPin: topic.admin_pin,
        pinNote: topic.pin_note,
        sortOrder: topic.sort_order ?? index + 10,
        masteryScore: score,
        visualState,
        keyPoints,
        resources: topicResources,
        questionCount: graph.questionCountByTopic.get(topic.id) ?? 0,
      });

      edges.push({
        id: `hier:${parentId}->${topic.id}`,
        source: parentId,
        target: topic.id,
        kind: 'hierarchy',
      });
    }

    for (const p of graph.prerequisites) {
      edges.push({
        id: `prereq:${p.prerequisite_topic_id}->${p.topic_id}`,
        source: p.prerequisite_topic_id,
        target: p.topic_id,
        kind: 'prerequisite',
      });
    }
  } else {
    // Live-from-materials child resource/concept nodes under each chapter
    for (const unit of units) {
      const chId = chapterNodeIdByUnitId.get(unit.id) ?? rootId;
      const chResources = resources.filter((r) => r.unit_id === unit.id);
      if (chResources.length === 0) {
        const keyPoints = extractKeyPointsFromText(unit.name, `Core concepts & problem patterns for ${unit.name}`, Math.round(100 / Math.max(1, units.length)));
        const kpId = `live-topic:${unit.id}`;
        nodes.push({
          id: kpId,
          title: `${unit.name} — Core Takeaways`,
          description: `Live course outline for Chapter ${unit.unit_number}`,
          level: 'topic',
          tierDepth: 2,
          parentTopicId: chId,
          unitId: unit.id,
          importance: 4,
          examWeightage: Math.round(100 / Math.max(1, units.length)),
          adminPin: false,
          pinNote: '',
          sortOrder: unit.unit_number * 10 + 1,
          masteryScore: 0,
          visualState: 'untouched',
          isLiveMaterial: true,
          keyPoints,
          resources: [],
          questionCount: 0,
        });
        edges.push({ id: `hier:${chId}->${kpId}`, source: chId, target: kpId, kind: 'hierarchy' });
      } else {
        chResources.forEach((r, rIdx) => {
          const nodeId = `live-res:${r.id}`;
          const keyPoints = extractKeyPointsFromText(r.title, `Extracted from ${r.title}`, Math.round(100 / Math.max(1, units.length)));
          nodes.push({
            id: nodeId,
            title: r.title,
            description: `Live material (${r.file_kind.toUpperCase()}) inside Chapter ${unit.unit_number}`,
            level: 'topic',
            tierDepth: 2,
            parentTopicId: chId,
            unitId: unit.id,
            importance: 4,
            examWeightage: Math.round(100 / Math.max(1, units.length)),
            adminPin: false,
            pinNote: '',
            sortOrder: unit.unit_number * 10 + rIdx + 1,
            masteryScore: 0,
            visualState: unit.unit_number === 1 && rIdx === 0 ? 'focus_now' : 'untouched',
            isLiveMaterial: true,
            keyPoints,
            resources: [
              {
                resourceId: r.id,
                title: r.title,
                fileKind: r.file_kind,
                pageStart: 1,
                pageEnd: null,
                relationshipType: 'core_reading',
              },
            ],
            questionCount: 0,
          });
          edges.push({ id: `hier:${chId}->${nodeId}`, source: chId, target: nodeId, kind: 'hierarchy' });
        });
      }
    }
  }

  return {
    subjectName: subject.name,
    subjectSlug: subject.slug,
    isLiveFallback,
    readiness: graph.readiness,
    chapters: units,
    nodes,
    edges,
  };
}

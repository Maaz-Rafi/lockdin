import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { computeExamReadiness } from './planner.mjs';

export interface GuideTopicRow {
  id: string;
  subject_id: string | null;
  unit_id: string | null;
  parent_topic_id: string | null;
  level: 'unit' | 'chapter' | 'topic' | 'subtopic';
  name: string;
  description: string;
  importance: number;
  exam_weightage: number;
  admin_pin: boolean;
  pin_note: string;
  status: 'draft' | 'approved' | 'published' | 'archived';
  sort_order: number;
  chapter_coverage?: boolean;
  ai_generated?: boolean;
  source_metadata?: Record<string, unknown>;
}

export interface TopicResourceLink {
  id: string;
  topic_id: string;
  resource_id: string;
  page_start: number | null;
  page_end: number | null;
  relationship_type: string;
  status: string;
  evidence_excerpt: string;
  title?: string;
  file_kind?: string;
}

/**
 * Returns ONLY approved/published topics and approved resource/question associations for student consumption.
 */
export async function readApprovedSubjectGraph(
  db: SupabaseClient,
  subjectId: string,
  studentId: string,
) {
  const { data: unitRows } = await db
    .from('units')
    .select('id, name, unit_number, status')
    .eq('subject_id', subjectId)
    .eq('status', 'published');
  const publishedUnitIds = (unitRows ?? []).map((u) => u.id as string);

  const topicSelect =
    'id, subject_id, unit_id, parent_topic_id, level, name, description, importance, exam_weightage, admin_pin, pin_note, status, sort_order, chapter_coverage';

  const [directRes, byUnitRes] = await Promise.all([
    db
      .from('topics')
      .select(topicSelect)
      .eq('subject_id', subjectId)
      .in('status', ['approved', 'published'])
      .order('sort_order'),
    publishedUnitIds.length > 0
      ? db
          .from('topics')
          .select(topicSelect)
          .in('unit_id', publishedUnitIds)
          .in('status', ['approved', 'published'])
          .order('sort_order')
      : Promise.resolve({ data: [], error: null }),
  ]);

  const byId = new Map<string, GuideTopicRow>();
  for (const row of [...(directRes.data ?? []), ...(byUnitRes.data ?? [])]) {
    const t = row as GuideTopicRow;
    if (!t.subject_id) t.subject_id = subjectId;
    byId.set(t.id, t);
  }
  const topics = [...byId.values()].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const topicIds = topics.map((t) => t.id);

  if (topicIds.length === 0) {
    return {
      topics: [],
      prerequisites: [],
      resourcesByTopic: new Map<string, TopicResourceLink[]>(),
      questionCountByTopic: new Map<string, number>(),
      masteryByTopic: new Map(),
      completedTopicIds: new Set<string>(),
      readiness: computeExamReadiness([], new Map(), new Set()),
    };
  }

  const [prereqRes, resLinkRes, qLinkRes, masteryRes, progressRes] = await Promise.all([
    db
      .from('topic_prerequisites')
      .select('topic_id, prerequisite_topic_id')
      .in('topic_id', topicIds),
    db
      .from('topic_resources')
      .select('id, topic_id, resource_id, page_start, page_end, relationship_type, status, evidence_excerpt, resources!inner(id, title, file_kind, status)')
      .in('topic_id', topicIds)
      .eq('status', 'approved')
      .eq('resources.status', 'published'),
    db
      .from('topic_questions')
      .select('topic_id, question_id, status')
      .in('topic_id', topicIds)
      .eq('status', 'approved'),
    db
      .from('topic_mastery')
      .select('topic_id, mastery_score, mastery_level, confidence, last_assessed_at')
      .eq('user_id', studentId)
      .in('topic_id', topicIds),
    db
      .from('student_topic_progress')
      .select('topic_id, completed')
      .eq('student_id', studentId)
      .eq('completed', true)
      .in('topic_id', topicIds),
  ]);

  const resourcesByTopic = new Map<string, TopicResourceLink[]>();
  for (const row of resLinkRes.data ?? []) {
    const r = row as unknown as TopicResourceLink & {
      resources?: { title?: string; file_kind?: string };
    };
    const list = resourcesByTopic.get(r.topic_id) ?? [];
    list.push({
      id: r.id,
      topic_id: r.topic_id,
      resource_id: r.resource_id,
      page_start: r.page_start,
      page_end: r.page_end,
      relationship_type: r.relationship_type,
      status: r.status,
      evidence_excerpt: r.evidence_excerpt,
      title: r.resources?.title,
      file_kind: r.resources?.file_kind,
    });
    resourcesByTopic.set(r.topic_id, list);
  }

  const questionCountByTopic = new Map<string, number>();
  for (const row of qLinkRes.data ?? []) {
    const tid = (row as { topic_id: string }).topic_id;
    questionCountByTopic.set(tid, (questionCountByTopic.get(tid) ?? 0) + 1);
  }

  const masteryByTopic = new Map<
    string,
    { topic_id: string; mastery_score: number; mastery_level: string; confidence: number; last_assessed_at: string | null }
  >();
  for (const row of masteryRes.data ?? []) {
    const m = row as { topic_id: string; mastery_score: number; mastery_level: string; confidence: number; last_assessed_at: string | null };
    masteryByTopic.set(m.topic_id, m);
  }

  const completedTopicIds = new Set<string>(
    (progressRes.data ?? []).map((row) => (row as { topic_id: string }).topic_id),
  );

  const readiness = computeExamReadiness(topics, masteryByTopic, completedTopicIds);

  return {
    topics,
    prerequisites: (prereqRes.data ?? []) as Array<{ topic_id: string; prerequisite_topic_id: string }>,
    resourcesByTopic,
    questionCountByTopic,
    masteryByTopic,
    completedTopicIds,
    readiness,
  };
}

/**
 * Generates or updates DRAFT topic-graph proposals using existing units, topics,
 * document_chunks, and battle_bank questions. Never auto-publishes drafts.
 */
export async function buildDraftTopicGraphProposal(
  db: SupabaseClient,
  subjectId: string,
  requestedBy: string,
) {
  const [unitsRes, existingTopicsRes, resourcesRes, chunksRes, bankRes, syllabusRes] = await Promise.all([
    db.from('units').select('id, name, unit_number, description, sort_order').eq('subject_id', subjectId).order('sort_order'),
    db.from('topics').select('id, unit_id, name, status, chapter_coverage').eq('subject_id', subjectId),
    db.from('resources').select('id, unit_id, title, active_version_id, status').eq('subject_id', subjectId).eq('status', 'published'),
    db
      .from('document_chunks')
      .select('resource_id, page_number, content, resources!inner(subject_id)')
      .eq('resources.subject_id', subjectId)
      .limit(250),
    db
      .from('battle_bank')
      .select('id, chapter_id, topic_id, question, status')
      .eq('subject_id', subjectId)
      .in('status', ['approved', 'draft'])
      .limit(200),
    db
      .from('syllabus_revisions')
      .select('id')
      .eq('subject_id', subjectId)
      .eq('status', 'published')
      .maybeSingle(),
  ]);

  const units = unitsRes.data ?? [];
  const existingTopics = existingTopicsRes.data ?? [];
  const existingByUnit = new Set(existingTopics.map((t) => `${t.unit_id}:${String(t.name).toLowerCase()}`));

  let topicsDrafted = 0;
  let resourcesLinked = 0;
  let questionsLinked = 0;

  const syllabusVersionId = syllabusRes.data?.id ?? null;

  // 1. Draft missing unit/chapter-level topics safely in status='draft'
  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i] as { id: string; name: string; description?: string; sort_order?: number };
    const key = `${unit.id}:${unit.name.toLowerCase()}`;
    if (!existingByUnit.has(key)) {
      const { error } = await db.from('topics').insert({
        subject_id: subjectId,
        unit_id: unit.id,
        level: 'chapter',
        name: unit.name,
        description: unit.description || '',
        importance: 3,
        exam_weightage: Number((100 / Math.max(1, units.length)).toFixed(2)),
        status: 'draft',
        sort_order: unit.sort_order ?? i + 1,
        syllabus_version: syllabusVersionId,
        ai_generated: true,
        source_metadata: { proposalSource: 'unit_sync', generatedBy: requestedBy },
      });
      if (!error) topicsDrafted += 1;
    }
  }

  // Re-fetch topics and existing links under subject so resource & question tagging links cleanly
  const { data: subjectTopics } = await db
    .from('topics')
    .select('id, unit_id, name')
    .eq('subject_id', subjectId);
  const allTopics = subjectTopics ?? [];
  const topicIdsForSubject = allTopics.map((t) => t.id as string);
  const { data: existingLinks } = topicIdsForSubject.length
    ? await db
        .from('topic_resources')
        .select('topic_id, resource_id, page_start')
        .in('topic_id', topicIdsForSubject)
    : { data: [] };
  const existingLinkKeys = new Set(
    (existingLinks ?? []).map((r) => `${r.topic_id}:${r.resource_id}:${r.page_start ?? 0}`),
  );

  // 2. Propose draft topic_resources using unit match + chunk keyword evidence
  const chunks = (chunksRes.data ?? []) as Array<{ resource_id: string; page_number: number; content: string }>;
  const resources = (resourcesRes.data ?? []) as Array<{ id: string; unit_id: string | null; title: string }>;

  for (const topic of allTopics) {
    const words = String(topic.name)
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 5);

    for (const res of resources) {
      if (res.unit_id && topic.unit_id && res.unit_id !== topic.unit_id) {
        continue; // Never cross-link another chapter's slides
      }
      const matchingUnit = res.unit_id && topic.unit_id && res.unit_id === topic.unit_id;
      const resourceChunks = chunks.filter((c) => c.resource_id === res.id);
      const hitChunks = resourceChunks.filter((c) => {
        const lower = c.content.toLowerCase();
        return words.length > 0 && words.filter((w) => lower.includes(w)).length >= (matchingUnit ? 1 : 2);
      });

      if (!matchingUnit && hitChunks.length === 0) continue;

      const pages = hitChunks.map((c) => c.page_number).filter((p) => Number.isFinite(p));
      const pageStart = pages.length ? Math.min(...pages) : null;
      const pageEnd = pages.length ? Math.max(...pages) : null;
      const linkKey = `${topic.id}:${res.id}:${pageStart ?? 0}`;
      if (existingLinkKeys.has(linkKey)) continue;
      const excerpt = (hitChunks[0]?.content ?? '').slice(0, 180);

      const { error } = await db.from('topic_resources').insert({
        topic_id: topic.id,
        resource_id: res.id,
        page_start: pageStart,
        page_end: pageEnd,
        relationship_type: 'primary_reading',
        status: 'draft',
        confidence: hitChunks.length > 0 ? 0.85 : 0.65,
        evidence_excerpt: excerpt,
      });
      if (!error) {
        existingLinkKeys.add(linkKey);
        resourcesLinked += 1;
      }
    }

    // 3. Propose draft topic_questions matching battle_bank rows (never across different chapters!)
    for (const q of (bankRes.data ?? []) as Array<{ id: string; chapter_id: string | null; topic_id: string | null; question: string }>) {
      if (q.chapter_id && topic.unit_id && q.chapter_id !== topic.unit_id) {
        continue;
      }
      const matchDirect = q.topic_id === topic.id || (q.chapter_id && q.chapter_id === topic.unit_id);
      const matchText =
        !q.chapter_id &&
        words.length >= 2 &&
        words.filter((w) => q.question.toLowerCase().includes(w)).length >= 2;
      if (!matchDirect && !matchText) continue;

      const { error } = await db.from('topic_questions').upsert(
        {
          topic_id: topic.id,
          question_id: q.id,
          relationship_type: 'practice',
          status: 'draft',
        },
        { onConflict: 'topic_id,question_id', ignoreDuplicates: true },
      );
      if (!error) questionsLinked += 1;
    }
  }

  return { topicsDrafted, resourcesLinked, questionsLinked };
}

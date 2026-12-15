import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { buildDraftTopicGraphProposal } from '@/lib/guide/topic-graph';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');

    const { data: subjects } = await db
      .from('subjects')
      .select('id, name, code, semester, status')
      .order('sort_order');

    const activeSubjectId = subjectId || subjects?.[0]?.id || null;
    if (!activeSubjectId) {
      return json({ subjects: [], subjectId: null, topics: [], prerequisites: [], resources: [], questions: [], jobs: [] });
    }

    const [topicsRes, jobsRes] = await Promise.all([
      db
        .from('topics')
        .select('id, subject_id, unit_id, parent_topic_id, level, name, description, importance, exam_weightage, admin_pin, pin_note, pin_actor, status, sort_order, ai_generated, source_metadata')
        .eq('subject_id', activeSubjectId)
        .neq('status', 'archived')
        .order('sort_order'),
      db
        .from('topic_graph_jobs')
        .select('*')
        .eq('subject_id', activeSubjectId)
        .order('created_at', { ascending: false })
        .limit(8),
    ]);

    const topicIds = (topicsRes.data ?? []).map((t) => t.id as string);
    const [prereqRes, resRes, qRes] = topicIds.length
      ? await Promise.all([
          db.from('topic_prerequisites').select('*').in('topic_id', topicIds),
          db
            .from('topic_resources')
            .select('id, topic_id, resource_id, page_start, page_end, relationship_type, status, confidence, evidence_excerpt, resources(id, title, file_kind)')
            .in('topic_id', topicIds),
          db
            .from('topic_questions')
            .select('id, topic_id, question_id, relationship_type, status, battle_bank(id, question, difficulty)')
            .in('topic_id', topicIds),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }];

    return json({
      subjects: subjects ?? [],
      subjectId: activeSubjectId,
      topics: topicsRes.data ?? [],
      prerequisites: prereqRes.data ?? [],
      resources: resRes.data ?? [],
      questions: qRes.data ?? [],
      jobs: jobsRes.data ?? [],
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 8192)) as Record<string, unknown>;
    const action = typeof input.action === 'string' ? input.action : '';

    if (action === 'generate-draft') {
      const subjectId = typeof input.subjectId === 'string' ? input.subjectId : '';
      if (!subjectId) throw new LearningError(400, 'Select a subject first.');

      // Queue job record + run immediate bounded metadata/chunk association in draft-only status
      const { data: job } = await db
        .from('topic_graph_jobs')
        .insert({ subject_id: subjectId, status: 'running', requested_by: actor })
        .select('id')
        .single();

      const counts = await buildDraftTopicGraphProposal(db, subjectId, actor);
      if (job?.id) {
        await db
          .from('topic_graph_jobs')
          .update({
            status: 'completed',
            topics_drafted: counts.topicsDrafted,
            resources_linked: counts.resourcesLinked,
            questions_linked: counts.questionsLinked,
            completed_at: new Date().toISOString(),
          })
          .eq('id', job.id);
      }

      await audit(db, actor, 'guide:graph_generate_draft', 'subjects', subjectId);
      return json({ success: true, ...counts });
    }

    if (action === 'create-topic') {
      const subjectId = typeof input.subjectId === 'string' ? input.subjectId : '';
      const name = typeof input.name === 'string' ? input.name.trim().slice(0, 200) : '';
      if (!subjectId || !name) throw new LearningError(400, 'Subject and topic name are required.');

      const { data, error } = await db
        .from('topics')
        .insert({
          subject_id: subjectId,
          parent_topic_id: typeof input.parent_topic_id === 'string' && input.parent_topic_id ? input.parent_topic_id : null,
          level: ['unit', 'chapter', 'topic', 'subtopic'].includes(String(input.level))
            ? String(input.level)
            : 'topic',
          name,
          description: typeof input.description === 'string' ? input.description.slice(0, 500) : '',
          importance: Math.min(5, Math.max(1, Math.round(Number(input.importance ?? 3)))),
          exam_weightage: Math.min(100, Math.max(0, Number(input.exam_weightage ?? 5))),
          admin_pin: Boolean(input.admin_pin),
          pin_note: typeof input.pin_note === 'string' ? input.pin_note.slice(0, 200) : '',
          pin_actor: input.admin_pin ? actor : null,
          pinned_at: input.admin_pin ? new Date().toISOString() : null,
          status: 'draft',
          sort_order: Math.max(0, Math.round(Number(input.sort_order ?? 10))),
        })
        .select('*')
        .single();

      if (error || !data) throw new LearningError(503, 'Could not create topic.');
      await audit(db, actor, 'guide:topic_create', 'topics', data.id);
      return json({ topic: data });
    }

    if (action === 'update-topic') {
      const topicId = typeof input.topicId === 'string' ? input.topicId : '';
      if (!topicId) throw new LearningError(400, 'Missing topicId.');
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof input.name === 'string' && input.name.trim()) patch.name = input.name.trim().slice(0, 200);
      if (typeof input.description === 'string') patch.description = input.description.slice(0, 500);
      if (typeof input.importance === 'number') patch.importance = Math.min(5, Math.max(1, Math.round(input.importance)));
      if (typeof input.exam_weightage === 'number') patch.exam_weightage = Math.min(100, Math.max(0, input.exam_weightage));
      if (typeof input.sort_order === 'number') patch.sort_order = Math.max(0, Math.round(input.sort_order));
      if (typeof input.admin_pin === 'boolean') {
        patch.admin_pin = input.admin_pin;
        patch.pin_actor = input.admin_pin ? actor : null;
        patch.pinned_at = input.admin_pin ? new Date().toISOString() : null;
      }
      if (typeof input.pin_note === 'string') patch.pin_note = input.pin_note.slice(0, 200);

      const { data, error } = await db.from('topics').update(patch).eq('id', topicId).select('*').single();
      if (error) throw new LearningError(503, 'Could not update topic.');
      await audit(db, actor, 'guide:topic_update', 'topics', topicId);
      return json({ topic: data });
    }

    if (action === 'set-topic-status') {
      const topicId = typeof input.topicId === 'string' ? input.topicId : '';
      const status = input.status === 'published' || input.status === 'draft' || input.status === 'archived'
        ? input.status
        : null;
      if (!topicId || !status) throw new LearningError(400, 'Invalid topic or status.');

      const { error } = await db.from('topics').update({ status, updated_at: new Date().toISOString() }).eq('id', topicId);
      if (error) throw new LearningError(503, 'Could not update topic status.');
      await audit(db, actor, `guide:topic_status:${status}`, 'topics', topicId);
      return json({ success: true });
    }

    if (action === 'approve-all-drafts') {
      const subjectId = typeof input.subjectId === 'string' ? input.subjectId : '';
      if (!subjectId) throw new LearningError(400, 'Missing subjectId.');

      await db
        .from('topics')
        .update({ status: 'published', updated_at: new Date().toISOString() })
        .eq('subject_id', subjectId)
        .eq('status', 'draft');

      const { data: subjectTopics } = await db.from('topics').select('id').eq('subject_id', subjectId);
      const tids = (subjectTopics ?? []).map((t) => t.id as string);
      if (tids.length > 0) {
        await Promise.all([
          db.from('topic_resources').update({ status: 'approved' }).in('topic_id', tids).eq('status', 'draft'),
          db.from('topic_questions').update({ status: 'approved' }).in('topic_id', tids).eq('status', 'draft'),
        ]);
      }

      await audit(db, actor, 'guide:approve_subject_graph', 'subjects', subjectId);
      return json({ success: true });
    }

    if (action === 'review-link') {
      const kind = input.kind === 'question' ? 'topic_questions' : 'topic_resources';
      const linkId = typeof input.linkId === 'string' ? input.linkId : '';
      const nextStatus = input.status === 'approved' || input.status === 'rejected' ? input.status : 'approved';
      if (!linkId) throw new LearningError(400, 'Missing linkId.');
      const { error } = await db.from(kind).update({ status: nextStatus }).eq('id', linkId);
      if (error) throw new LearningError(503, 'Could not review link.');
      await audit(db, actor, `guide:link_${nextStatus}`, kind, linkId);
      return json({ success: true });
    }

    if (action === 'link-prerequisite' || action === 'unlink-prerequisite') {
      const topicId = typeof input.topicId === 'string' ? input.topicId : '';
      const prereqId = typeof input.prerequisiteTopicId === 'string' ? input.prerequisiteTopicId : '';
      if (!topicId || !prereqId || topicId === prereqId) {
        throw new LearningError(400, 'Choose two distinct topics.');
      }
      if (action === 'link-prerequisite') {
        await db.from('topic_prerequisites').upsert({ topic_id: topicId, prerequisite_topic_id: prereqId });
      } else {
        await db.from('topic_prerequisites').delete().eq('topic_id', topicId).eq('prerequisite_topic_id', prereqId);
      }
      await audit(db, actor, `guide:${action}`, 'topics', topicId);
      return json({ success: true });
    }

    throw new LearningError(400, 'Unsupported topic graph action.');
  } catch (error) {
    return failure(error);
  }
}

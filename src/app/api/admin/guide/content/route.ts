import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { canAdminApproveContent } from '@/lib/guide/concept-notes.mjs';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const url = new URL(request.url);
    const statusFilter = url.searchParams.get('status') || 'all';

    let expQuery = db
      .from('guide_explanations')
      .select('*, resources(title)')
      .order('updated_at', { ascending: false })
      .limit(60);
    let docExpQuery = db
      .from('guide_document_explanations')
      .select('*, resources(title)')
      .order('updated_at', { ascending: false })
      .limit(60);
    let noteQuery = db
      .from('topic_concept_notes')
      .select('*, topics(name)')
      .order('updated_at', { ascending: false })
      .limit(60);
    let qQuery = db
      .from('topic_exam_question_suggestions')
      .select('*, topics(name)')
      .order('updated_at', { ascending: false })
      .limit(60);

    if (statusFilter === 'draft' || statusFilter === 'approved' || statusFilter === 'rejected') {
      expQuery = expQuery.eq('status', statusFilter);
      docExpQuery = docExpQuery.eq('status', statusFilter);
      noteQuery = noteQuery.eq('status', statusFilter);
      qQuery = qQuery.eq('status', statusFilter);
    }

    const [expRes, docExpRes, noteRes, qRes, jobsRes, trialRes, costRes] = await Promise.all([
      expQuery,
      docExpQuery,
      noteQuery,
      qQuery,
      db.from('guide_generation_jobs').select('*').order('created_at', { ascending: false }).limit(30),
      db
        .from('feature_usage_ledger')
        .select('id', { count: 'exact', head: true })
        .eq('usage_kind', 'trial_credit'),
      db
        .from('activity_log')
        .select('cost_inr')
        .eq('feature', 'guide_mode')
        .not('cost_inr', 'is', null)
        .limit(500),
    ]);

    if (expRes.error || noteRes.error || qRes.error) {
      throw new LearningError(503, 'Premium content queues unavailable.');
    }

    const explanations = expRes.data ?? [];
    const docExplanations = docExpRes.error ? [] : (docExpRes.data ?? []);
    const conceptNotes = noteRes.data ?? [];
    const examQuestions = qRes.data ?? [];
    const jobs = jobsRes.data ?? [];
    const allItems = [...explanations, ...docExplanations, ...conceptNotes, ...examQuestions];
    const totalCostInr = (costRes.data ?? []).reduce(
      (sum, row) => sum + (Number(row.cost_inr) || 0),
      0,
    );

    return json({
      explanations,
      docExplanations,
      conceptNotes,
      examQuestions,
      jobs,
      summary: {
        draftsWaiting: allItems.filter((i) => i.status === 'draft').length,
        approvedCount: allItems.filter((i) => i.status === 'approved').length,
        rejectedCount: allItems.filter((i) => i.status === 'rejected').length,
        failedJobs: jobs.filter((j) => j.status === 'failed').length,
        trialCreditsConsumed: trialRes.count ?? 0,
        totalCostInr: Number(totalCostInr.toFixed(2)),
      },
    });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 16384)) as Record<string, unknown>;
    const kind = input.kind;
    const action = input.action;
    const id = typeof input.id === 'string' ? input.id : '';

    if (!id) throw new LearningError(400, 'id is required.');

    if (kind === 'job' && action === 'retry') {
      const { data, error } = await db
        .from('guide_generation_jobs')
        .update({ status: 'queued', error_message: null, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error || !data) throw new LearningError(404, 'Generation job not found.');
      await audit(db, actor, 'guide.job.retry', `guide_generation_jobs:${id}`, `Retried ${String(data.job_type)}`);
      return json({ item: data });
    }

    if (kind === 'document_explanation') {
      const { data: existing, error: readErr } = await db
        .from('guide_document_explanations')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (readErr || !existing) throw new LearningError(404, 'Document explanation not found.');

      if (action === 'approve') {
        const { data, error } = await db
          .from('guide_document_explanations')
          .update({
            status: 'approved',
            is_shared: true,
            approved_by: actor,
            approved_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.doc_explanation.approve', `guide_document_explanations:${id}`, 'Approved shared full-doc explanation');
        return json({ item: data });
      }

      if (action === 'reject') {
        const { data, error } = await db
          .from('guide_document_explanations')
          .update({ status: 'rejected', is_shared: false, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.doc_explanation.reject', `guide_document_explanations:${id}`, 'Rejected full-doc explanation');
        return json({ item: data });
      }

      if (action === 'pin' || action === 'unpin') {
        const { data, error } = await db
          .from('guide_document_explanations')
          .update({ admin_pinned: action === 'pin', updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, `guide.doc_explanation.${action}`, `guide_document_explanations:${id}`, `Updated pin: ${action}`);
        return json({ item: data });
      }

      if (action === 'edit') {
        const overview = typeof input.content === 'string' ? input.content.trim() : existing.overview;
        const { data, error } = await db
          .from('guide_document_explanations')
          .update({
            overview,
            edited_by: actor,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.doc_explanation.edit', `guide_document_explanations:${id}`, 'Edited full-doc overview');
        return json({ item: data });
      }
    }

    if (kind === 'explanation') {
      const { data: existing, error: readErr } = await db
        .from('guide_explanations')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (readErr || !existing) throw new LearningError(404, 'Explanation not found.');

      const nextRefs = Array.isArray(input.source_references)
        ? input.source_references
        : existing.source_references;

      if (action === 'approve') {
        const check = canAdminApproveContent({
          sourceReferences: nextRefs,
          adminReplacedSources: Array.isArray(input.source_references),
        });
        if (!check.ok) throw new LearningError(400, check.reason);

        const nextVersion = Number(existing.version || 1) + 1;
        await db.from('guide_explanation_versions').upsert({
          explanation_id: id,
          version: existing.version || 1,
          explanation_content: existing.explanation_content,
          source_references: existing.source_references,
          status: existing.status,
          edited_by: actor,
          edit_note: 'Snapshot before approval',
        }, { onConflict: 'explanation_id,version', ignoreDuplicates: true });

        const { data, error } = await db
          .from('guide_explanations')
          .update({
            status: 'approved',
            is_shared: true,
            source_references: nextRefs,
            approved_by: actor,
            approved_at: new Date().toISOString(),
            version: nextVersion,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.explanation.approve', `guide_explanations:${id}`, `Approved v${nextVersion}`);
        return json({ item: data });
      }

      if (action === 'reject') {
        const { data, error } = await db
          .from('guide_explanations')
          .update({ status: 'rejected', is_shared: false, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.explanation.reject', `guide_explanations:${id}`, 'Rejected explanation');
        return json({ item: data });
      }

      if (action === 'pin' || action === 'unpin') {
        const { data, error } = await db
          .from('guide_explanations')
          .update({ admin_pinned: action === 'pin', updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, `guide.explanation.${action}`, `guide_explanations:${id}`, `Updated pin: ${action}`);
        return json({ item: data });
      }

      if (action === 'edit') {
        const content = typeof input.content === 'string' ? input.content.trim() : '';
        if (!content) throw new LearningError(400, 'Explanation content is required.');
        const nextVersion = Number(existing.version || 1) + 1;
        await db.from('guide_explanation_versions').upsert({
          explanation_id: id,
          version: existing.version || 1,
          explanation_content: existing.explanation_content,
          source_references: existing.source_references,
          status: existing.status,
          edited_by: actor,
          edit_note: typeof input.edit_note === 'string' ? input.edit_note.slice(0, 200) : 'Admin edit',
        }, { onConflict: 'explanation_id,version', ignoreDuplicates: true });

        const { data, error } = await db
          .from('guide_explanations')
          .update({
            explanation_content: content,
            source_references: nextRefs,
            edited_by: actor,
            version: nextVersion,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.explanation.edit', `guide_explanations:${id}`, `Edited v${nextVersion}`);
        return json({ item: data });
      }

      if (action === 'revert') {
        const targetVersion = Number(input.version);
        const { data: ver } = await db
          .from('guide_explanation_versions')
          .select('*')
          .eq('explanation_id', id)
          .eq('version', targetVersion)
          .maybeSingle();
        if (!ver) throw new LearningError(404, 'Version snapshot not found.');
        const { data, error } = await db
          .from('guide_explanations')
          .update({
            explanation_content: ver.explanation_content,
            source_references: ver.source_references,
            edited_by: actor,
            version: Number(existing.version || 1) + 1,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.explanation.revert', `guide_explanations:${id}`, `Reverted to v${targetVersion}`);
        return json({ item: data });
      }
    }

    if (kind === 'concept_note') {
      const { data: existing, error: readErr } = await db
        .from('topic_concept_notes')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (readErr || !existing) throw new LearningError(404, 'Concept note not found.');

      const nextRefs = Array.isArray(input.source_references)
        ? input.source_references
        : existing.source_references;

      if (action === 'approve') {
        const check = canAdminApproveContent({
          sourceReferences: nextRefs,
          adminReplacedSources: Array.isArray(input.source_references),
        });
        if (!check.ok) throw new LearningError(400, check.reason);

        // Demote any previously approved concept note for this topic
        await db
          .from('topic_concept_notes')
          .update({ status: 'rejected', updated_at: new Date().toISOString() })
          .eq('topic_id', existing.topic_id)
          .eq('status', 'approved')
          .neq('id', id);

        const nextVersion = Number(existing.version || 1) + 1;
        await db.from('topic_concept_note_versions').upsert({
          concept_note_id: id,
          version: existing.version || 1,
          content: existing.content,
          source_references: existing.source_references,
          status: existing.status,
          edited_by: actor,
          edit_note: 'Snapshot before approval',
        }, { onConflict: 'concept_note_id,version', ignoreDuplicates: true });

        const { data, error } = await db
          .from('topic_concept_notes')
          .update({
            status: 'approved',
            source_references: nextRefs,
            reviewed_by: actor,
            approved_at: new Date().toISOString(),
            version: nextVersion,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.concept_note.approve', `topic_concept_notes:${id}`, `Approved v${nextVersion}`);
        return json({ item: data });
      }

      if (action === 'reject') {
        const { data, error } = await db
          .from('topic_concept_notes')
          .update({ status: 'rejected', reviewed_by: actor, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.concept_note.reject', `topic_concept_notes:${id}`, 'Rejected concept note');
        return json({ item: data });
      }

      if (action === 'edit') {
        const content = typeof input.content === 'string' ? input.content.trim() : '';
        if (!content) throw new LearningError(400, 'Concept note content is required.');
        const nextVersion = Number(existing.version || 1) + 1;
        await db.from('topic_concept_note_versions').upsert({
          concept_note_id: id,
          version: existing.version || 1,
          content: existing.content,
          source_references: existing.source_references,
          status: existing.status,
          edited_by: actor,
          edit_note: typeof input.edit_note === 'string' ? input.edit_note.slice(0, 200) : 'Admin edit',
        }, { onConflict: 'concept_note_id,version', ignoreDuplicates: true });

        const { data, error } = await db
          .from('topic_concept_notes')
          .update({
            content,
            source_references: nextRefs,
            reviewed_by: actor,
            version: nextVersion,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.concept_note.edit', `topic_concept_notes:${id}`, `Edited v${nextVersion}`);
        return json({ item: data });
      }
    }

    if (kind === 'exam_question') {
      const { data: existing, error: readErr } = await db
        .from('topic_exam_question_suggestions')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (readErr || !existing) throw new LearningError(404, 'Exam question suggestion not found.');

      const nextRefs = Array.isArray(input.source_references)
        ? input.source_references
        : existing.source_references;

      if (action === 'approve') {
        const check = canAdminApproveContent({
          sourceReferences: nextRefs,
          adminReplacedSources: Array.isArray(input.source_references),
        });
        if (!check.ok) throw new LearningError(400, check.reason);

        const { data, error } = await db
          .from('topic_exam_question_suggestions')
          .update({
            status: 'approved',
            source_references: nextRefs,
            reviewed_by: actor,
            approved_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.exam_question.approve', `topic_exam_question_suggestions:${id}`, 'Approved question');
        return json({ item: data });
      }

      if (action === 'reject') {
        const { data, error } = await db
          .from('topic_exam_question_suggestions')
          .update({ status: 'rejected', reviewed_by: actor, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.exam_question.reject', `topic_exam_question_suggestions:${id}`, 'Rejected question');
        return json({ item: data });
      }

      if (action === 'edit') {
        const questionText = typeof input.question_text === 'string' ? input.question_text.trim() : '';
        if (!questionText) throw new LearningError(400, 'Question wording is required.');
        const { data, error } = await db
          .from('topic_exam_question_suggestions')
          .update({
            question_text: questionText,
            source_references: nextRefs,
            reviewed_by: actor,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(db, actor, 'guide.exam_question.edit', `topic_exam_question_suggestions:${id}`, 'Edited question');
        return json({ item: data });
      }
    }

    throw new LearningError(400, 'Unsupported content action.');
  } catch (error) {
    return failure(error);
  }
}

import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { canAdminApproveContent } from '@/lib/guide/concept-notes.mjs';
import { generateAdminDocumentExplanation } from '@/lib/guide/explain-server';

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

    const [expRes, docExpRes, noteRes, qRes, jobsRes, trialRes, costRes, resourcesRes] = await Promise.all([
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
      db
        .from('resources')
        .select('id, title, file_kind, active_version_id, status')
        .not('active_version_id', 'is', null)
        .order('title', { ascending: true })
        .limit(200),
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
    const guideStatusByResource = new Map<string, { status: string; isShared: boolean }>();
    for (const row of docExplanations) {
      const rid = String(row.resource_id ?? '');
      if (!rid) continue;
      const prev = guideStatusByResource.get(rid);
      if (row.status === 'approved' && row.is_shared) {
        guideStatusByResource.set(rid, { status: 'approved', isShared: true });
      } else if (!prev) {
        guideStatusByResource.set(rid, { status: String(row.status ?? 'draft'), isShared: Boolean(row.is_shared) });
      }
    }
    const resources = (resourcesRes.data ?? []).map((r) => {
      const g = guideStatusByResource.get(String(r.id));
      return {
        id: String(r.id),
        title: String(r.title),
        file_kind: String(r.file_kind ?? ''),
        guideStatus: g?.status ?? 'none',
        guideIsShared: g?.isShared ?? false,
      };
    });

    return json({
      explanations,
      docExplanations,
      conceptNotes,
      examQuestions,
      jobs,
      resources,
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

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 16384)) as Record<string, unknown>;
    const kind = input.kind;
    const action = input.action;
    if (kind === 'document_explanation' && action === 'generate') {
      const resourceId = typeof input.resourceId === 'string' ? input.resourceId.trim() : '';
      if (!resourceId) throw new LearningError(400, 'resourceId is required.');
      const model = input.model === 'gpt-6-luna' ? 'gpt-6-luna' : 'gpt-6.1-terra';
      const generated = await generateAdminDocumentExplanation({
        db,
        actor,
        resourceId,
        model,
        signal: request.signal,
      });
      await audit(
        db,
        actor,
        'guide.doc_explanation.generate',
        `guide_document_explanations:${generated.id}`,
        `Generated centralized guide with ${model} for ${generated.resourceTitle}`,
      );
      return json({ item: generated });
    }
    throw new LearningError(400, 'Unsupported generation request.');
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 262144)) as Record<string, unknown>;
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
        // Demote any prior approved shared row for the same resource/checksum/version so promoting a student draft never conflicts.
        await db
          .from('guide_document_explanations')
          .update({ status: 'rejected', is_shared: false, updated_at: new Date().toISOString() })
          .eq('resource_id', existing.resource_id)
          .eq('source_checksum', existing.source_checksum)
          .eq('format_version', existing.format_version ?? 1)
          .eq('is_shared', true)
          .neq('id', id);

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
        const overview =
          typeof input.overview === 'string'
            ? input.overview.trim()
            : typeof input.content === 'string'
              ? input.content.trim()
              : existing.overview;
        const incomingSections =
          input.sections && typeof input.sections === 'object' && !Array.isArray(input.sections)
            ? (input.sections as Record<string, unknown>)
            : null;
        const prevSections =
          existing.sections_json && typeof existing.sections_json === 'object'
            ? (existing.sections_json as Record<string, unknown>)
            : {};
        const nextSections = incomingSections
          ? {
              walkthrough: Array.isArray(incomingSections.walkthrough) ? incomingSections.walkthrough : (prevSections.walkthrough ?? []),
              keyTerms: Array.isArray(incomingSections.keyTerms) ? incomingSections.keyTerms : (prevSections.keyTerms ?? []),
              formulas: Array.isArray(incomingSections.formulas) ? incomingSections.formulas : (prevSections.formulas ?? []),
              workedExamples: Array.isArray(incomingSections.workedExamples) ? incomingSections.workedExamples : (prevSections.workedExamples ?? []),
              examFocus: Array.isArray(incomingSections.examFocus) ? incomingSections.examFocus : (prevSections.examFocus ?? []),
              practiceQuestions: Array.isArray(incomingSections.practiceQuestions) ? incomingSections.practiceQuestions : (prevSections.practiceQuestions ?? []),
              beyondNotes: Array.isArray(incomingSections.beyondNotes) ? incomingSections.beyondNotes : (prevSections.beyondNotes ?? []),
            }
          : prevSections;

        const approveAfterSave = Boolean(input.approveAfterSave);
        if (approveAfterSave) {
          await db
            .from('guide_document_explanations')
            .update({ status: 'rejected', is_shared: false, updated_at: new Date().toISOString() })
            .eq('resource_id', existing.resource_id)
            .eq('source_checksum', existing.source_checksum)
            .eq('format_version', existing.format_version ?? 1)
            .eq('is_shared', true)
            .neq('id', id);
        }

        const updatePayload: Record<string, unknown> = {
          overview,
          sections_json: nextSections,
          edited_by: actor,
          updated_at: new Date().toISOString(),
        };
        if (approveAfterSave) {
          updatePayload.status = 'approved';
          updatePayload.is_shared = true;
          updatePayload.approved_by = actor;
          updatePayload.approved_at = new Date().toISOString();
        }

        const { data, error } = await db
          .from('guide_document_explanations')
          .update(updatePayload)
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;
        await audit(
          db,
          actor,
          approveAfterSave ? 'guide.doc_explanation.approve' : 'guide.doc_explanation.edit',
          `guide_document_explanations:${id}`,
          approveAfterSave ? 'Edited and approved full-doc guide for all students' : 'Edited full-doc guide sections',
        );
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

import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';

const ALLOWED_TYPES = new Set(['mnemonic', 'story', 'acronym', 'visual_anchor', 'contrast_table']);
const ALLOWED_STATUS = new Set(['draft', 'approved', 'rejected']);

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');

    let q = db
      .from('memory_aids')
      .select('id, subject_id, unit_id, topic_id, title, aid_type, mnemonic, explanation, formula_cue, source_label, status, is_featured, approved_by, approved_at, created_at, updated_at, subjects(name, code, semester_id)')
      .order('updated_at', { ascending: false })
      .limit(120);
    if (subjectId) q = q.eq('subject_id', subjectId);

    const { data, error } = await q;
    if (error) throw new LearningError(503, 'Memory aids table not ready yet.');
    return json({ items: data ?? [] });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 8192)) as Record<string, unknown>;

    const subjectId = String(input.subject_id || '').trim();
    const title = String(input.title || '').trim();
    const mnemonic = String(input.mnemonic || '').trim();
    const aidType = ALLOWED_TYPES.has(String(input.aid_type || 'mnemonic'))
      ? String(input.aid_type)
      : 'mnemonic';
    const status = ALLOWED_STATUS.has(String(input.status || 'approved'))
      ? String(input.status || 'approved')
      : 'approved';

    if (!subjectId || title.length < 2 || mnemonic.length < 2) {
      throw new LearningError(400, 'Subject, title, and mnemonic are required.');
    }

    const { data, error } = await db
      .from('memory_aids')
      .insert({
        subject_id: subjectId,
        unit_id: input.unit_id ? String(input.unit_id) : null,
        topic_id: input.topic_id ? String(input.topic_id) : null,
        title: title.slice(0, 220),
        aid_type: aidType,
        mnemonic: mnemonic.slice(0, 600),
        explanation: String(input.explanation || '').slice(0, 2000),
        formula_cue: String(input.formula_cue || '').slice(0, 400),
        source_label: String(input.source_label || '').slice(0, 160),
        status,
        is_featured: Boolean(input.is_featured),
        approved_by: status === 'approved' ? actor : null,
        approved_at: status === 'approved' ? new Date().toISOString() : null,
      })
      .select('*')
      .single();

    if (error || !data) throw new LearningError(400, error?.message || 'Could not save memory aid.');
    await audit(db, actor, 'memory_aid:create', 'memory_aid', String(data.id));
    return json({ item: data }, 201);
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 8192)) as Record<string, unknown>;
    const id = String(input.id || '').trim();
    if (!id) throw new LearningError(400, 'Memory aid ID is required.');

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof input.title === 'string' && input.title.trim()) patch.title = input.title.trim().slice(0, 220);
    if (typeof input.mnemonic === 'string' && input.mnemonic.trim()) patch.mnemonic = input.mnemonic.trim().slice(0, 600);
    if (typeof input.explanation === 'string') patch.explanation = input.explanation.slice(0, 2000);
    if (typeof input.formula_cue === 'string') patch.formula_cue = input.formula_cue.slice(0, 400);
    if (typeof input.aid_type === 'string' && ALLOWED_TYPES.has(input.aid_type)) patch.aid_type = input.aid_type;
    if (typeof input.is_featured === 'boolean') patch.is_featured = input.is_featured;
    if (typeof input.status === 'string' && ALLOWED_STATUS.has(input.status)) {
      patch.status = input.status;
      if (input.status === 'approved') {
        patch.approved_by = actor;
        patch.approved_at = new Date().toISOString();
      }
    }

    const { data, error } = await db.from('memory_aids').update(patch).eq('id', id).select('*').single();
    if (error || !data) throw new LearningError(400, 'Could not update memory aid.');
    await audit(db, actor, 'memory_aid:update', 'memory_aid', id);
    return json({ item: data });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const url = new URL(request.url);
    const id = url.searchParams.get('id')?.trim();
    if (!id) throw new LearningError(400, 'Memory aid ID is required.');
    const { error } = await db.from('memory_aids').delete().eq('id', id);
    if (error) throw new LearningError(400, 'Could not delete memory aid.');
    await audit(db, actor, 'memory_aid:delete', 'memory_aid', id);
    return json({ deleted: true });
  } catch (error) {
    return failure(error);
  }
}

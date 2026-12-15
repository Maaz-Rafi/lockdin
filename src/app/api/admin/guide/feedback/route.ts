import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const url = new URL(request.url);
    const status = url.searchParams.get('status') || 'all';

    let query = db
      .from('guide_feedback')
      .select('id, user_id, rating, reason, citations, assistant_excerpt, status, admin_note, reviewed_by, reviewed_at, created_at, profiles(full_name, email)')
      .order('created_at', { ascending: false })
      .limit(100);

    if (status === 'open' || status === 'reviewed' || status === 'resolved') {
      query = query.eq('status', status);
    }

    const { data, error } = await query;
    if (error) throw new LearningError(503, 'Quality queue unavailable.');
    return json({ items: data ?? [] });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 2048)) as Record<string, unknown>;
    const id = typeof input.id === 'string' ? input.id : '';
    const nextStatus =
      input.status === 'open' || input.status === 'reviewed' || input.status === 'resolved'
        ? input.status
        : null;
    if (!id || !nextStatus) throw new LearningError(400, 'Invalid feedback update.');

    const adminNote = typeof input.admin_note === 'string' ? input.admin_note.trim().slice(0, 500) : '';
    const { data, error } = await db
      .from('guide_feedback')
      .update({
        status: nextStatus,
        admin_note: adminNote,
        reviewed_by: actor,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw new LearningError(503, 'Could not update quality queue item.');
    await audit(db, actor, `guide:feedback_${nextStatus}`, 'guide_feedback', id);
    return json({ item: data });
  } catch (error) {
    return failure(error);
  }
}

import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { db, actor } = await adminContext(request);
    const { id } = await context.params;
    const input = (await body(request, 16384)) as {
      title?: string;
      content?: string;
      quality_flag?: boolean;
      quality_note?: string;
    };

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof input.title === 'string' && input.title.trim()) patch.title = input.title.trim().slice(0, 220);
    if (typeof input.content === 'string') patch.content = input.content;
    if (typeof input.quality_flag === 'boolean') patch.quality_flag = input.quality_flag;
    if (typeof input.quality_note === 'string') patch.quality_note = input.quality_note.slice(0, 500);

    const { data, error } = await db
      .from('guide_content_items')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();
    if (error || !data) throw new LearningError(404, 'Prepared content item not found.');

    await audit(db, actor, 'guide:content_edit', 'guide_content_items', id);
    return json({ item: data });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { db, actor } = await adminContext(request);
    const { id } = await context.params;
    const { error } = await db.from('guide_content_items').delete().eq('id', id);
    if (error) throw new LearningError(500, 'Could not remove prepared content item.');
    await audit(db, actor, 'guide:content_delete', 'guide_content_items', id);
    return json({ deleted: true });
  } catch (error) {
    return failure(error);
  }
}

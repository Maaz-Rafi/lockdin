import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    mutationOrigin(request);
    const { id } = await params;
    const context = await studentContext();
    const input = (await body(request, 1024)) as { lastPage?: number; lastZoom?: number };

    const rawPage = Number(input.lastPage ?? 1);
    const rawZoom = Number(input.lastZoom ?? 100);
    const lastPage = Number.isFinite(rawPage) ? Math.min(1000, Math.max(1, Math.round(rawPage))) : 1;
    const lastZoom = Number.isFinite(rawZoom) ? Math.min(1000, Math.max(10, Math.round(rawZoom))) : 100;

    const { error } = await context.db
      .from('student_document_progress')
      .upsert(
        {
          user_id: context.profile.id,
          resource_id: id,
          last_page: lastPage,
          last_zoom: lastZoom,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,resource_id' },
      );

    if (error && String(error.message || '').includes('student_document_progress')) {
      return json({ saved: false });
    }
    if (error) throw error;
    return json({ saved: true, lastPage, lastZoom });
  } catch (error) {
    return failure(error);
  }
}

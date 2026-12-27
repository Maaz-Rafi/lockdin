import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import { recordLastActivityBestEffort } from '@/lib/learning/last-activity';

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

    const { data: resRow } = await context.db
      .from('resources')
      .select('id, title, subject_id, unit_id, active_version:resource_versions!resource_active_version(page_count)')
      .eq('id', id)
      .maybeSingle();

    if (resRow) {
      const totalPages = Number((resRow.active_version as unknown as { page_count: number | null } | null)?.page_count ?? 0);
      await recordLastActivityBestEffort(context.db, context.profile.id, {
        activityType: 'document',
        resourceId: String(resRow.id),
        subjectId: resRow.subject_id ? String(resRow.subject_id) : null,
        chapterId: resRow.unit_id ? String(resRow.unit_id) : null,
        pageNumber: lastPage,
        title: String(resRow.title || 'Notes document'),
        subtitle: totalPages > 0 ? `Page ${lastPage} of ${totalPages}` : `Page ${lastPage}`,
        href: `/vault?resource=${encodeURIComponent(String(resRow.id))}&page=${lastPage}`,
        metadata: { totalPages },
      });
    }

    if (error && String(error.message || '').includes('student_document_progress')) {
      return json({ saved: false });
    }
    if (error) throw error;
    return json({ saved: true, lastPage, lastZoom });
  } catch (error) {
    return failure(error);
  }
}

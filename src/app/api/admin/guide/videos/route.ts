import { adminContext, audit, body, failure, json, LearningError } from '@/lib/learning/server';
import { buildSafeYouTubeLinks, extractYouTubeVideoId, getYouTubeApiStatus } from '@/lib/guide/video-utils.mjs';
import { searchYouTubeDraftCandidates } from '@/lib/guide/video-library';

const ALLOWED_STATUS = new Set(['draft', 'approved', 'rejected']);

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');

    let q = db
      .from('video_recommendations')
      .select('id, subject_id, unit_id, topic_id, title, youtube_url, video_id, channel_title, duration_label, why_it_helps, transcript_summary, source_kind, status, approved_by, approved_at, created_at, updated_at, subjects(name, code, semester_id)')
      .order('updated_at', { ascending: false })
      .limit(120);
    if (subjectId) q = q.eq('subject_id', subjectId);

    const { data, error } = await q;
    if (error) throw new LearningError(503, 'Video recommendations table not ready yet.');
    return json({
      items: data ?? [],
      youtubeApi: getYouTubeApiStatus(),
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 8192)) as Record<string, unknown>;

    if (input.action === 'youtube_search') {
      const searchResult = await searchYouTubeDraftCandidates(String(input.query || ''));
      return json(searchResult);
    }

    const subjectId = String(input.subject_id || '').trim();
    const title = String(input.title || '').trim();
    const rawUrl = String(input.youtube_url || '').trim();
    const videoId = extractYouTubeVideoId(rawUrl);
    const safeLinks = videoId ? buildSafeYouTubeLinks(videoId) : null;
    const status = ALLOWED_STATUS.has(String(input.status || 'approved'))
      ? String(input.status || 'approved')
      : 'approved';

    if (!subjectId || title.length < 2 || !videoId || !safeLinks) {
      throw new LearningError(400, 'Subject, title, and a valid https:// YouTube URL are required.');
    }

    const { data, error } = await db
      .from('video_recommendations')
      .insert({
        subject_id: subjectId,
        unit_id: input.unit_id ? String(input.unit_id) : null,
        topic_id: input.topic_id ? String(input.topic_id) : null,
        title: title.slice(0, 240),
        youtube_url: safeLinks.watchUrl,
        video_id: videoId,
        channel_title: String(input.channel_title || '').slice(0, 120),
        duration_label: String(input.duration_label || '').slice(0, 40),
        why_it_helps: String(input.why_it_helps || '').slice(0, 800),
        transcript_summary: String(input.transcript_summary || '').slice(0, 1200),
        source_kind: input.source_kind === 'youtube_api' ? 'youtube_api' : 'curated',
        status,
        approved_by: status === 'approved' ? actor : null,
        approved_at: status === 'approved' ? new Date().toISOString() : null,
      })
      .select('*')
      .single();

    if (error || !data) throw new LearningError(400, error?.message || 'Could not save video recommendation.');
    await audit(db, actor, 'video_recommendation:create', 'video_recommendation', String(data.id));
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
    if (!id) throw new LearningError(400, 'Video recommendation ID is required.');

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof input.title === 'string' && input.title.trim()) patch.title = input.title.trim().slice(0, 240);
    if (typeof input.why_it_helps === 'string') patch.why_it_helps = input.why_it_helps.slice(0, 800);
    if (typeof input.duration_label === 'string') patch.duration_label = input.duration_label.slice(0, 40);
    if (typeof input.status === 'string' && ALLOWED_STATUS.has(input.status)) {
      patch.status = input.status;
      if (input.status === 'approved') {
        patch.approved_by = actor;
        patch.approved_at = new Date().toISOString();
      }
    }

    const { data, error } = await db
      .from('video_recommendations')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();
    if (error || !data) throw new LearningError(400, 'Could not update video recommendation.');
    await audit(db, actor, 'video_recommendation:update', 'video_recommendation', id);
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
    if (!id) throw new LearningError(400, 'Video recommendation ID is required.');
    const { error } = await db.from('video_recommendations').delete().eq('id', id);
    if (error) throw new LearningError(400, 'Could not delete video recommendation.');
    await audit(db, actor, 'video_recommendation:delete', 'video_recommendation', id);
    return json({ deleted: true });
  } catch (error) {
    return failure(error);
  }
}

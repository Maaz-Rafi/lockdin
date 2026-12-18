import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getEffectiveStudentSemester } from '@/lib/learning/semester-scope';
import { buildSafeYouTubeLinks, extractYouTubeVideoId, getYouTubeApiStatus } from './video-utils.mjs';

export interface ApprovedVideoRecommendation {
  id: string;
  subject_id: string;
  unit_id: string | null;
  topic_id: string | null;
  title: string;
  youtube_url: string;
  video_id: string;
  embed_url: string;
  channel_title: string;
  duration_label: string;
  why_it_helps: string;
  transcript_summary: string;
  subject_name?: string;
  subject_code?: string;
}

export async function listApprovedVideosForStudent(
  db: SupabaseClient,
  profile: { id: string; semester: number },
  filters?: { subjectId?: string | null; unitId?: string | null; query?: string | null; limit?: number },
): Promise<{
  semesterNumber: number;
  semesterName: string | null;
  subjects: Array<{ id: string; name: string; code: string }>;
  items: ApprovedVideoRecommendation[];
}> {
  const effectiveSem = await getEffectiveStudentSemester(db, profile);
  const { data: subjectRows } = await db
    .from('subjects')
    .select('id, name, code, semester')
    .eq('status', 'published')
    .order('code', { ascending: true });

  const allowedSubjects = (subjectRows ?? []).filter((s) =>
    effectiveSem.allowedSubjectIds.size > 0
      ? effectiveSem.allowedSubjectIds.has(s.id)
      : !s.semester || s.semester === effectiveSem.semesterNumber,
  );
  const subjectIds = allowedSubjects.map((s) => s.id);
  const subjectMap = new Map(allowedSubjects.map((s) => [s.id, s]));

  if (!subjectIds.length) {
    return {
      semesterNumber: effectiveSem.semesterNumber,
      semesterName: effectiveSem.semesterName,
      subjects: [],
      items: [],
    };
  }

  let q = db
    .from('video_recommendations')
    .select('id, subject_id, unit_id, topic_id, title, youtube_url, video_id, channel_title, duration_label, why_it_helps, transcript_summary')
    .eq('status', 'approved')
    .in('subject_id', subjectIds)
    .order('updated_at', { ascending: false })
    .limit(filters?.limit ?? 40);

  if (filters?.subjectId && subjectIds.includes(filters.subjectId)) {
    q = q.eq('subject_id', filters.subjectId);
  }
  if (filters?.unitId) {
    q = q.eq('unit_id', filters.unitId);
  }

  const { data: rows } = await q;
  const search = String(filters?.query || '').trim().toLowerCase();

  const items: ApprovedVideoRecommendation[] = [];
  for (const r of rows ?? []) {
    const sub = subjectMap.get(String(r.subject_id));
    if (search) {
      const hay = `${r.title} ${r.why_it_helps} ${r.channel_title} ${sub?.name || ''} ${sub?.code || ''}`.toLowerCase();
      if (!hay.includes(search)) continue;
    }
    const vid = String(r.video_id || extractYouTubeVideoId(String(r.youtube_url || '')) || '');
    const links = buildSafeYouTubeLinks(vid);
    if (!links) continue;
    items.push({
      id: String(r.id),
      subject_id: String(r.subject_id),
      unit_id: r.unit_id ? String(r.unit_id) : null,
      topic_id: r.topic_id ? String(r.topic_id) : null,
      title: String(r.title),
      youtube_url: links.watchUrl,
      video_id: vid,
      embed_url: links.embedUrl,
      channel_title: String(r.channel_title || ''),
      duration_label: String(r.duration_label || ''),
      why_it_helps: String(r.why_it_helps || ''),
      transcript_summary: String(r.transcript_summary || ''),
      subject_name: sub?.name,
      subject_code: sub?.code,
    });
  }

  return {
    semesterNumber: effectiveSem.semesterNumber,
    semesterName: effectiveSem.semesterName,
    subjects: allowedSubjects.map((s) => ({ id: s.id, name: s.name, code: s.code })),
    items,
  };
}

export async function searchYouTubeDraftCandidates(query: string): Promise<{
  available: boolean;
  reason?: string;
  candidates: Array<{
    videoId: string;
    title: string;
    channelTitle: string;
    youtubeUrl: string;
    description: string;
  }>;
}> {
  const status = getYouTubeApiStatus();
  const apiKey = process.env.YOUTUBE_DATA_API_KEY?.trim();
  if (!status.configured || !apiKey) {
    return {
      available: false,
      reason: status.message,
      candidates: [],
    };
  }

  const trimmed = String(query || '').trim().slice(0, 120);
  if (trimmed.length < 3) {
    return { available: true, candidates: [] };
  }

  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.searchParams.set('part', 'snippet');
  url.searchParams.set('type', 'video');
  url.searchParams.set('safeSearch', 'strict');
  url.searchParams.set('maxResults', '5');
  url.searchParams.set('q', trimmed);
  url.searchParams.set('key', apiKey);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort('timeout'), 8000);
  try {
    const resp = await fetch(url.toString(), { signal: controller.signal });
    if (!resp.ok) {
      return {
        available: false,
        reason: `YouTube Data API returned HTTP ${resp.status}. You can still add curated YouTube URLs directly.`,
        candidates: [],
      };
    }
    const json = (await resp.json()) as {
      items?: Array<{
        id?: { videoId?: string };
        snippet?: { title?: string; channelTitle?: string; description?: string };
      }>;
    };
    const candidates = (json.items ?? [])
      .map((item) => {
        const vid = item.id?.videoId;
        const links = vid ? buildSafeYouTubeLinks(vid) : null;
        if (!vid || !links) return null;
        return {
          videoId: vid,
          title: String(item.snippet?.title || 'Course walkthrough').slice(0, 220),
          channelTitle: String(item.snippet?.channelTitle || '').slice(0, 120),
          youtubeUrl: links.watchUrl,
          description: String(item.snippet?.description || '').slice(0, 400),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    return { available: true, candidates };
  } catch {
    return {
      available: false,
      reason: 'YouTube search request timed out cleanly. Curated YouTube URLs remain available.',
      candidates: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

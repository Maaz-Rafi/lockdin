import { failure, json } from '@/lib/learning/server';
import { requireGuideSessionContext } from '@/lib/guide/session-engine';

export async function GET() {
  try {
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;

    const nowIso = new Date().toISOString();
    const { data: sessions, error } = await ctx.db
      .from('guide_sessions')
      .select('id, subject_id, current_stage, current_chapter_id, status, last_activity_at, started_at, expires_at, state, subjects(name, code), units:current_chapter_id(name, unit_number)')
      .eq('user_id', ctx.profile.id)
      .gt('expires_at', nowIso)
      .order('last_activity_at', { ascending: false })
      .limit(30);

    if (error) {
      throw new Error('Could not load session history right now.');
    }

    const items = (sessions ?? []).map((row) => {
      const stateObj = row.state && typeof row.state === 'object' ? (row.state as Record<string, unknown>) : {};
      const subjectObj = row.subjects && typeof row.subjects === 'object' ? (row.subjects as { name?: string; code?: string }) : {};
      const unitObj = row.units && typeof row.units === 'object' ? (row.units as { name?: string; unit_number?: number }) : {};
      return {
        id: String(row.id),
        subject_id: row.subject_id ? String(row.subject_id) : null,
        subject_code: subjectObj.code || String(stateObj.subjectCode || 'COURSE'),
        subject_name: subjectObj.name || String(stateObj.subjectName || 'Study Session'),
        chapter_title: unitObj.name
          ? `Ch.${unitObj.unit_number ?? ''} ${unitObj.name}`.trim()
          : String(stateObj.activeTopicTitle || ''),
        active_topic_title: String(stateObj.activeTopicTitle || ''),
        current_stage: String(row.current_stage),
        status: String(row.status),
        last_activity_at: String(row.last_activity_at),
        started_at: String(row.started_at),
        expires_at: String(row.expires_at),
      };
    });

    return json({ sessions: items });
  } catch (error) {
    return failure(error);
  }
}

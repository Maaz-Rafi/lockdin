import { failure, json, LearningError, studentContext } from '@/lib/learning/server';
import { authorisedSources, sourceVersions, studyUuid } from '@/lib/learning/study-sources';
import type { StudyReply } from '@/lib/learning/study-client';

export async function GET(request: Request) {
  try {
    const context = await studentContext(true);
    const id = new URL(request.url).searchParams.get('id');
    if (!id) {
      const result = await context.db.rpc('study_recent_conversations', { p_owner: context.profile.id });
      if (result.error) throw new Error();
      return json({ conversations: result.data });
    }
    if (!studyUuid.test(id)) throw new LearningError(404, 'Conversation not found.');
    const owner = await context.db.from('study_chat_sessions').select('id').eq('id', id)
      .eq('user_id', context.profile.id).maybeSingle();
    if (owner.error) throw new Error();
    if (!owner.data) throw new LearningError(404, 'Conversation not found.');
    const { data, error } = await context.db.from('study_chat_messages')
      .select('id,role,content,created_at,request_id,source_ids,resource_versions,validated_result')
      .eq('session_id', id).order('created_at', { ascending: false }).order('role').order('id').limit(100);
    if (error) throw new Error();

    const verified = new Map<string, string[] | null>();
    let selectedResourceIds: string[] = [];
    const messages = [];
    for (const row of data.reverse()) {
      const turn = { id: row.id, role: row.role, timestamp: row.created_at };
      if (row.role === 'user') {
        messages.push({ ...turn, content: row.content });
        continue;
      }
      const ids: string[] = row.source_ids;
      const key = JSON.stringify(ids);
      if (!verified.has(key)) {
        try {
          verified.set(key, sourceVersions(await authorisedSources(context, ids)));
        } catch (error) {
          if (!(error instanceof LearningError) || error.status !== 403) throw error;
          verified.set(key, null);
        }
      }
      const versions = verified.get(key);
      if (!versions || row.resource_versions.length !== versions.length ||
          !row.resource_versions.every((version: string) => versions.includes(version))) {
        selectedResourceIds = [];
        messages.push({ ...turn, content: 'This response is unavailable because a source was removed, changed, or is no longer accessible.' });
        continue;
      }
      selectedResourceIds = ids;
      const reply = row.validated_result?.reply as StudyReply | undefined;
      messages.push({
        ...turn, requestId: row.request_id ?? undefined, content: reply?.answer ?? row.content, citations: reply?.citations,
        quiz: reply?.quiz, practice: reply?.practice, generalAnswer: reply?.generalAnswer,
        sourceGaps: reply?.sourceGaps, suggestedQuestions: reply?.suggestedQuestions,
      });
    }
    return json({ messages, selectedResourceIds });
  } catch (error) {
    return failure(error);
  }
}

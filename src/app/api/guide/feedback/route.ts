import { body, failure, json, LearningError, mutationOrigin } from '@/lib/learning/server';
import { logActivity } from '@/lib/learning/activity-log';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';

export async function POST(request: Request) {
  try {
    const context = await guideContext();
    mutationOrigin(request);
    if (!context.guideSettings.enabled) return guideDisabledResponse();

    const input = (await body(request, 4096)) as Record<string, unknown>;
    const rating = input.rating === 'up' || input.rating === 'down' ? input.rating : null;
    if (!rating) throw new LearningError(400, 'Feedback rating must be up or down.');

    const messageId = typeof input.messageId === 'string' ? input.messageId : null;
    let conversationId = typeof input.conversationId === 'string' ? input.conversationId : null;
    let citations: unknown[] = [];
    let assistantExcerpt = '';

    if (messageId) {
      const { data: msg } = await context.db
        .from('guide_messages')
        .select('id, user_id, conversation_id, content, citations, role')
        .eq('id', messageId)
        .eq('user_id', context.profile.id)
        .maybeSingle();

      if (!msg || msg.role !== 'assistant') {
        throw new LearningError(404, 'Referenced guide response was not found.');
      }
      conversationId = msg.conversation_id as string;
      citations = Array.isArray(msg.citations) ? msg.citations : [];
      assistantExcerpt = String(msg.content || '').slice(0, 380);
    }

    const reason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 500) : '';

    const { data, error } = await context.db
      .from('guide_feedback')
      .insert({
        user_id: context.profile.id,
        conversation_id: conversationId,
        message_id: messageId,
        rating,
        reason,
        citations,
        assistant_excerpt: assistantExcerpt,
        status: 'open',
      })
      .select('id, rating, status, created_at')
      .single();

    if (error) throw new LearningError(503, 'Could not save guide feedback.');

    await logActivity(context.db, {
      userId: context.profile.id,
      feature: 'guide_mode',
      action: `feedback:${rating}`,
      status: 'completed',
      summary: `Rated Lockie response (${rating})`,
      metadata: { messageId },
    });

    return json({ feedback: data });
  } catch (error) {
    return failure(error);
  }
}

import { body, failure, json, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { uuid } from '@/lib/hub/server';
import {
  getGroupBattleState,
  handleGroupBattleAction,
  listGroupBattles,
} from '@/lib/learning/group-battles';

export const maxDuration = 165;

export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const roomId = new URL(request.url).searchParams.get('room');
    if (roomId) {
      const state = await getGroupBattleState(context, uuid(roomId, 'room'));
      return json(state);
    }
    const rooms = await listGroupBattles(context);
    return json({ rooms, paid: context.paid, studentId: context.profile.id });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const input = await body(request, 4000);
    await rateLimit(context.db, `group-battle:${context.profile.id}:action`, 120, 60);
    const result = await handleGroupBattleAction(context, input, request.signal);
    return json(result);
  } catch (error) {
    return failure(error);
  }
}

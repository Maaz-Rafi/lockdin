import { enterCode, openLink, passwordLogin, sendDoorLink, sendMoveLink } from '@/lib/auth/door';
import { body, failure, json, LearningError } from '@/lib/learning/server';

const ACTIONS = { signup: sendDoorLink, link: sendDoorLink, move: sendMoveLink, open: openLink, code: enterCode, password: passwordLogin };

export async function POST(request: Request) {
  try {
    const input = await body(request, 4096);
    const action = Object.hasOwn(ACTIONS, String(input.action)) ? ACTIONS[input.action as keyof typeof ACTIONS] : null;
    if (!action) throw new LearningError(400, 'Unknown action.');
    return json(await action(request, input));
  } catch (error) {
    return failure(error);
  }
}

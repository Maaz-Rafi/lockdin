import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import { quizArena, quizStatus } from '@/lib/learning/quiz-arena';

export const maxDuration = 180;

export async function GET() {
  try { return json(await quizStatus(await studentContext())); }
  catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    return json(await quizArena(await studentContext(), await body(request, 4096), request.signal));
  } catch (error) { return failure(error); }
}

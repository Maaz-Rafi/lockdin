import { body, failure, json, mutationOrigin, studentContext } from '@/lib/learning/server';
import { quizArena, quizStatus, scoreQuiz } from '@/lib/learning/quiz-arena';

export const maxDuration = 180;

export async function GET() {
  try { return json(await quizStatus(await studentContext())); }
  catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const input = await body(request, 4096);
    return json(input.action === 'answer' || input.action === 'finish'
      ? await scoreQuiz(context, input) : await quizArena(context, input, request.signal));
  } catch (error) { return failure(error); }
}

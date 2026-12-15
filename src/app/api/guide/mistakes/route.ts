import { failure, json, studentContext } from '@/lib/learning/server';
import { listMistakesForStudent } from '@/lib/guide/mistakes-server';

export async function GET() {
  try {
    const context = await studentContext();
    return json(await listMistakesForStudent(context));
  } catch (error) {
    return failure(error);
  }
}

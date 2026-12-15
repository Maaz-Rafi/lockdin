import { failure, json, studentContext } from '@/lib/learning/server';
import { listMistakesForStudent } from '@/lib/guide/mistakes-server';

export async function GET() {
  try {
    const context = await studentContext();
    const all = await listMistakesForStudent(context);
    return json({ due: all.due, totalDue: all.due.length });
  } catch (error) {
    return failure(error);
  }
}

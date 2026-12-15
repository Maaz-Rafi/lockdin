import { failure, json, studentContext } from '@/lib/learning/server';
import { getTeachBackSession } from '@/lib/guide/teachback-server';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await params;
    const context = await studentContext();
    return json(await getTeachBackSession(context, sessionId));
  } catch (error) {
    return failure(error);
  }
}

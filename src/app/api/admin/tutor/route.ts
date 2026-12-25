import { adminContext, failure, json } from '@/lib/learning/server';
import { adminOverview } from '@/lib/tutor/admin';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    return json(await adminOverview(db));
  } catch (error) {
    return failure(error);
  }
}

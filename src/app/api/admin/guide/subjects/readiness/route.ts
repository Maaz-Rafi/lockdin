import { adminContext, failure, json } from '@/lib/learning/server';
import { computeSubjectsReadiness } from '@/lib/guide/admin-content-pipeline';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const readiness = await computeSubjectsReadiness(db);
    return json({ subjects: readiness });
  } catch (error) {
    return failure(error);
  }
}

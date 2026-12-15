import { adminContext, audit, body, failure, json } from '@/lib/learning/server';
import { readAdminSessionQualitySummary } from '@/lib/guide/admin-content-pipeline';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    return json(await readAdminSessionQualitySummary(db));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 1024).catch(() => ({}))) as { action?: string };
    if (input.action === 'purge_expired') {
      const { data: purged } = await db.rpc('purge_expired_guide_sessions');
      await audit(db, actor, 'guide:purge_expired_sessions', 'guide_sessions', 'retention');
      return json({ purged: Number(purged ?? 0) });
    }
    return json(await readAdminSessionQualitySummary(db));
  } catch (error) {
    return failure(error);
  }
}

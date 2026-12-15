import { failure, json, LearningError } from '@/lib/learning/server';
import { guideContext, guideDisabledResponse } from '@/lib/guide/server';
import { checkEntitlement } from '@/lib/guide/entitlements-server';
import { buildSubjectHierarchicalMindmap } from '@/lib/guide/mindmap-builder';

export async function GET(request: Request) {
  try {
    const context = await guideContext();
    if (!context.guideSettings.enabled) return guideDisabledResponse();

    const entitlement = await checkEntitlement(context.db, context.profile.id, 'guide_mindmap');
    if (!entitlement.allowed) return json({ error: entitlement.message, entitlement }, 403);

    const exportEntitlement = await checkEntitlement(context.db, context.profile.id, 'guide_mindmap_export');

    const url = new URL(request.url);
    let subjectId = url.searchParams.get('subjectId');
    if (!subjectId) {
      const { data: firstSub } = await context.db
        .from('subjects')
        .select('id')
        .eq('status', 'published')
        .order('sort_order')
        .limit(1)
        .maybeSingle();
      subjectId = firstSub?.id ?? null;
    }

    if (!subjectId) throw new LearningError(404, 'No published subjects found.');

    const mapData = await buildSubjectHierarchicalMindmap(context.db, subjectId, context.profile.id);

    return json({
      subjectId,
      subjectName: mapData.subjectName,
      subjectSlug: mapData.subjectSlug,
      isLiveFallback: mapData.isLiveFallback,
      chapters: mapData.chapters,
      nodes: mapData.nodes,
      edges: mapData.edges,
      readiness: mapData.readiness,
      exportAllowed: exportEntitlement.allowed,
      studentWatermark: 'LOCKD.IN · tapmi-lockd.in',
    });
  } catch (error) {
    return failure(error);
  }
}

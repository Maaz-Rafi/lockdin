import { NextResponse } from 'next/server';
import { failure, LearningError } from '@/lib/learning/server';
import { requireGuideSessionContext } from '@/lib/guide/session-engine';
import { generateMilestoneShareSvg } from '@/lib/guide/share-card';

export async function GET(request: Request) {
  try {
    const { ctx, disabledResponse } = await requireGuideSessionContext();
    if (!ctx) return disabledResponse!;

    const url = new URL(request.url);
    const subjectId = url.searchParams.get('subjectId');
    if (!subjectId) throw new LearningError(400, 'Subject ID is required.');

    const { svg, filename } = await generateMilestoneShareSvg(ctx.db, ctx.profile.id, subjectId);

    return new NextResponse(svg, {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return failure(error);
  }
}

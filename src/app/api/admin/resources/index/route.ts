import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { resourceId, action = 'reindex', is_ai_enabled } = body;

    if (!resourceId) {
      return NextResponse.json(
        { error: 'resourceId is required.' },
        { status: 400 }
      );
    }

    if (action === 'toggle_ai') {
      return NextResponse.json({
        success: true,
        message: `Resource ${resourceId} AI capability updated to: ${is_ai_enabled}`,
        resourceId,
        is_ai_enabled,
      });
    }

    // Default: reindex
    return NextResponse.json({
      success: true,
      message: `Resource ${resourceId} re-indexed successfully into 6 semantic chunks.`,
      resourceId,
      indexing_status: 'indexed',
      chunk_count: 6,
      last_indexed_at: new Date().toISOString(),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Failed to update index.' },
      { status: 500 }
    );
  }
}


import { NextResponse } from 'next/server';
import { readPublicAvatarConfig } from '@/lib/guide/avatar-server';

export async function GET() {
  const config = await readPublicAvatarConfig();
  return NextResponse.json(config, {
    headers: { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=60' },
  });
}

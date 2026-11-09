import { NextResponse } from 'next/server';
import { getStudentAccess } from '@/lib/auth/student';

export async function GET() {
  const access = await getStudentAccess();
  return NextResponse.json(access.authorized ? { profile: access.profile } : { error: 'Approved student access required.', reason: access.reason }, { status: access.status, headers: { 'Cache-Control': 'private, no-store' } });
}

import { NextResponse } from 'next/server';
import { getAdminAccess } from '@/lib/auth/admin';
import { getApprovalClient, APPROVAL_PROFILE_FIELDS } from '@/lib/supabase/approvals';

export async function GET() {
  const access = await getAdminAccess();
  if (!access.authorized) return NextResponse.json({ error: 'Admin access required.' }, { status: access.status });
  try {
    const approval = await getApprovalClient();
    if (!approval.client) return NextResponse.json({ error: approval.error }, { status: approval.status });
    const { data, error } = await approval.client.from('profiles').select(APPROVAL_PROFILE_FIELDS).order('created_at', { ascending: false }).limit(500);
    if (error) throw new Error();
    return NextResponse.json({ users: data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Student accounts could not be loaded. Check the server key and profiles migration.' }, { status: 503 }); }
}

import { NextResponse } from 'next/server';
import { getAdminAccess } from '@/lib/auth/admin';
import { sameOrigin } from '@/lib/auth/password.mjs';
import { getApprovalClient, APPROVAL_PROFILE_FIELDS } from '@/lib/supabase/approvals';

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const access = await getAdminAccess();
  if (!access.authorized) return NextResponse.json({ error: 'Admin access required.' }, { status: access.status });
  const { id } = await params;
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id) || !body || Object.keys(body).length !== 1 || !['suspended', 'approved'].includes(body.status)) return NextResponse.json({ error: 'A valid student ID and suspended or approved status are required.' }, { status: 400 });
  try {
    const approval = await getApprovalClient();
    if (!approval.client) return NextResponse.json({ error: approval.error }, { status: approval.status });
    const { data, error } = await approval.client.from('profiles').update({ status: body.status }).eq('id', id).eq('role', 'student').eq('status', body.status === 'approved' ? 'suspended' : 'approved').select(APPROVAL_PROFILE_FIELDS).maybeSingle();
    if (error) throw new Error();
    if (!data) return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
    return NextResponse.json({ user: data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Student access could not be updated. Please retry.' }, { status: 503 }); }
}

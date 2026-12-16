import { NextResponse } from 'next/server';
import { getAdminAccess } from '@/lib/auth/admin';
import { sameOrigin } from '@/lib/auth/password.mjs';
import { getApprovalClient, APPROVAL_PROFILE_FIELDS } from '@/lib/supabase/approvals';

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const access = await getAdminAccess();
  if (!access.authorized) return NextResponse.json({ error: 'Admin access required.' }, { status: access.status });
  const { id } = await params;
  let body: Record<string, unknown> | null = null;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  if (!UUID_RE.test(id) || !body) {
    return NextResponse.json({ error: 'Invalid student account update.' }, { status: 400 });
  }

  try {
    const approval = await getApprovalClient();
    if (!approval.client) return NextResponse.json({ error: approval.error }, { status: approval.status });

    if (Object.keys(body).length === 1 && body.action === 'reset-avatar') {
      const { data: current } = await approval.client
        .from('profiles')
        .select('id, avatar_storage_path')
        .eq('id', id)
        .eq('role', 'student')
        .maybeSingle();
      if (!current) {
        return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
      }
      if (current.avatar_storage_path) {
        await approval.client.storage.from('student-avatars').remove([current.avatar_storage_path]).catch(() => {});
      }
      const { data, error } = await approval.client
        .from('profiles')
        .update({
          avatar_storage_path: null,
          avatar_status: 'preset',
          avatar_url: null,
        })
        .eq('id', id)
        .eq('role', 'student')
        .select(APPROVAL_PROFILE_FIELDS)
        .maybeSingle();
      if (error || !data) throw new Error();
      return NextResponse.json({ user: data }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    if (Object.keys(body).length === 1 && typeof body.batch_id === 'string' && UUID_RE.test(body.batch_id)) {
      const { data: batch } = await approval.client
        .from('batches')
        .select('id, current_semester_id')
        .eq('id', body.batch_id)
        .neq('status', 'archived')
        .maybeSingle();
      if (!batch) {
        return NextResponse.json({ error: 'Batch not found.' }, { status: 404 });
      }
      const updateFields: Record<string, unknown> = { batch_id: batch.id };
      if (batch.current_semester_id) {
        const { data: sem } = await approval.client
          .from('academic_semesters')
          .select('id, semester_number')
          .eq('id', batch.current_semester_id)
          .maybeSingle();
        if (sem) {
          updateFields.current_semester_id = sem.id;
          updateFields.semester = sem.semester_number;
        }
      }
      const { data, error } = await approval.client
        .from('profiles')
        .update(updateFields)
        .eq('id', id)
        .eq('role', 'student')
        .select(APPROVAL_PROFILE_FIELDS)
        .maybeSingle();
      if (error) throw new Error();
      if (!data) return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
      return NextResponse.json({ user: data }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    if (Object.keys(body).length !== 1 || typeof body.status !== 'string' || !['suspended', 'approved'].includes(body.status)) {
      return NextResponse.json({ error: 'A valid student ID and suspended or approved status are required.' }, { status: 400 });
    }
    const { data, error } = await approval.client
      .from('profiles')
      .update({ status: body.status })
      .eq('id', id)
      .eq('role', 'student')
      .eq('status', body.status === 'approved' ? 'suspended' : 'approved')
      .select(APPROVAL_PROFILE_FIELDS)
      .maybeSingle();
    if (error) throw new Error();
    if (!data) return NextResponse.json({ error: 'Student account not found.' }, { status: 404 });
    return NextResponse.json({ user: data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Student access could not be updated. Please retry.' }, { status: 503 }); }
}

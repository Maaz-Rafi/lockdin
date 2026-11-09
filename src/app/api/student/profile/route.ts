import { NextResponse } from 'next/server';
import { getStudentAccess } from '@/lib/auth/student';
import { sameOrigin } from '@/lib/auth/password.mjs';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const access = await getStudentAccess();
  if (!access.authorized || !access.profile) return NextResponse.json({ error: 'Approved student access required.' }, { status: access.status });
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  if (!body || Object.keys(body).some(key => !['nickname', 'is_public'].includes(key)) || typeof body.nickname !== 'string' || body.nickname.trim().length > 40 || typeof body.is_public !== 'boolean') return NextResponse.json({ error: 'Only nickname (up to 40 characters) and privacy settings can be updated.' }, { status: 400 });
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from('profiles').update({ nickname: body.nickname.trim() || null, is_public: body.is_public }).eq('id', access.profile.id).select('*').single();
  if (error) return NextResponse.json({ error: 'Profile settings could not be saved.' }, { status: 503 });
  return NextResponse.json({ profile: data }, { headers: { 'Cache-Control': 'private, no-store' } });
}

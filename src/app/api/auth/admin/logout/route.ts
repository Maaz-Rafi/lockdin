import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { ADMIN_COOKIE, sameOrigin } from '@/lib/auth/password.mjs';
import { googleConfigured } from '@/lib/auth/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const store = await cookies();
  if (googleConfigured()) {
    try { await (await createServerSupabaseClient()).auth.signOut({ scope: 'local' }); }
    catch { /* Still clear local credentials when the Auth server is unavailable. */ }
  }
  store.delete(ADMIN_COOKIE);
  for (const cookie of store.getAll()) {
    if (cookie.name.startsWith('sb-') && cookie.name.includes('-auth-token')) store.delete(cookie.name);
  }
  return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
}

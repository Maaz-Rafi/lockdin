import 'server-only';
import { NextResponse } from 'next/server';
import { adminConfig, googleProviderEnabled } from './admin';
import { effectiveOrigin, sameOrigin } from './password.mjs';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export async function startGoogleLogin(request: Request, admin: boolean) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  if ((admin && !adminConfig().email) || !await googleProviderEnabled()) {
    return NextResponse.json({ error: admin ? 'Google sign-in is not configured. Use your admin password, or enable the Google provider in Supabase.' : 'Google sign-in is not configured yet. Please contact the website administrator.' }, { status: 503 });
  }
  try {
    const supabase = await createServerSupabaseClient();
    const callback = `${effectiveOrigin(request) || new URL(request.url).origin}/auth/callback${admin ? '?next=/admin' : ''}`;
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callback, queryParams: { prompt: 'select_account' } } });
    if (error || !data.url) throw new Error();
    return NextResponse.json({ url: data.url }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Google sign-in is unavailable. Please try again later.' }, { status: 503 }); }
}

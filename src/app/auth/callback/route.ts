import { NextResponse } from 'next/server';
import { adminConfig, googleConfigured, safeAdminDestination } from '@/lib/auth/admin';
import { effectiveOrigin, isAllowedGoogleUser } from '@/lib/auth/password.mjs';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { studentDecision } from '@/lib/auth/student-policy.mjs';
import { destination as studentHome } from '@/lib/auth/door';
import { doorContext } from '@/lib/learning/server';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = effectiveOrigin(request) || url.origin;
  const adminFlow = url.searchParams.get('next') !== null;
  const failed = () => NextResponse.redirect(new URL(adminFlow ? '/admin-login?error=google' : '/login?error=google', origin));
  const code = url.searchParams.get('code');
  if (!code || url.searchParams.has('error') || !googleConfigured()) return failed();
  try {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return failed();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) return failed();
    if (adminFlow && !isAllowedGoogleUser(user, adminConfig().email)) {
      await supabase.auth.signOut({ scope: 'local' });
      return NextResponse.redirect(new URL('/admin-login?error=forbidden', origin));
    }
    let destination = adminFlow ? safeAdminDestination(url.searchParams.get('next')) : '/dashboard';
    if (!adminFlow) {
      const { data: before } = await supabase.from('profiles').select('college_verified_at').eq('id', user.id).maybeSingle();
      if (before?.college_verified_at) {
        // This account moved to its college email. Gmail does not open it any more.
        await supabase.auth.signOut({ scope: 'local' });
        return NextResponse.redirect(new URL('/login?error=moved', origin));
      }
      const { error: activationError } = await supabase.rpc('activate_my_google_profile');
      if (activationError) return failed();
      const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
      const decision = studentDecision(user, profile, Boolean(profileError));
      destination = decision.authorized ? await studentHome(doorContext().db, user.id) : '/access-pending';
    }
    const response = NextResponse.redirect(new URL(destination, origin));
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  } catch { return failed(); }
}

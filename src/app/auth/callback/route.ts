import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { adminConfig, googleConfigured, safeAdminDestination } from '@/lib/auth/admin';
import { effectiveOrigin, isAllowedGoogleUser } from '@/lib/auth/password.mjs';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { COMMUNITY_INVITE_COOKIE, communityInviteDestination, studentDecision } from '@/lib/auth/student-policy.mjs';
import { readGuideSettings } from '@/lib/guide/server';
import { resolveStudentMode } from '@/lib/guide/mode.mjs';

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
      const { error: activationError } = await supabase.rpc('activate_my_google_profile');
      if (activationError) return failed();
      const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
      const decision = studentDecision(user, profile, Boolean(profileError));
      if (!decision.authorized) destination = '/access-pending';
      else {
        const inviteDest = communityInviteDestination((await cookies()).get(COMMUNITY_INVITE_COOKIE)?.value);
        if (inviteDest) {
          destination = inviteDest;
        } else {
          const guideSettings = await readGuideSettings();
          const modeState = resolveStudentMode({ profile, guideSettings });
          destination = modeState.mode === 'guide' ? '/guide' : '/dashboard';
        }
      }
    }
    const response = NextResponse.redirect(new URL(destination, origin));
    if (!adminFlow) response.cookies.delete(COMMUNITY_INVITE_COOKIE);
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('Referrer-Policy', 'no-referrer');
    return response;
  } catch { return failed(); }
}

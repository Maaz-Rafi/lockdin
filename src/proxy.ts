import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { ADMIN_COOKIE, effectiveOrigin, isAllowedGoogleUser, isHttpsRequest, verifyPasswordSession } from '@/lib/auth/password.mjs';
import { COMMUNITY_INVITE_COOKIE, communityInvite, isStudentPath, studentDecision } from '@/lib/auth/student-policy.mjs';
import { authFetch } from '@/lib/supabase/request';

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const host = (request.headers.get('host') || request.nextUrl.hostname || '').split(':')[0].toLowerCase();
  if (
    process.env.VERCEL_ENV &&
    host === 'www.tapmi-lockd.in' &&
    ['GET', 'HEAD'].includes(request.method) &&
    !path.startsWith('/api/') &&
    !path.startsWith('/auth/')
  ) {
    return NextResponse.redirect(new URL(`https://tapmi-lockd.in${path}${request.nextUrl.search}`), 308);
  }
  const nonCanonicalHost = Boolean(process.env.VERCEL_ENV && host.endsWith('.vercel.app'));
  const adminPage = path === '/admin' || path.startsWith('/admin/');
  const adminApi = path === '/api/admin' || path.startsWith('/api/admin/');
  const studentPage = isStudentPath(path);
  const studentApi = path === '/api/student' || path.startsWith('/api/student/') || path === '/api/study-companion' || path.startsWith('/api/study-companion/');
  const protectedAdmin = adminPage || adminApi;
  // Both student pages and /api/student/* + /api/study-companion/* handlers verify
  // studentContext() / hubContext() themselves; skipping duplicate remote auth + profile
  // queries here cuts two intercontinental round-trips per API request.
  void studentApi;
  const protectedStudent = false;
  const pending = path === '/access-pending';
  const sessionPage = pending || path === '/login' || path === '/signup' || path.startsWith('/verify/') || path === '/admin-login';
  let response = NextResponse.next({ request });
  const cacheHeaders: Record<string, string> = {};
  const finish = (result: NextResponse) => {
    for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
    for (const [key, value] of Object.entries(cacheHeaders)) result.headers.set(key, value);
    result.headers.set('Cache-Control', 'private, no-store');
    if (nonCanonicalHost) result.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return result;
  };
  const baseOrigin = effectiveOrigin(request) || request.url;
  const denyAdmin = (status: 401 | 403) => finish(adminApi
    ? NextResponse.json({ error: status === 403 ? 'Admin access denied.' : 'Admin sign-in required.' }, { status })
    : NextResponse.redirect(new URL(status === 403 ? '/admin-login?error=forbidden' : '/admin-login', baseOrigin)));
  const denyStudent = (status: number) => {
    if (studentApi) return finish(NextResponse.json({ error: 'Approved student access required.' }, { status }));
    const redirect = finish(NextResponse.redirect(new URL(status === 401 ? '/login?error=session' : '/access-pending', baseOrigin)));
    if (status === 401 && path === '/community') {
      const invite = communityInvite(request.nextUrl.searchParams.get('room'), request.nextUrl.searchParams.get('invite'));
      if (invite) redirect.cookies.set(COMMUNITY_INVITE_COOKIE, invite, {httpOnly:true, sameSite:'lax', secure:isHttpsRequest(request), path:'/', maxAge:900});
      redirect.headers.set('Referrer-Policy','no-referrer');
    }
    return redirect;
  };
  const config = { email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(), passwordHash: process.env.ADMIN_PASSWORD_HASH || '', secret: process.env.ADMIN_SESSION_SECRET || '' };
  if (protectedAdmin && verifyPasswordSession(request.cookies.get(ADMIN_COOKIE)?.value, config)) return finish(response);
  if (!protectedAdmin && !protectedStudent && !sessionPage) {
    if (nonCanonicalHost) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return studentPage ? finish(response) : response;
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes('your-project-id')) {
    if (protectedAdmin) return denyAdmin(401);
    if (protectedStudent) return denyStudent(503);
    return finish(response);
  }
  try {
    const supabase = createServerClient(url, key, { global: { fetch: authFetch }, cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies, headers) {
        cookies.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.assign(cacheHeaders, headers);
      },
    } });
    const { data: { user }, error } = await supabase.auth.getUser();
    if (protectedAdmin) {
      if (error || !user) return denyAdmin(401);
      return isAllowedGoogleUser(user, config.email) ? finish(response) : denyAdmin(403);
    }
    if (sessionPage) return finish(response);
    if (error || !user) return denyStudent(401);
    const { data: profile, error: lookupError } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
    const decision = studentDecision(user, profile, Boolean(lookupError));
    return decision.authorized ? finish(response) : denyStudent(decision.status);
  } catch {
    if (protectedAdmin) return denyAdmin(401);
    if (sessionPage) return finish(response);
    return denyStudent(503);
  }
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };

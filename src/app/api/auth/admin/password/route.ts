import { NextResponse } from 'next/server';
import { adminConfig } from '@/lib/auth/admin';
import { ADMIN_COOKIE, SESSION_SECONDS, checkPassword, createLoginLimiter, issuePasswordSession, passwordConfigured, sameOrigin } from '@/lib/auth/password.mjs';

const limiter = createLoginLimiter();

export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const config = adminConfig();
  if (!passwordConfigured(config)) return NextResponse.json({ error: 'Admin password is not configured. Run npm run admin:password locally.' }, { status: 503 });
  const retryAfter = limiter.attempt();
  if (retryAfter) return NextResponse.json({ error: 'Too many attempts. Try again later.' }, { status: 429, headers: { 'Retry-After': String(retryAfter) } });
  if (Number(request.headers.get('content-length')) > 4096) return NextResponse.json({ error: 'Request too large.' }, { status: 413 });
  let password;
  try { ({ password } = await request.json()); }
  catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  if (!await checkPassword(password, config.passwordHash)) return NextResponse.json({ error: 'Incorrect admin password.' }, { status: 401 });
  limiter.reset();
  const response = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(ADMIN_COOKIE, issuePasswordSession(config), {
    httpOnly: true, secure: new URL(request.url).protocol === 'https:', sameSite: 'lax', path: '/', maxAge: SESSION_SECONDS,
  });
  return response;
}

// ============================================
// LOCKD.IN — Next.js Route Protection Middleware
// Enforces role-based access, student approval, and session refresh.
// ============================================

import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Static assets and internal routes bypass
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.includes('.') ||
    pathname === '/favicon.ico'
  ) {
    return NextResponse.next();
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // In local test / unconfigured mode without Supabase credentials, allow exploration
  if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes('your-project-id')) {
    // If attempting to access /admin, we can let them inspect or test with demo session
    return NextResponse.next();
  }

  // Create SSR client if configured
  try {
    const { createServerClient } = await import('@supabase/ssr');
    let response = NextResponse.next({
      request: {
        headers: request.headers,
      },
    });

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    // 1. Admin route protection
    if (pathname.startsWith('/admin')) {
      if (!user) {
        const url = request.nextUrl.clone();
        url.pathname = '/login';
        url.searchParams.set('redirect', pathname);
        return NextResponse.redirect(url);
      }

      // Check role in profiles
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, status')
        .eq('id', user.id)
        .single();

      if (!profile || profile.role !== 'admin' || profile.status !== 'approved') {
        const url = request.nextUrl.clone();
        url.pathname = '/dashboard';
        return NextResponse.redirect(url);
      }
    }

    // 2. Student protected routes
    const isStudentRoute =
      pathname.startsWith('/dashboard') ||
      pathname.startsWith('/subjects') ||
      pathname.startsWith('/vault') ||
      pathname.startsWith('/prompts') ||
      pathname.startsWith('/rescue-kit') ||
      pathname.startsWith('/toppers') ||
      pathname.startsWith('/doubts') ||
      pathname.startsWith('/quiz') ||
      pathname.startsWith('/arena') ||
      pathname.startsWith('/leaderboard') ||
      pathname.startsWith('/offline-packs') ||
      pathname.startsWith('/profile') ||
      pathname.startsWith('/settings');

    if (isStudentRoute) {
      if (!user) {
        const url = request.nextUrl.clone();
        url.pathname = '/login';
        url.searchParams.set('redirect', pathname);
        return NextResponse.redirect(url);
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('status')
        .eq('id', user.id)
        .single();

      // If registered but pending admin verification, redirect to access-pending
      if (profile && profile.status === 'pending') {
        const url = request.nextUrl.clone();
        url.pathname = '/access-pending';
        return NextResponse.redirect(url);
      }
    }

    // 3. Login page redirect if already authenticated and approved
    if (pathname === '/login' && user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('status')
        .eq('id', user.id)
        .single();

      if (profile?.status === 'approved') {
        const url = request.nextUrl.clone();
        url.pathname = '/dashboard';
        return NextResponse.redirect(url);
      }
    }

    return response;
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};


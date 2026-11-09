import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { ADMIN_COOKIE, isAllowedGoogleUser, verifyPasswordSession, safeAdminDestination } from './password.mjs';

export function adminConfig() {
  return {
    email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    passwordHash: process.env.ADMIN_PASSWORD_HASH || '',
    secret: process.env.ADMIN_SESSION_SECRET || '',
  };
}

export function googleConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL
    && !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('your-project-id')
    && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export async function googleProviderEnabled() {
  if (!googleConfigured()) return false;
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
      cache: 'no-store', signal: AbortSignal.timeout(5000),
    });
    return response.ok && (await response.json()).external?.google === true;
  } catch { return false; }
}

export type AdminAccess = { authorized: true; email: string; method: 'password' | 'google' }
  | { authorized: false; status: 401 | 403 };

export async function getAdminAccess(): Promise<AdminAccess> {
  const config = adminConfig();
  const cookieStore = await cookies();
  if (verifyPasswordSession(cookieStore.get(ADMIN_COOKIE)?.value, config)) {
    return { authorized: true, email: config.email, method: 'password' };
  }
  if (!googleConfigured() || !config.email) return { authorized: false, status: 401 };
  try {
    const supabase = await createServerSupabaseClient();
    // getUser validates against the Auth server; browser-provided session claims are insufficient.
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return { authorized: false, status: 401 };
    if (!isAllowedGoogleUser(user, config.email)) return { authorized: false, status: 403 };
    return { authorized: true, email: config.email, method: 'google' };
  } catch { return { authorized: false, status: 401 }; }
}

export async function requireAdmin() {
  const access = await getAdminAccess();
  if (!access.authorized) redirect('/admin-login');
  return access;
}

export { safeAdminDestination };

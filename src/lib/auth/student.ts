import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { sharedRead } from '@/lib/learning/shared-read';
import { googleConfigured } from './admin';
import { studentDecision } from './student-policy.mjs';
import type { Profile } from '@/types';

type Access = ReturnType<typeof studentDecision> & { profile: Profile | null; email: string | null };
const unavailable: Access = { authorized: false, status: 503, reason: 'unavailable', profile: null, email: null };

/** The student id written in a login token. Only a hint for what to read: nothing is trusted until Supabase has checked the token. */
function claimedId(token: string): string {
  try {
    return String(JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')).sub ?? '');
  } catch {
    return '';
  }
}

async function readAccess(supabase: SupabaseClient, token: string): Promise<Access> {
  // Both ask Supabase about the same token, so neither has to wait for the other.
  const [{ data: { user }, error }, { data: profile, error: profileError }] = await Promise.all([
    supabase.auth.getUser(token),
    supabase.from('profiles').select('*').eq('id', claimedId(token)).maybeSingle(),
  ]);
  if (error || !user) return { ...studentDecision(null, null), profile: null, email: null };
  return { ...studentDecision(user, profile, Boolean(profileError)), profile: profile as Profile | null, email: user.email ?? null };
}

/** `onClaim` hears whose login this says it is, before that has been checked. Only for starting a read early. */
export async function getStudentAccess(onClaim?: (id: string) => void): Promise<Access> {
  if (!googleConfigured()) return unavailable;
  try {
    const supabase = await createServerSupabaseClient();
    // Reads the cookie, and renews the login when it has run out.
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (!token) return { ...studentDecision(null, null), profile: null, email: null };
    const claimed = onClaim ? claimedId(token) : '';
    if (/^[0-9a-f-]{36}$/i.test(claimed)) onClaim?.(claimed);
    const access = await sharedRead(`access:${token}`, () => readAccess(supabase, token));
    return { ...access, profile: access.profile && { ...access.profile } };
  } catch { return unavailable; }
}

export async function requireApprovedStudent() {
  const access = await getStudentAccess();
  if (!access.authorized || !access.profile) {
    if (access.status === 401) redirect('/login?error=session');
    redirect('/access-pending');
  }
  return access.profile;
}

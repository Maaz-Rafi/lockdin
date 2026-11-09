import 'server-only';
import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { googleConfigured } from './admin';
import { studentDecision } from './student-policy.mjs';
import type { Profile } from '@/types';

export async function getStudentAccess() {
  if (!googleConfigured()) return { authorized: false, status: 503, reason: 'unavailable', profile: null, email: null };
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return { ...studentDecision(null, null), profile: null, email: null };
    const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
    return { ...studentDecision(user, profile, Boolean(profileError)), profile: profile as Profile | null, email: user.email ?? null };
  } catch { return { authorized: false, status: 503, reason: 'unavailable', profile: null, email: null }; }
}

export async function requireApprovedStudent() {
  const access = await getStudentAccess();
  if (!access.authorized || !access.profile) {
    if (access.status === 401) redirect('/login?error=session');
    redirect('/access-pending');
  }
  return access.profile;
}

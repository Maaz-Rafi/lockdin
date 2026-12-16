import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getAdminAccess } from '@/lib/auth/admin';
import { authFetch } from './request';

export const APPROVAL_PROFILE_FIELDS = 'id,email,full_name,nickname,avatar_url,avatar_key,avatar_status,semester,batch_id,current_semester_id,role,status,onboarding_completed,is_public,created_at,updated_at';

type ApprovalClientResult = { client: SupabaseClient; status: 200; error: null }
  | { client: null; status: 401 | 403 | 503; error: string };

/** Only approval routes use this factory. Authenticate before even reading privileged configuration. */
export async function getApprovalClient(): Promise<ApprovalClientResult> {
  const access = await getAdminAccess();
  if (!access.authorized) return { client: null, status: access.status, error: 'Admin access required.' };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { client: null, status: 503, error: 'Approval management is not configured. Set SUPABASE_SERVICE_ROLE_KEY privately in .env.local and restart the server.' };
  return {
    client: createClient(url, key, {
      global: { fetch: authFetch },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false, debug: false },
    }),
    status: 200, error: null,
  };
}

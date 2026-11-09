// ============================================
// LOCKD.IN — Supabase Server Client
// ============================================

import { createServerClient } from '@supabase/ssr';
import 'server-only';
import { cookies } from 'next/headers';
import { authFetch } from './request';

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: authFetch },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // This can be ignored in Server Components
            // as long as we have middleware refreshing sessions
          }
        },
      },
    }
  );
}

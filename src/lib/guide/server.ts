import 'server-only';
import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { studentContext } from '@/lib/learning/server';
import { resolveStudentMode } from './mode.mjs';

function privateGuideClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, debug: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}

export interface GuideSettings {
  enabled: boolean;
  rollout_at: string;
  motion_default: 'full' | 'reduced' | 'off';
  updated_at?: string;
  updated_by?: string | null;
}

export async function readGuideSettings(db?: SupabaseClient): Promise<GuideSettings> {
  try {
    const client = db ?? privateGuideClient();
    if (!client) {
      return { enabled: false, rollout_at: new Date().toISOString(), motion_default: 'full' };
    }
    const { data, error } = await client
      .from('guide_settings')
      .select('enabled, rollout_at, motion_default, updated_at, updated_by')
      .eq('singleton', true)
      .maybeSingle();

    if (error || !data) {
      return {
        enabled: false,
        rollout_at: new Date().toISOString(),
        motion_default: 'full',
      };
    }

    return {
      enabled: Boolean(data.enabled),
      rollout_at: String(data.rollout_at || new Date().toISOString()),
      motion_default:
        data.motion_default === 'reduced' || data.motion_default === 'off'
          ? data.motion_default
          : 'full',
      updated_at: data.updated_at,
      updated_by: data.updated_by,
    };
  } catch {
    return {
      enabled: false,
      rollout_at: new Date().toISOString(),
      motion_default: 'full',
    };
  }
}

export async function guideContext() {
  const base = await studentContext();
  const guideSettings = await readGuideSettings(base.db);
  const modeState = resolveStudentMode({
    profile: base.profile,
    guideSettings,
  });

  return {
    ...base,
    guideSettings,
    modeState,
  };
}

export function guideDisabledResponse() {
  return NextResponse.json(
    { error: 'Guide Mode is currently disabled by administrators.', code: 'GUIDE_DISABLED' },
    { status: 403, headers: { 'Cache-Control': 'private, no-store' } },
  );
}

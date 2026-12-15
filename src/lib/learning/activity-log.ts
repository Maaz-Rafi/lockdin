import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ACTIVITY_FEATURES,
  ACTIVITY_STATUSES,
  filterActivityMetadata,
  sanitizeActivitySummary,
} from './activity-analytics.mjs';

export type ActivityFeature =
  | 'ai_study_companion'
  | 'quiz_arena'
  | 'battle_arena'
  | 'doubt_drop'
  | 'rescue_kit'
  | 'notes_vault_view'
  | 'notes_download'
  | 'community'
  | 'guide_mode'
  | 'other';

export type ActivityStatus = 'completed' | 'failed' | 'blocked_limit' | 'pending';

export interface LogActivityInput {
  userId?: string | null;
  feature: ActivityFeature;
  action: string;
  status: ActivityStatus;
  summary?: string | null;
  costInr?: number | null;
  durationMs?: number | null;
  correlationId?: string | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * Server-only central activity telemetry logger.
 * Never fails core student operations if logging is temporarily unavailable,
 * while surfacing write failures to server logs for monitoring.
 */
export async function logActivity(db: SupabaseClient, input: LogActivityInput): Promise<void> {
  try {
    const feature = ACTIVITY_FEATURES.includes(input.feature) ? input.feature : 'other';
    const status = ACTIVITY_STATUSES.includes(input.status) ? input.status : 'completed';
    const action = sanitizeActivitySummary(input.action || 'activity', 80) || 'activity';
    const summary = sanitizeActivitySummary(input.summary ?? '', 120);
    const correlationId = input.correlationId
      ? sanitizeActivitySummary(input.correlationId, 160).replace(/\s+/g, '_')
      : null;
    const costInr =
      typeof input.costInr === 'number' && Number.isFinite(input.costInr) && input.costInr >= 0
        ? Number(input.costInr.toFixed(4))
        : null;
    const durationMs =
      typeof input.durationMs === 'number' && Number.isFinite(input.durationMs) && input.durationMs >= 0
        ? Math.round(input.durationMs)
        : null;

    const payload = {
      user_id: input.userId ?? null,
      feature,
      action,
      status,
      summary,
      cost_inr: costInr,
      duration_ms: durationMs,
      correlation_id: correlationId,
      metadata: filterActivityMetadata(input.metadata ?? {}),
    };

    const query = correlationId
      ? db.from('activity_log').upsert(payload, { onConflict: 'correlation_id', ignoreDuplicates: true })
      : db.from('activity_log').insert(payload);

    const { error } = await query;
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error('activity_log write failed', {
        code: error.code ?? null,
        feature,
        action,
        status,
      });
    }
  } catch (err) {
    console.error('activity_log unexpected failure', {
      message: err instanceof Error ? err.message : 'unknown',
      feature: input.feature,
      action: input.action,
    });
  }
}

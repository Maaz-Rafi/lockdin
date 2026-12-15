import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sanitizeBatchInsights } from './batch-insights.mjs';

export async function readSafeBatchInsights(
  db: SupabaseClient,
  { days = 7, subjectId = null }: { days?: number; subjectId?: string | null } = {},
) {
  const { data, error } = await db.rpc('guide_batch_insights', {
    p_days: days,
    p_subject_id: subjectId,
  });

  if (error || !data) {
    return sanitizeBatchInsights({ cohortSize: 0, thresholdMet: false, topics: [] });
  }

  return sanitizeBatchInsights(data);
}

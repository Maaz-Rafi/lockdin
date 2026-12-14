import { body, failure, json, LearningError, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import {
  isEligiblePresenceAccount,
  PRESENCE_CHANNEL_TOPIC,
  PRESENCE_STALE_MS,
} from '@/lib/presence/logic.mjs';
import { deriveOpaquePresenceKey } from '@/lib/presence/server.mjs';

function presenceSecret() {
  return process.env.ADMIN_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

async function readActiveCount(db: Awaited<ReturnType<typeof studentContext>>['db']) {
  const cutoff = new Date(Date.now() - PRESENCE_STALE_MS).toISOString();
  const { count, error } = await db
    .from('student_presence_sessions')
    .select('presence_key', { count: 'exact', head: true })
    .eq('is_active', true)
    .gte('last_seen_at', cutoff);
  if (error) return null;
  return count ?? 0;
}

export async function GET() {
  try {
    const context = await studentContext();
    const eligibility = isEligiblePresenceAccount(context.profile);
    const activeCount = await readActiveCount(context.db);
    if (!eligibility.eligible) {
      return json({
        eligible: false,
        reason: eligibility.reason,
        channel: PRESENCE_CHANNEL_TOPIC,
        presenceKey: null,
        activeCount,
      });
    }
    const presenceKey = deriveOpaquePresenceKey(context.profile.id, presenceSecret());
    return json({
      eligible: true,
      channel: PRESENCE_CHANNEL_TOPIC,
      presenceKey,
      activeCount,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const context = await studentContext();
    const eligibility = isEligiblePresenceAccount(context.profile);
    if (!eligibility.eligible) {
      return json({ eligible: false, activeCount: await readActiveCount(context.db) });
    }
    await rateLimit(context.db, `presence:${context.profile.id}`, 30, 60);
    const input = await body(request, 256);
    if (typeof input.active !== 'boolean') {
      throw new LearningError(400, 'Presence heartbeat requires active state.');
    }
    const presenceKey = deriveOpaquePresenceKey(context.profile.id, presenceSecret());
    const { error } = await context.db
      .from('student_presence_sessions')
      .upsert(
        {
          presence_key: presenceKey,
          is_active: input.active,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'presence_key' },
      );
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      throw new LearningError(503, 'Presence state could not be updated.');
    }
    return json({
      eligible: true,
      activeCount: await readActiveCount(context.db),
    });
  } catch (error) {
    return failure(error);
  }
}

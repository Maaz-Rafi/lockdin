import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { validateFreeLaunchInput } from '@/lib/billing/free-launch.mjs';

const actions = ['free-launch-save', 'free-launch-end'];

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const [campaign, audit] = await Promise.all([
      db.from('membership_campaign')
        .select('singleton,enabled,title,description,starts_at,expires_at,duration_days').single(),
      db.from('membership_audit').select('id,actor,action,created_at,detail')
        .in('action', actions).order('id', { ascending: false }).limit(20),
    ]);
    if (campaign.error || audit.error) {
      throw new LearningError(503, 'Free Launch controls need the approved staging database migration.');
    }
    return json({ campaign: campaign.data, audit: audit.data, asOf: Date.now() });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 4096);
    if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input.action !== 'string') {
      throw new LearningError(400, 'Check the Free Launch settings and try again.');
    }
    if (input.action === 'save') {
      const settings = validateFreeLaunchInput(input.settings);
      if (!settings) throw new LearningError(400, 'Check the title, start date, and duration.');
      const { data, error } = await db.rpc('free_launch_save', {
        p_actor: actor,
        p_title: settings.title,
        p_description: settings.description,
        p_starts_at: settings.startsAt,
        p_duration_days: settings.durationDays,
        p_enabled: settings.enabled,
      });
      if (error) throw new LearningError(503, 'Free Launch settings could not be saved.');
      return json({ campaign: data });
    }
    if (input.action === 'end') {
      const { data, error } = await db.rpc('free_launch_end', { p_actor: actor });
      if (error) throw new LearningError(503, 'Free Launch could not be ended.');
      return json({ campaign: data });
    }
    throw new LearningError(400, 'Invalid Free Launch action.');
  } catch (error) { return failure(error); }
}

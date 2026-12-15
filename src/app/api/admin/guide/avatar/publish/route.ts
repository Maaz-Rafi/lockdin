import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { publishAvatarConfig, readAdminAvatarState } from '@/lib/guide/avatar-server';

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 8192)) as Record<string, unknown>;
    const current = await readAdminAvatarState(db);
    const manifest =
      input.manifest && typeof input.manifest === 'object'
        ? (input.manifest as Record<string, unknown>)
        : current.config.manifest;
    if (!manifest) throw new LearningError(400, 'Manifest is required.');

    const updated = await publishAvatarConfig(db, actor, {
      enabled: typeof input.enabled === 'boolean' ? input.enabled : current.config.enabled,
      motion_intensity:
        input.motion_intensity === 'off' ||
        input.motion_intensity === 'low' ||
        input.motion_intensity === 'normal'
          ? input.motion_intensity
          : current.config.motion_intensity,
      teaser_enabled:
        typeof input.teaser_enabled === 'boolean'
          ? input.teaser_enabled
          : current.config.teaser_enabled,
      manifest,
      note: typeof input.note === 'string' ? input.note : 'Published manifest',
    });
    return json({ settings: updated });
  } catch (error) {
    return failure(error);
  }
}

import { adminContext, body, failure, json, LearningError } from '@/lib/learning/server';
import { publishAvatarConfig, readAdminAvatarState } from '@/lib/guide/avatar-server';

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    return json(await readAdminAvatarState(db));
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = (await body(request, 8192)) as Record<string, unknown>;
    const current = await readAdminAvatarState(db);

    const enabled =
      typeof input.enabled === 'boolean' ? input.enabled : current.config.enabled;
    const motionIntensity =
      input.motion_intensity === 'off' ||
      input.motion_intensity === 'low' ||
      input.motion_intensity === 'normal'
        ? input.motion_intensity
        : current.config.motion_intensity;
    const teaserEnabled =
      typeof input.teaser_enabled === 'boolean'
        ? input.teaser_enabled
        : current.config.teaser_enabled;
    const manifest =
      input.manifest && typeof input.manifest === 'object'
        ? (input.manifest as Record<string, unknown>)
        : current.config.manifest;

    if (!manifest) throw new LearningError(400, 'Invalid avatar manifest.');

    const updated = await publishAvatarConfig(db, actor, {
      enabled,
      motion_intensity: motionIntensity,
      teaser_enabled: teaserEnabled,
      manifest,
      note: typeof input.note === 'string' ? input.note : 'Settings update',
    });

    return json({ settings: updated });
  } catch (error) {
    return failure(error);
  }
}

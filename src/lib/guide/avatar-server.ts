import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { audit, LearningError } from '@/lib/learning/server';
import {
  mergeAvatarManifestWithFallback,
  validateAvatarManifest,
  validateAvatarUpload,
} from './avatar.mjs';
import { LOCKIE_DEFAULT_MANIFEST, LOCKIE_VARIANTS } from './lockie.mjs';

function publicSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, debug: false },
  });
}

export async function readPublicAvatarConfig(db?: SupabaseClient) {
  try {
    const client = db ?? publicSupabaseClient();
    if (!client) {
      return {
        enabled: true,
        motion_intensity: 'normal' as const,
        teaser_enabled: false,
        manifest: LOCKIE_DEFAULT_MANIFEST,
      };
    }
    const { data, error } = await client
      .from('guide_avatar_settings')
      .select('enabled, motion_intensity, teaser_enabled, active_manifest')
      .eq('singleton', true)
      .maybeSingle();

    if (error || !data) {
      return {
        enabled: true,
        motion_intensity: 'normal' as const,
        teaser_enabled: false,
        manifest: LOCKIE_DEFAULT_MANIFEST,
      };
    }

    return {
      enabled: data.enabled !== false,
      motion_intensity:
        data.motion_intensity === 'off' || data.motion_intensity === 'low'
          ? (data.motion_intensity as 'off' | 'low')
          : ('normal' as const),
      teaser_enabled: Boolean(data.teaser_enabled),
      manifest: mergeAvatarManifestWithFallback(data.active_manifest),
    };
  } catch {
    return {
      enabled: true,
      motion_intensity: 'normal' as const,
      teaser_enabled: false,
      manifest: LOCKIE_DEFAULT_MANIFEST,
    };
  }
}

export async function readAdminAvatarState(db: SupabaseClient) {
  const [config, assetsRes, versionsRes] = await Promise.all([
    readPublicAvatarConfig(db),
    db
      .from('guide_avatar_asset_versions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40),
    db
      .from('guide_avatar_manifest_versions')
      .select('*')
      .order('version', { ascending: false })
      .limit(25),
  ]);

  return {
    config,
    assets: assetsRes.data ?? [],
    manifestVersions: versionsRes.data ?? [],
  };
}

export async function uploadAvatarAsset(
  db: SupabaseClient,
  actor: string,
  {
    stateKey,
    filename,
    mimeType,
    bytes,
  }: {
    stateKey: string;
    filename: string;
    mimeType: string;
    bytes: Uint8Array;
  },
) {
  if (!LOCKIE_VARIANTS.includes(stateKey)) {
    throw new LearningError(400, 'Choose a valid Lockie state or variant.');
  }

  const check = validateAvatarUpload({ filename, mimeType, bytes }) as {
    ok: boolean;
    reason?: string;
    width?: number;
    height?: number;
  };
  if (!check.ok || !check.width || !check.height) {
    throw new LearningError(400, check.reason || 'Invalid WebP avatar upload.');
  }

  const storagePath = `versions/${Date.now()}-${stateKey}.webp`;
  const { error: uploadErr } = await db.storage
    .from('lockie-avatars')
    .upload(storagePath, bytes, {
      contentType: 'image/webp',
      cacheControl: '31536000',
      upsert: false,
    });

  if (uploadErr) {
    throw new LearningError(503, `Storage upload failed: ${uploadErr.message}`);
  }

  const { data: urlData } = db.storage.from('lockie-avatars').getPublicUrl(storagePath);
  const publicUrl = urlData?.publicUrl ?? storagePath;

  const { data: saved, error: dbErr } = await db
    .from('guide_avatar_asset_versions')
    .insert({
      state_key: stateKey,
      storage_path: storagePath,
      public_url: publicUrl,
      mime_type: 'image/webp',
      file_size: bytes.length,
      width: check.width,
      height: check.height,
      uploaded_by: actor,
    })
    .select('*')
    .single();

  if (dbErr) throw dbErr;
  await audit(db, actor, 'guide.avatar.upload', `lockie:${stateKey}`, `Uploaded ${storagePath}`);
  return saved;
}

export async function publishAvatarConfig(
  db: SupabaseClient,
  actor: string,
  {
    enabled,
    motion_intensity,
    teaser_enabled,
    manifest,
    note = '',
  }: {
    enabled: boolean;
    motion_intensity: 'off' | 'low' | 'normal';
    teaser_enabled: boolean;
    manifest: Record<string, unknown>;
    note?: string;
  },
) {
  const merged = mergeAvatarManifestWithFallback(manifest);
  const check = validateAvatarManifest(merged);
  if (!check.ok) {
    throw new LearningError(
      400,
      `Avatar manifest is missing canonical states: ${check.missingStates.join(', ')}`,
    );
  }

  const { data: latest } = await db
    .from('guide_avatar_manifest_versions')
    .select('version')
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion = Number(latest?.version ?? 0) + 1;

  await db.from('guide_avatar_manifest_versions').insert({
    version: nextVersion,
    manifest: merged,
    enabled,
    motion_intensity,
    published_by: actor,
    note: note.slice(0, 200),
  });

  const { data: updated, error } = await db
    .from('guide_avatar_settings')
    .upsert(
      {
        singleton: true,
        enabled,
        motion_intensity,
        teaser_enabled,
        active_manifest: merged,
        updated_by: actor,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'singleton' },
    )
    .select('*')
    .single();

  if (error) throw error;
  await audit(db, actor, 'guide.avatar.publish', 'guide_avatar_settings', `Published v${nextVersion}`);
  return updated;
}

export async function rollbackAvatarManifest(
  db: SupabaseClient,
  actor: string,
  versionId: string,
) {
  const { data: target, error } = await db
    .from('guide_avatar_manifest_versions')
    .select('*')
    .eq('id', versionId)
    .maybeSingle();

  if (error || !target) {
    throw new LearningError(404, 'Avatar manifest version not found.');
  }

  const current = await readPublicAvatarConfig(db);
  return publishAvatarConfig(db, actor, {
    enabled: Boolean(target.enabled),
    motion_intensity:
      target.motion_intensity === 'off' || target.motion_intensity === 'low'
        ? target.motion_intensity
        : 'normal',
    teaser_enabled: current.teaser_enabled,
    manifest: target.manifest as Record<string, unknown>,
    note: `Rollback to v${target.version}`,
  });
}

import { NextResponse } from 'next/server';
import { sameOrigin } from '@/lib/auth/password.mjs';
import { isValidAvatarKey, defaultAvatarKeyForSeed } from '@/lib/auth/avatars';
import { sanitizeAndNormalizeAvatar } from '@/lib/auth/avatar-upload';
import { studentContext, rateLimit } from '@/lib/learning/server';

const AVATAR_BUCKET = 'student-avatars';
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export async function GET(request: Request) {
  try {
    const context = await studentContext();
    const userId = new URL(request.url).searchParams.get('user')?.trim() || '';
    if (!UUID_RE.test(userId)) {
      return NextResponse.json({ error: 'Invalid user identifier.' }, { status: 400 });
    }
    const { data: target } = await context.db
      .from('profiles')
      .select('avatar_storage_path, avatar_status')
      .eq('id', userId)
      .maybeSingle();

    if (!target || target.avatar_status !== 'approved' || !target.avatar_storage_path) {
      return NextResponse.json({ error: 'Avatar not found.' }, { status: 404 });
    }

    const download = await context.db.storage
      .from(AVATAR_BUCKET)
      .download(target.avatar_storage_path, {}, { signal: request.signal });

    if (download.error || !download.data) {
      return NextResponse.json({ error: 'Avatar unavailable.' }, { status: 404 });
    }

    const buf = new Uint8Array(await download.data.arrayBuffer());
    return new NextResponse(buf, {
      headers: {
        'Content-Type': 'image/webp',
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  try {
    const { db, profile } = await studentContext();
    await rateLimit(db, `avatar-upload:${profile.id}`, 12, 3600);

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Select a PNG, JPEG, or WebP image file.' }, { status: 400 });
    }

    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const cleanWebp = await sanitizeAndNormalizeAvatar(rawBytes);

    const storagePath = `avatars/${profile.id}/${Date.now()}.webp`;
    const upload = await db.storage.from(AVATAR_BUCKET).upload(storagePath, cleanWebp, {
      contentType: 'image/webp',
      upsert: false,
    });
    if (upload.error) {
      return NextResponse.json({ error: 'Avatar storage unavailable.' }, { status: 503 });
    }

    if (profile.avatar_storage_path && profile.avatar_storage_path !== storagePath) {
      await db.storage.from(AVATAR_BUCKET).remove([profile.avatar_storage_path]).catch(() => {});
    }

    const avatarUrl = `/api/student/avatar?user=${profile.id}&v=${Date.now()}`;
    const { data: updated, error } = await db
      .from('profiles')
      .update({
        avatar_storage_path: storagePath,
        avatar_status: 'approved',
        avatar_url: avatarUrl,
      })
      .eq('id', profile.id)
      .select('*')
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: 'Could not save uploaded avatar.' }, { status: 503 });
    }

    return NextResponse.json({ profile: updated }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Avatar upload failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  try {
    const { db, profile } = await studentContext();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    let nextKey = profile.avatar_key || defaultAvatarKeyForSeed(profile.id);
    if (body.action !== 'reset') {
      if (!isValidAvatarKey(body.avatar_key)) {
        return NextResponse.json({ error: 'Choose one of the 16 preset avatars.' }, { status: 400 });
      }
      nextKey = String(body.avatar_key).trim();
    }

    if (profile.avatar_storage_path) {
      await db.storage.from(AVATAR_BUCKET).remove([profile.avatar_storage_path]).catch(() => {});
    }

    const { data: updated, error } = await db
      .from('profiles')
      .update({
        avatar_key: nextKey,
        avatar_storage_path: null,
        avatar_status: 'preset',
        avatar_url: null,
      })
      .eq('id', profile.id)
      .select('*')
      .single();

    if (error || !updated) {
      return NextResponse.json({ error: 'Could not update preset avatar.' }, { status: 503 });
    }

    return NextResponse.json({ profile: updated }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return NextResponse.json({ error: 'Could not update avatar.' }, { status: 503 });
  }
}

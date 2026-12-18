import { studentDisplayName } from '@/lib/auth/display-name';
import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError, studentContext } from '@/lib/learning/server';
import { studyUuid } from '@/lib/learning/study-sources';
import type { Person } from './shared';

export const spaces = 'id,kind,slug,name,description,category,subject_id,chapter_id,owner_id,visibility,posting,capacity,sort_order,archived_at,topic';
export const mediaFields = 'id,filename,kind,state,page_count,bytes,expires_at';
export const messageFields = 'id,space_id,author_id,request_id,body,parent_id,created_at,edited_at,deleted_at,pinned,official,poll_options,vault_resource_id';
export const sha256 = (input: string) => createHash('sha256').update(input).digest('hex');
export const inviteToken = () => randomBytes(32).toString('base64url');

export function uuid(value: unknown, label = 'record') {
  if (typeof value !== 'string' || !studyUuid.test(value))
    throw new LearningError(400, `Choose a valid ${label}.`);
  return value;
}
export function plain(value: unknown, max: number, label: string, required = false) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length > max || (required && !text)) throw new LearningError(400, `Check the ${label} (up to ${max} characters).`);
  return text;
}
export function oneOf<T extends string>(value: unknown, options: readonly T[], label: string): T {
  const item = options.find(option => option === value);
  if (!item) throw new LearningError(400, `Choose a valid ${label}.`);
  return item;
}
export function integer(value: unknown, min: number, max: number, label: string) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw new LearningError(400, `Choose ${label} between ${min} and ${max}.`);
  return value;
}
export function value<T>(result: { data: T; error: { code?: string; message: string } | null }) {
  if (result.error) {
    const code = result.error.code;
    if (code === 'P0002') throw new LearningError(404, result.error.message);
    if (code === '42501') throw new LearningError(403, result.error.message);
    if (code === '22023' || code === '23514') throw new LearningError(400, result.error.message);
    if (code === '23505') throw new LearningError(409, 'This value is already in use.');
    throw result.error;
  }
  return result.data;
}
export function required<T>(result: { data: T; error: { code?: string; message: string } | null }): NonNullable<T> {
  const data = value(result);
  if (data == null) throw new LearningError(503, 'Community data is unavailable.');
  return data;
}
export async function verifyAccess(db: SupabaseClient, student: string, space?: string) {
  const allowed = value(await db.rpc('hub_access', { p_student: student, p_space: space ?? null }));
  if (!allowed) throw new LearningError(space ? 404 : 403,
    space ? 'This discussion is unavailable.' : 'Community is unavailable for your account. Check your subscription or contact an administrator.',
    space ? 'HUB_SPACE_UNAVAILABLE' : 'HUB_ACCESS_REQUIRED');
}
export async function hubContext() {
  const context = await studentContext();
  await verifyAccess(context.db, context.profile.id);
  return context;
}
export type HubContext = Awaited<ReturnType<typeof hubContext>>;
export async function discussionSpace(context: HubContext, id: string) {
  await verifyAccess(context.db, context.profile.id, id);
  const record = value(await context.db.from('hub_spaces').select(spaces).eq('id', id).is('archived_at', null).maybeSingle());
  if (!record) throw new LearningError(404, 'This discussion is unavailable.');
  return record;
}
export async function posting(context: HubContext, id: string) {
  const [space, restriction] = await Promise.all([
    discussionSpace(context, id),
    context.db.from('hub_restrictions').select('muted_until').eq('student_id', context.profile.id).maybeSingle(),
  ]);
  const muted = value(restriction)?.muted_until;
  if (space.posting === 'staff' || (muted && Date.parse(muted) > Date.now()))
    throw new LearningError(403, 'Posting is disabled for this discussion.');
  return space;
}

export async function people(db: SupabaseClient, ids: (string | null)[]): Promise<Map<string, Person>> {
  const keys = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!keys.length) return new Map();
  const [profiles, preferences] = await Promise.all([
    db.from('profiles').select('id,full_name,nickname,email,avatar_key,avatar_url,avatar_status').in('id', keys),
    db.from('hub_preferences').select('student_id,handle').in('student_id', keys),
  ]);
  const handles = new Map((value(preferences) ?? []).map(p => [p.student_id,p.handle]));
  return new Map((value(profiles) ?? []).map(p => {
    const handle = handles.get(p.id) ?? null;
    let avatar: string | null = null;
    const rawUrl = typeof p.avatar_url === 'string' ? p.avatar_url : '';
    if (p.avatar_status === 'approved' && rawUrl.startsWith('/api/student/avatar')) {
      avatar = rawUrl;
    } else {
      try {
        const url = new URL(rawUrl);
        if (url.protocol === 'https:' && (url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com')))
          avatar = url.href;
      } catch {}
    }
    return [p.id, {
      id: p.id,
      name: studentDisplayName(p),
      handle,
      avatar,
      avatarKey: p.avatar_key ?? null,
      avatarUrl: p.avatar_status === 'approved' ? p.avatar_url ?? null : null,
      avatarStatus: (p.avatar_status as Person['avatarStatus']) ?? 'preset',
    }];
  }));
}

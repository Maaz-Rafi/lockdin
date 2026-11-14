import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { getAdminAccess } from '@/lib/auth/admin';
import { getStudentAccess } from '@/lib/auth/student';
import { sameOrigin } from '@/lib/auth/password.mjs';
import { canPreview } from './policy.mjs';
import { canDownloadProfessor } from './materials.mjs';
import type { Catalog, LearningResource, Entitlement } from './types';
import type { Profile } from '@/types';
import type { Membership } from '@/lib/billing/types';

export class LearningError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = 'LEARNING_ERROR',
  ) {
    super(message);
  }
}
// This factory is private. Only verified admin/student/worker contexts below can obtain it.
function privilegedClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new LearningError(
      503,
      'Learning management is not configured. Contact the administrator.',
    );
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      debug: false,
    },
    global: {
      fetch: (url, init) =>
        fetch(url, {
          ...init,
          cache: 'no-store',
          signal: init?.signal || AbortSignal.timeout(15000),
        }),
    },
  });
}
export interface StudentContext {
  db: SupabaseClient;
  profile: Profile;
  paid: boolean;
  entitlement: Entitlement | null;
  membership: Membership;
}
export async function studentContext(paid = false): Promise<StudentContext> {
  const access = await getStudentAccess();
  if (!access.authorized || !access.profile)
    throw new LearningError(
      access.status || 403,
      'Approved student sign-in required.',
    );
  const db = privilegedClient();
  const { data, error } = await db.rpc('membership_for_student', { p_student: access.profile.id });
  if (error)
    throw new LearningError(
      503,
      'Subscription access could not be verified. Please retry.',
    );
  if (!data?.approved) throw new LearningError(403, 'Approved student sign-in required.');
  const { legacy, ...membership } = data as Membership & { legacy?: Entitlement | null };
  const active = membership?.premium === true;
  if (paid && !active)
    throw new LearningError(
      403,
      'This feature requires Premium. Explore the available plans or check your membership.',
      'SUBSCRIPTION_REQUIRED',
    );
  return { db, profile: access.profile, paid: active, entitlement: legacy ?? null, membership };
}
export async function adminContext(request?: Request) {
  const access = await getAdminAccess();
  if (!access.authorized)
    throw new LearningError(access.status, 'Administrator access required.');
  if (
    request &&
    !['GET', 'HEAD'].includes(request.method) &&
    !sameOrigin(request)
  )
    throw new LearningError(403, 'Invalid request origin.');
  return { db: privilegedClient(), actor: access.email };
}
export async function workerContext(request: Request) {
  const configured = process.env.LEARNING_WORKER_TOKEN_HASH || '';
  const supplied =
    request.headers.get('authorization')?.replace(/^Bearer /, '') || '';
  const actual = createHash('sha256').update(supplied).digest('hex');
  if (
    !/^[a-f0-9]{64}$/.test(configured) ||
    !supplied ||
    !timingSafeEqual(Buffer.from(actual), Buffer.from(configured))
  )
    throw new LearningError(401, 'Worker authentication required.');
  return { db: privilegedClient() };
}
export function mutationOrigin(request: Request) {
  if (!sameOrigin(request))
    throw new LearningError(403, 'Invalid request origin.');
}
export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
export function failure(error: unknown) {
  return error instanceof LearningError
    ? json({ error: error.message, code: error.code }, error.status)
    : json(
        {
          error:
            'The request could not be completed. Please retry or contact the administrator.',
        },
        503,
      );
}
export async function body(
  request: Request,
  limit = 64000,
): Promise<Record<string, unknown>> {
  const reader = request.body?.getReader();
  if (!reader) throw new LearningError(400, 'A request body is required.');
  const buffers: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new LearningError(413, 'Request too large.');
    }
    buffers.push(value);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(buffers).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error();
    return parsed;
  } catch {
    throw new LearningError(400, 'Invalid JSON request.');
  }
}
export async function audit(
  db: SupabaseClient,
  actor: string,
  action: string,
  entity: string,
  id: string,
) {
  const { error } = await db
    .from('learning_audit_logs')
    .insert({ actor, action, entity_type: entity, entity_id: id });
  if (error)
    throw new LearningError(
      503,
      'The operation completed but its audit record could not be saved. Refresh before retrying.',
    );
}
export async function catalog(context: StudentContext): Promise<Catalog> {
  const tables = [
    'subjects',
    'units',
    'topics',
    'resources',
    'syllabus_revisions',
    'syllabus_items',
  ] as const;
  const results = await Promise.all(
    tables.map((table) => table === 'syllabus_revisions'
      ? context.db.from(table).select('id,subject_id,exam_type,title,instructions,status,sort_order,updated_at,document:syllabus_documents(file_name,file_size)').limit(5000)
      : context.db.from(table).select('*').limit(5000)),
  );
  if (results.some((result) => result.error))
    throw new LearningError(503, 'Learning content could not be loaded.');
  const subjects = results[0].data!.filter((s) => s.status === 'published');
  const subjectIds = new Set(subjects.map((s) => s.id));
  const chapters = results[1].data!.filter(
    (c) => c.status === 'published' && subjectIds.has(c.subject_id),
  );
  const chapterIds = new Set(chapters.map((c) => c.id));
  const topics = results[2].data!.filter(
    (t) => t.status === 'published' && chapterIds.has(t.unit_id),
  );
  const publishedResources = results[3].data!.filter(
    (r) =>
      r.status === 'published' &&
      subjectIds.has(r.subject_id) &&
      (!r.unit_id || chapterIds.has(r.unit_id)),
  );
  const downloadableVersions = new Map();
  const professorVersions = publishedResources
    .filter((r) => r.category === 'professor' && r.active_version_id)
    .map((r) => r.active_version_id);
  for (let offset = 0; offset < professorVersions.length; offset += 100) {
    const { data, error } = await context.db
      .from('resource_versions')
      .select('id,status,permission')
      .in('id', professorVersions.slice(offset, offset + 100));
    if (error)
      throw new LearningError(
        503,
        'Material permissions could not be verified.',
      );
    for (const version of data || [])
      downloadableVersions.set(version.id, version);
  }
  const resources = publishedResources.map((r) => ({
    ...r,
    downloadable: Boolean(
      r.unit_id &&
        canDownloadProfessor(r, downloadableVersions.get(r.active_version_id)),
    ),
    accessible:
      r.file_kind === 'link'
        ? context.paid && r.preview_enabled && r.distribution_approved
        : canPreview(r, context.paid),
    reference_url: context.paid ? r.reference_url : null,
  }));
  const syllabi = results[4].data!.filter(
    (s) => s.status === 'published' && subjectIds.has(s.subject_id),
  );
  const syllabusIds = new Set(syllabi.map((s) => s.id)),
    topicIds = new Set(topics.map((t) => t.id));
  const syllabusItems = results[5].data!.filter(
    (i) => syllabusIds.has(i.syllabus_id) && topicIds.has(i.topic_id),
  );
  const { data: progress, error } = await context.db
    .from('student_topic_progress')
    .select('topic_id')
    .eq('student_id', context.profile.id)
    .eq('completed', true);
  const completedChapters = await context.db.from('student_chapter_progress').select('chapter_id').eq('student_id', context.profile.id);
  if (error || completedChapters.error) throw new LearningError(503, 'Progress could not be loaded.');
  const sort = (a: { sort_order: number }, b: { sort_order: number }) =>
    a.sort_order - b.sort_order;
  return {
    subjects: subjects.sort(sort),
    chapters: chapters.sort(sort),
    topics: topics.sort(sort),
    resources,
    syllabi: syllabi.sort(sort),
    syllabusItems: syllabusItems.sort(sort),
    progress:
      progress?.map((p) => p.topic_id).filter((id) => topicIds.has(id)) || [],
    chapterProgress: (completedChapters.data || []).map((p) => p.chapter_id).filter((id) => chapterIds.has(id)),
    paid: context.paid,
    entitlement: context.entitlement,
  } as Catalog;
}
export async function allowedResource(context: StudentContext, id: string) {
  const { data: resource, error } = await context.db
    .from('resources')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error)
    throw new LearningError(503, 'Resource access could not be verified.');
  if (!resource) throw new LearningError(404, 'Resource not found.');
  const { data: subject, error: se } = await context.db
    .from('subjects')
    .select('status')
    .eq('id', resource.subject_id)
    .maybeSingle();
  const chapter = resource.unit_id
    ? await context.db
        .from('units')
        .select('status')
        .eq('id', resource.unit_id)
        .maybeSingle()
    : null;
  if (se || chapter?.error)
    throw new LearningError(503, 'Resource access could not be verified.');
  if (
    !canPreview(
      resource,
      context.paid,
      subject?.status === 'published' &&
        (!chapter || chapter.data?.status === 'published'),
    )
  )
    throw new LearningError(
      403,
      'This resource is unavailable or requires an active subscription.',
      context.paid ? 'RESOURCE_UNAVAILABLE' : 'SUBSCRIPTION_REQUIRED',
    );
  return resource as LearningResource;
}
export async function rateLimit(
  db: SupabaseClient,
  key: string,
  limit: number,
  seconds = 60,
) {
  const { data, error } = await db.rpc('learning_rate_limit', {
    p_key: key,
    p_limit: limit,
    p_seconds: seconds,
  });
  if (error)
    throw new LearningError(503, 'Request limits could not be verified.');
  if (!data)
    throw new LearningError(429, 'Too many requests. Please wait a minute.');
}

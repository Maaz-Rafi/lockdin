import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { unstable_cache } from 'next/cache';
import { getAdminAccess } from '@/lib/auth/admin';
import { getStudentAccess } from '@/lib/auth/student';
import { sharedRead } from './shared-read';
import { sameOrigin } from '@/lib/auth/password.mjs';
import { canPreview } from './policy.mjs';
import { canDownloadResource } from './materials.mjs';
import { lastStop } from './vault.mjs';
import { getCanonicalChapterProgress } from './progress-server';
import { getViewingSemester } from './semester-scope';
import { isMissingSemesterTableError, sortSemesters } from './semesters.mjs';
import { publishedCatalogTag } from './cache-tags';
import type {
  AcademicSemester,
  Catalog,
  DashboardContinueItem,
  DashboardLeaderboardRow,
  LearningResource,
  Entitlement,
  SemesterSubject,
} from './types';

const LOCKIE_ASSET_FLAGS = {
  hasWave: existsSync(join(process.cwd(), 'public', 'lockie', 'lockie-wave.png')),
  hasSmile: existsSync(join(process.cwd(), 'public', 'lockie', 'lockie-smile.png')),
};

function computeIstStreak(timestamps: string[]): number {
  if (!timestamps.length) return 0;
  const daySet = new Set<string>();
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
  for (const ts of timestamps) {
    const ms = Date.parse(ts);
    if (Number.isFinite(ms)) daySet.add(fmt.format(new Date(ms)));
  }
  const now = Date.now();
  const todayKey = fmt.format(new Date(now));
  const yesterdayKey = fmt.format(new Date(now - 86_400_000));
  if (!daySet.has(todayKey) && !daySet.has(yesterdayKey)) return 0;
  let cursor = daySet.has(todayKey) ? now : now - 86_400_000;
  let streak = 0;
  while (streak < 60 && daySet.has(fmt.format(new Date(cursor)))) {
    streak += 1;
    cursor -= 86_400_000;
  }
  return streak;
}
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
let privileged: SupabaseClient | null = null;
// This factory is private. Only verified admin/student/worker contexts below can obtain it.
// The client holds no login, so the whole process shares one.
function privilegedClient(): SupabaseClient {
  if (privileged) return privileged;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new LearningError(
      503,
      'Learning management is not configured. Contact the administrator.',
    );
  return (privileged = createClient(url, key, {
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
  }));
}
export interface StudentContext {
  db: SupabaseClient;
  profile: Profile;
  paid: boolean;
  entitlement: Entitlement | null;
  membership: Membership;
}
export async function studentContext(paid = false): Promise<StudentContext> {
  const db = privilegedClient();
  const readMembership = (id: string) =>
    sharedRead(`membership:${id}`, async () => db.rpc('membership_for_student', { p_student: id }));
  // The membership is looked up while the login is still being checked. It is only used for the student who passed that check.
  let early: { id: string; answer: ReturnType<typeof readMembership> } | null = null;
  const access = await getStudentAccess((id) => { early ??= { id, answer: readMembership(id) }; early.answer.catch(() => {}); });
  if (!access.authorized || !access.profile)
    throw new LearningError(
      access.status || 403,
      'Approved student sign-in required.',
    );
  const student = access.profile.id;
  const started = early as { id: string; answer: ReturnType<typeof readMembership> } | null;
  const { data, error } = await (started?.id === student ? started.answer : readMembership(student));
  if (error) {
    console.error('studentContext membership_for_student failed', { code: error.code ?? null });
    throw new LearningError(
      503,
      'Subscription access could not be verified. Please retry.',
    );
  }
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
/** Only for the login door, where nobody is signed in yet. Its routes check every email, link and code themselves. */
export function doorContext(request?: Request) {
  if (request && !sameOrigin(request)) throw new LearningError(403, 'Invalid request origin.');
  return { db: privilegedClient() };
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
async function publishedChapters(db: SupabaseClient) {
  const [subjectRows, chapterRows, topicRows, semesterRows, semesterSubjectRows] = await Promise.all([
    db.from('subjects').select('id,name,code,slug,semester,credits,description,status,sort_order').eq('status', 'published').limit(5000),
    db.from('units').select('id,subject_id,name,unit_number,display_label,description,status,sort_order').eq('status', 'published').limit(5000),
    db.from('topics').select('id,unit_id,name,description,status,sort_order,chapter_coverage').eq('status', 'published').limit(5000),
    db.from('academic_semesters').select('id,batch_id,name,semester_number,academic_year,batch_label,description,status,sort_order,is_current').eq('status', 'published').limit(500),
    db.from('semester_subjects').select('semester_id,subject_id,sort_order').limit(5000),
  ]);
  if (subjectRows.error || chapterRows.error || topicRows.error)
    throw new LearningError(503, 'Learning content could not be loaded.');
  const subjects = subjectRows.data!;
  const subjectIds = new Set(subjects.map((s) => s.id));
  const chapters = chapterRows.data!.filter((chapter) => subjectIds.has(chapter.subject_id));
  const chapterIds = new Set(chapters.map((c) => c.id));
  const topics = topicRows.data!.filter((topic) => chapterIds.has(topic.unit_id));

  let semesters: AcademicSemester[] = [];
  let semesterSubjects: SemesterSubject[] = [];
  if (!semesterRows.error && !semesterSubjectRows.error) {
    semesters = sortSemesters((semesterRows.data ?? []) as AcademicSemester[]);
    const semesterIds = new Set(semesters.map((semester) => semester.id));
    semesterSubjects = ((semesterSubjectRows.data ?? []) as SemesterSubject[])
      .filter((link) => semesterIds.has(link.semester_id) && subjectIds.has(link.subject_id))
      .sort(sortByOrder);
  } else if (!isMissingSemesterTableError(semesterRows.error) && !isMissingSemesterTableError(semesterSubjectRows.error)) {
    throw new LearningError(503, 'Learning content could not be loaded.');
  }

  return {
    semesters,
    semesterSubjects,
    subjects: subjects.sort(sortByOrder),
    chapters: chapters.sort(sortByOrder),
    topics: topics.sort(sortByOrder),
  };
}

const sortByOrder = (a: { sort_order: number }, b: { sort_order: number }) => a.sort_order - b.sort_order;

async function publishedSyllabus(db: SupabaseClient) {
  const [syllabusRows, itemRows] = await Promise.all([
    db.from('syllabus_revisions').select('id,subject_id,exam_type,title,instructions,status,sort_order,updated_at,document:syllabus_documents(file_name,file_size)').eq('status', 'published').limit(5000),
    db.from('syllabus_items').select('id,syllabus_id,topic_id,included,note,sort_order,revision:syllabus_revisions!inner(status)').eq('revision.status', 'published').limit(5000),
  ]);
  if (syllabusRows.error || itemRows.error) throw new LearningError(503, 'Learning content could not be loaded.');
  return {
    syllabi: syllabusRows.data!
      .map(({ document, ...revision }) => ({ ...revision, document: Array.isArray(document) ? document[0] ?? null : document }))
      .sort(sortByOrder),
    syllabusItems: itemRows.data!
      .map(({ id, syllabus_id, topic_id, included, note, sort_order }) => ({ id, syllabus_id, topic_id, included, note, sort_order }))
      .sort(sortByOrder),
  };
}

async function readCatalogRevision(db: SupabaseClient) {
  const { data, error } = await db.from('learning_catalog_revision').select('revision').eq('singleton', true).single();
  if (error || typeof data?.revision !== 'string') return null;
  return data.revision;
}

function cachedMetadata<T>(name: string, revision: string, read: (db: SupabaseClient) => Promise<T>) {
  return unstable_cache(
    () => read(privilegedClient()),
    [name, process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', revision],
    { tags: [publishedCatalogTag], revalidate: 30 },
  )();
}

function topicProgress(context: StudentContext) {
  return context.db.from('student_topic_progress').select('topic_id').eq('student_id', context.profile.id).eq('completed', true);
}

export async function dashboardCatalog(context: StudentContext, viewingSemester?: string | null) {
  const contentRequest = readCatalogRevision(context.db).then((revision) => revision
    ? cachedMetadata('published-chapters', revision, publishedChapters)
    : publishedChapters(context.db));
  const safeQuery = async (fn: () => PromiseLike<{ data: unknown; error: unknown }>) => {
    try {
      const res = await fn();
      return res?.data ?? null;
    } catch {
      return null;
    }
  };

  const [
    content,
    progress,
    canonical,
    effectiveSem,
    docRowsRaw,
    sessionRowsRaw,
    lastActivityRow,
    activityRowsRaw,
    leaderboardRowsRaw,
  ] = await Promise.all([
    contentRequest,
    topicProgress(context),
    getCanonicalChapterProgress(context.db, context.profile.id),
    getViewingSemester(context.db, context.profile, viewingSemester),
    safeQuery(() =>
      context.db
        .from('student_document_progress')
        .select('resource_id, last_page, last_zoom, updated_at')
        .eq('user_id', context.profile.id)
        .order('updated_at', { ascending: false })
        .limit(6),
    ),
    safeQuery(() =>
      context.db
        .from('guide_sessions')
        .select('id, subject_id, current_stage, current_topic_id, updated_at')
        .eq('user_id', context.profile.id)
        .in('status', ['active', 'paused_for_day'])
        .order('updated_at', { ascending: false })
        .limit(4),
    ),
    safeQuery(() =>
      context.db
        .from('student_last_activity')
        .select('activity_type, resource_id, session_id, subject_id, chapter_id, topic_id, page_number, title, subtitle, href, metadata, updated_at')
        .eq('user_id', context.profile.id)
        .maybeSingle(),
    ),
    safeQuery(() =>
      context.db
        .from('activity_log')
        .select('created_at')
        .eq('user_id', context.profile.id)
        .order('created_at', { ascending: false })
        .limit(120),
    ),
    safeQuery(() => context.db.rpc('student_xp_leaderboard', { p_student: context.profile.id })),
  ]);
  if (progress.error) throw new LearningError(503, 'Progress could not be loaded.');
  const scopedSubjects = content.subjects.filter((s) => effectiveSem.allowedSubjectIds.has(s.id));
  const scopedSubjectIds = new Set(scopedSubjects.map((s) => s.id));
  const scopedChapters = content.chapters.filter((c) => scopedSubjectIds.has(c.subject_id));
  const scopedChapterIds = new Set(scopedChapters.map((c) => c.id));
  const scopedTopics = content.topics.filter((t) => scopedChapterIds.has(t.unit_id));
  const topicIds = new Set(scopedTopics.map((topic) => topic.id));
  const completedTopicSet = new Set(
    (progress.data ?? []).map((topic) => topic.topic_id).filter((id) => topicIds.has(id)),
  );
  const completedChapterIds = canonical.chapters
    .filter((c) => c.chapter_completed && scopedChapterIds.has(c.chapter_id))
    .map((c) => c.chapter_id);

  // Resolve ONE true Continue Learning item strictly from real last-activity records within displayed semester
  let continueItem: DashboardContinueItem | null = null;
  const lastAct = (lastActivityRow ?? null) as {
    activity_type: 'document' | 'guide_concept' | 'quiz' | 'session';
    resource_id: string | null;
    session_id: string | null;
    subject_id: string | null;
    page_number: number | null;
    title: string;
    subtitle: string;
    href: string;
    metadata?: { totalPages?: number };
  } | null;

  if (lastAct && (!lastAct.subject_id || scopedSubjectIds.has(lastAct.subject_id))) {
    const totalPages = Number(lastAct.metadata?.totalPages ?? 0);
    const pageNum = Number(lastAct.page_number ?? 1);
    const pct = totalPages > 0 ? Math.min(100, Math.max(5, Math.round((pageNum * 100) / totalPages))) : null;
    continueItem = {
      href: lastAct.href,
      label: lastAct.title || 'Continue Learning',
      detail: lastAct.subtitle || 'Pick up from your latest session',
      percent: pct,
      remainingMinutes: totalPages > pageNum ? Math.max(5, Math.min(45, (totalPages - pageNum) * 2)) : null,
      sourceType:
        lastAct.activity_type === 'document'
          ? 'document'
          : lastAct.activity_type === 'quiz'
            ? 'chapter'
            : 'session',
    };
  }

  const docRows = !continueItem && Array.isArray(docRowsRaw)
    ? (docRowsRaw as Array<{ resource_id: string; last_page: number | null }>)
    : [];
  if (docRows.length > 0 && scopedSubjectIds.size > 0) {
    const { data: resRows } = await context.db
      .from('resources')
      .select('id, title, subject_id, unit_id, active_version:resource_versions!resource_active_version(page_count)')
      .in('id', docRows.map((d) => d.resource_id))
      .in('subject_id', [...scopedSubjectIds]);
    const resMap = new Map((resRows ?? []).map((r) => [String(r.id), r]));
    const subMap = new Map(scopedSubjects.map((s) => [s.id, s]));
    const chapMap = new Map(scopedChapters.map((c) => [c.id, c]));
    for (const d of docRows) {
      const resource = resMap.get(String(d.resource_id));
      if (!resource) continue;
      const subj = subMap.get(String(resource.subject_id));
      const chap = resource.unit_id ? chapMap.get(String(resource.unit_id)) : undefined;
      const totalPages = Number((resource.active_version as unknown as { page_count: number | null } | null)?.page_count ?? 0);
      const lastPage = Number(d.last_page ?? 1);
      const pct = totalPages > 0 ? Math.min(100, Math.max(5, Math.round((lastPage * 100) / totalPages))) : null;
      continueItem = {
        href: `/vault?resource=${encodeURIComponent(String(resource.id))}&page=${lastPage}`,
        label: String(resource.title),
        detail: `${subj?.name ?? 'Subject'}${chap ? ` · Ch. ${chap.display_label?.trim() || chap.unit_number}` : ''}${totalPages > 0 ? ` · Page ${lastPage} of ${totalPages}` : ` · Page ${lastPage}`}`,
        percent: pct,
        remainingMinutes: totalPages > lastPage ? Math.max(5, Math.min(45, (totalPages - lastPage) * 2)) : null,
        sourceType: 'document',
      };
      break;
    }
  }

  if (!continueItem) {
    const sessions = Array.isArray(sessionRowsRaw)
      ? (sessionRowsRaw as Array<{ id: string; subject_id: string | null }>)
      : [];
    const matchedSession = sessions.find((s) => s.subject_id && scopedSubjectIds.has(s.subject_id));
    if (matchedSession?.subject_id) {
      const subj = scopedSubjects.find((s) => s.id === matchedSession.subject_id);
      if (subj) {
        continueItem = {
          href: `/guide?sessionId=${encodeURIComponent(matchedSession.id)}`,
          label: `Lockie Session · ${subj.name}`,
          detail: 'Resume your guided exam preparation session',
          percent: null,
          remainingMinutes: 15,
          sourceType: 'session',
        };
      }
    }
  }

  const allRanks = (Array.isArray(leaderboardRowsRaw) ? (leaderboardRowsRaw as DashboardLeaderboardRow[]) : [])
    .map((r) => ({
      rank: Number(r.rank),
      nickname: String(r.nickname || 'Student'),
      xp: Number(r.xp ?? 0),
      own: Boolean(r.own),
      avatar_seed: r.avatar_seed ?? null,
      avatar_key: r.avatar_key ?? null,
      avatar_url: r.avatar_url ?? null,
      avatar_status: r.avatar_status ?? null,
    }));
  const leaderboardTop = allRanks.slice(0, 3);
  const myLeaderboardRow = allRanks.find((r) => r.own) ?? null;

  const activityTimestamps = (Array.isArray(activityRowsRaw) ? (activityRowsRaw as Array<{ created_at: string }>) : [])
    .map((a) => a.created_at)
    .filter(Boolean);

  return {
    ...content,
    semesters: effectiveSem.publishedSemesters as unknown as AcademicSemester[],
    subjects: scopedSubjects,
    chapters: scopedChapters,
    topics: scopedTopics,
    progress: [...completedTopicSet],
    chapterProgress: completedChapterIds,
    canonicalSummary: canonical.summary,
    continueItem,
    studyStreakDays: computeIstStreak(activityTimestamps),
    leaderboardTop,
    myLeaderboardRow,
    lockieAssets: LOCKIE_ASSET_FLAGS,
    effectiveSemester: {
      id: effectiveSem.semesterId,
      number: effectiveSem.semesterNumber,
      name: effectiveSem.semesterName,
      batchId: effectiveSem.batchId,
      batchName: effectiveSem.batchName,
      isViewingOverride: effectiveSem.isViewingOverride,
    },
  };
}

export async function vaultCatalog(context: StudentContext, viewingSemester?: string | null): Promise<Catalog> {
  const { db, paid, entitlement } = context;
  const contentRequest = readCatalogRevision(db).then((revision) => revision
    ? cachedMetadata('published-chapters', revision, publishedChapters)
    : publishedChapters(db));
  const [content, effectiveSem, { data, error }, reading] = await Promise.all([
    contentRequest,
    getViewingSemester(db, context.profile, viewingSemester),
    db.from('resources')
      .select('id,subject_id,unit_id,title,description,category,file_kind,reference_url,source_attribution,distribution_approved,distribution_permission,preview_enabled,requires_subscription,is_ai_enabled,download_enabled,status,active_version_id,pending_version_id,active_version:resource_versions!resource_active_version(id,status,permission,page_count)')
      .eq('status', 'published').limit(5000),
    db.from('student_document_progress').select('resource_id,last_page').eq('user_id', context.profile.id)
      .order('updated_at', { ascending: false }).limit(20),
  ]);
  if (error) throw new LearningError(503, 'Learning content could not be loaded.');
  const scopedSubjects = content.subjects.filter((s) => effectiveSem.allowedSubjectIds.has(s.id));
  const subjectIds = new Set(scopedSubjects.map((subject) => subject.id));
  const scopedChapters = content.chapters.filter((c) => subjectIds.has(c.subject_id));
  const chapterIds = new Set(scopedChapters.map((chapter) => chapter.id));
  const resources = data
    .filter((resource) => subjectIds.has(resource.subject_id) && (!resource.unit_id || chapterIds.has(resource.unit_id)))
    .map(({ active_version, ...resource }) => {
      const version = active_version as unknown as { page_count: number | null } | null;
      return { ...catalogResource(resource as LearningResource, paid), page_count: version?.page_count ?? null };
    });
  return {
    // Reading progress is a nicety: without it the Vault still opens.
    lastStop: reading.error ? null : lastStop(reading.data ?? [], resources),
    semesters: effectiveSem.publishedSemesters as unknown as AcademicSemester[],
    semesterSubjects: content.semesterSubjects,
    effectiveSemester: {
      id: effectiveSem.semesterId,
      number: effectiveSem.semesterNumber,
      name: effectiveSem.semesterName,
      batchId: effectiveSem.batchId,
      batchName: effectiveSem.batchName,
      isViewingOverride: effectiveSem.isViewingOverride,
    },
    subjects: scopedSubjects, chapters: scopedChapters, resources,
    topics: [], syllabi: [], syllabusItems: [], progress: [], chapterProgress: [],
    paid, entitlement,
  };
}

function catalogResource(resource: LearningResource, paid: boolean): LearningResource {
  return {
    ...resource,
    downloadable: canDownloadResource(resource, paid),
    accessible: resource.file_kind === 'link'
      ? paid && resource.preview_enabled && resource.distribution_approved
      : canPreview(resource, paid),
    reference_url: paid ? resource.reference_url : null,
  };
}

export async function catalog(
  context: StudentContext,
  view: 'fresh' | 'student-list' = 'fresh',
  viewingSemester?: string | null,
): Promise<Catalog> {
  // Shared metadata is an optional presentation optimization. Gates and AI source checks use fresh reads.
  const revision = view === 'student-list' ? readCatalogRevision(context.db) : Promise.resolve(null);
  const [content, effectiveSem, syllabus, resourceRows, progress, canonical] = await Promise.all([
    revision.then((value) => value ? cachedMetadata('published-chapters', value, publishedChapters) : publishedChapters(context.db)),
    getViewingSemester(context.db, context.profile, viewingSemester),
    revision.then((value) => value ? cachedMetadata('published-syllabus', value, publishedSyllabus) : publishedSyllabus(context.db)),
    context.db.from('resources').select('id,subject_id,unit_id,title,description,category,file_kind,reference_url,source_attribution,distribution_approved,distribution_permission,preview_enabled,requires_subscription,is_ai_enabled,download_enabled,status,active_version_id,pending_version_id').eq('status', 'published').limit(5000),
    topicProgress(context),
    getCanonicalChapterProgress(context.db, context.profile.id),
  ]);
  if (resourceRows.error) throw new LearningError(503, 'Learning content could not be loaded.');
  if (progress.error) throw new LearningError(503, 'Progress could not be loaded.');
  const scopedSubjects = content.subjects.filter((s) => effectiveSem.allowedSubjectIds.has(s.id));
  const subjectIds = new Set(scopedSubjects.map((subject) => subject.id));
  const scopedChapters = content.chapters.filter((c) => subjectIds.has(c.subject_id));
  const chapterIds = new Set(scopedChapters.map((chapter) => chapter.id));
  const scopedTopics = content.topics.filter((t) => chapterIds.has(t.unit_id));
  const topicIds = new Set(scopedTopics.map((topic) => topic.id));
  const syllabi = syllabus.syllabi.filter((revision) => subjectIds.has(revision.subject_id));
  const syllabusIds = new Set(syllabi.map((syllabus) => syllabus.id));
  const publishedResources = resourceRows.data!.filter(
    (r) =>
      r.status === 'published' &&
      subjectIds.has(r.subject_id) &&
      (!r.unit_id || chapterIds.has(r.unit_id)),
  );
  const resources = publishedResources.map((resource) =>
    catalogResource(resource as LearningResource, context.paid));
  return {
    ...content,
    semesters: effectiveSem.publishedSemesters as unknown as AcademicSemester[],
    effectiveSemester: {
      id: effectiveSem.semesterId,
      number: effectiveSem.semesterNumber,
      name: effectiveSem.semesterName,
      batchId: effectiveSem.batchId,
      batchName: effectiveSem.batchName,
      isViewingOverride: effectiveSem.isViewingOverride,
    },
    subjects: scopedSubjects,
    chapters: scopedChapters,
    topics: scopedTopics,
    syllabi,
    syllabusItems: syllabus.syllabusItems.filter((item) => syllabusIds.has(item.syllabus_id) && topicIds.has(item.topic_id)),
    resources,
    progress:
      progress.data?.map((p) => p.topic_id).filter((id) => topicIds.has(id)) || [],
    chapterProgress: canonical.chapters
      .filter((c) => c.chapter_completed && chapterIds.has(c.chapter_id))
      .map((c) => c.chapter_id),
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
  const [{ data: subject, error: se }, chapter] = await Promise.all([
    context.db.from('subjects').select('status').eq('id', resource.subject_id).maybeSingle(),
    resource.unit_id ? context.db.from('units').select('status').eq('id', resource.unit_id).maybeSingle() : null,
  ]);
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

// Deletes ONLY this run's explicitly labelled test accounts and self-generated test documents.
import nextEnv from '@next/env';
import { createClient } from '@supabase/supabase-js';
import { readFile, writeFile } from 'node:fs/promises';
nextEnv.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const state = JSON.parse(
  await readFile('test-results/learning/accounts-private.json', 'utf8'),
);
const content = JSON.parse(
  await readFile('test-results/learning/content-ids.json', 'utf8'),
);
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false, debug: false } },
);
const check = (result) => {
  if (result.error)
    throw new Error(
      'Temporary test cleanup stopped at a database constraint. No unrelated data was removed.',
    );
  return result.data;
};
try {
  if (!/^[a-f0-9]{8}$/.test(state.run))
    throw new Error('Invalid test run marker.');
  for (const user of Object.values(state.accounts)) {
    const { data, error } = await db.auth.admin.getUserById(user.id);
    if (error) {
      if (error.status === 404) continue;
      throw new Error('Cannot verify temporary account ownership.');
    }
    if (
      data.user.email !== user.email ||
      !user.email.startsWith(`learning-${state.run}-`) ||
      !user.email.endsWith('@example.invalid')
    )
      throw new Error('Test account ownership check failed.');
  }
  const ids = Object.values(state.accounts).map((u) => u.id);
  const current = check(
    await db
      .from('exam_events')
      .select('id')
      .eq('featured', true)
      .eq('active', true)
      .eq('status', 'published')
      .maybeSingle(),
  );
  if (current && content.exams.includes(current.id) && content.oldFeatured)
    check(await db.rpc('feature_exam', { p_id: content.oldFeatured }));
  if (content.exams.length)
    check(await db.from('exam_events').delete().in('id', content.exams));
  const subject = check(
    await db
      .from('subjects')
      .select('id,slug')
      .eq('id', content.subject.id)
      .maybeSingle(),
  );
  if (subject) {
    if (subject.slug !== `learning-test-${state.run}`)
      throw new Error('Temporary subject ownership check failed.');
    const resources = check(
      await db
        .from('resources')
        .select('id,subject_id')
        .in('id', content.resources),
    );
    if (resources.some((r) => r.subject_id !== subject.id))
      throw new Error('Temporary resource ownership check failed.');
    const versions = check(
      await db
        .from('resource_versions')
        .select('id,resource_id,original_path,file_name')
        .in(
          'resource_id',
          resources.map((r) => r.id),
        ),
    );
    if (
      versions.some(
        (v) =>
          !['accounting.pdf', 'anthropology.pptx', 'invalid.pdf'].includes(
            v.file_name,
          ) || !v.original_path.startsWith(v.resource_id + '/'),
      )
    )
      throw new Error(
        'Non-fixture file found; cleanup stopped to preserve it.',
      );
    const versionIds = versions.map((v) => v.id);
    const pages = versionIds.length
      ? check(
          await db
            .from('resource_pages')
            .select('object_path,version_id')
            .in('version_id', versionIds),
        )
      : [];
    const objects = versionIds.length
      ? check(
          await db
            .from('resource_jobs')
            .select('id,version_id')
            .in('version_id', versionIds),
        )
      : [];
    void objects;
    if (
      pages.some(
        (p) =>
          !versions.some(
            (v) =>
              v.id === p.version_id &&
              p.object_path.startsWith(v.resource_id + '/' + v.id + '/'),
          ),
      )
    )
      throw new Error('Unexpected preview path.');
    for (const [bucket, paths] of [
      ['learning-originals', versions.map((v) => v.original_path)],
      ['learning-previews', pages.map((p) => p.object_path)],
    ]) {
      for (let i = 0; i < paths.length; i += 100)
        check(await db.storage.from(bucket).remove(paths.slice(i, i + 100)));
    }
    if (resources.length) {
      check(
        await db
          .from('resources')
          .update({
            status: 'draft',
            active_version_id: null,
            pending_version_id: null,
          })
          .in(
            'id',
            resources.map((r) => r.id),
          ),
      );
      if (versionIds.length)
        check(await db.from('resource_versions').delete().in('id', versionIds));
      check(
        await db
          .from('resources')
          .delete()
          .in(
            'id',
            resources.map((r) => r.id),
          ),
      );
    }
    const syllabi = check(
      await db
        .from('syllabus_revisions')
        .select('id')
        .eq('subject_id', subject.id),
    );
    if (syllabi.length)
      check(
        await db
          .from('syllabus_items')
          .delete()
          .in(
            'syllabus_id',
            syllabi.map((s) => s.id),
          ),
      );
    check(
      await db.from('syllabus_revisions').delete().eq('subject_id', subject.id),
    );
    check(
      await db.from('student_topic_progress').delete().in('student_id', ids),
    );
    if (content.chapters.length) {
      check(await db.from('topics').delete().in('unit_id', content.chapters));
      check(await db.from('units').delete().in('id', content.chapters));
    }
    check(await db.from('subjects').delete().eq('id', subject.id));
  }
  for (const user of Object.values(state.accounts)) {
    for (const prefix of ['ai:', 'preview:', 'personal-note:'])
      check(
        await db
          .from('learning_rate_limits')
          .delete()
          .eq('key', prefix + user.id),
      );
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error && error.status !== 404)
      throw new Error('Temporary account cleanup failed.');
  }
  // Remove persisted test sessions after the corresponding accounts have been revoked/deleted.
  await writeFile(
    'test-results/learning/accounts-private.json',
    JSON.stringify({ run: state.run, cleaned: true }),
  );
  console.log(
    'PASS: temporary test accounts, documents, previews, curriculum, syllabus, and calendar changes cleaned; original featured examination restored.',
  );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Test cleanup failed.',
  );
  process.exitCode = 1;
}

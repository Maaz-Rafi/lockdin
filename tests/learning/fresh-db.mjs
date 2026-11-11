// Uses only the explicitly named, network-isolated disposable PostgreSQL container.
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
const bootstrap = `
DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF; IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF; IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF; END $$;
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text NOT NULL,raw_user_meta_data jsonb DEFAULT '{}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
`;
const names = (await readdir('supabase/migrations'))
  .filter((n) => n.endsWith('.sql'))
  .sort();
const sql =
  bootstrap +
  (
    await Promise.all(
      names.map((n) => readFile('supabase/migrations/' + n, 'utf8')),
    )
  ).join('\n') +
  `
BEGIN;
INSERT INTO auth.users(id,email) VALUES ('f0000000-0000-0000-0000-000000000001','first@example.invalid'),('f0000000-0000-0000-0000-000000000002','second@example.invalid');
UPDATE public.profiles SET status='approved';
INSERT INTO public.units(id,subject_id,name,unit_number,status) SELECT 'f1000000-0000-0000-0000-000000000001',id,'Test chapter',99,'published' FROM public.subjects ORDER BY code LIMIT 1;
INSERT INTO public.topics(id,unit_id,name,status) VALUES('f2000000-0000-0000-0000-000000000001','f1000000-0000-0000-0000-000000000001','Topic','published');
SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.sub='f0000000-0000-0000-0000-000000000001';
INSERT INTO public.student_topic_progress(student_id,topic_id,completed) VALUES('f0000000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000001',true);
DO $$ DECLARE denied boolean:=false; BEGIN
 IF (SELECT count(*) FROM public.subjects)=0 THEN RAISE EXCEPTION 'Approved catalog missing'; END IF;
 IF has_table_privilege('authenticated','public.document_chunks','SELECT') OR has_table_privilege('authenticated','public.resource_versions','SELECT') OR has_table_privilege('authenticated','public.subscription_entitlements','UPDATE') THEN RAISE EXCEPTION 'Privileged data exposed'; END IF;
 IF has_function_privilege('authenticated','public.claim_resource_job(text)','EXECUTE') THEN RAISE EXCEPTION 'Worker RPC exposed'; END IF;
 BEGIN INSERT INTO public.student_topic_progress(student_id,topic_id,completed) VALUES('f0000000-0000-0000-0000-000000000002','f2000000-0000-0000-0000-000000000001',true); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Cross-user progress mutation allowed'; END IF;
END $$;
SET LOCAL request.jwt.claim.sub='f0000000-0000-0000-0000-000000000002';
DO $$ BEGIN IF (SELECT count(*) FROM public.student_topic_progress)<>0 THEN RAISE EXCEPTION 'Cross-user progress exposed'; END IF; END $$;
RESET ROLE;
UPDATE public.profiles SET status='pending' WHERE id='f0000000-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF (SELECT count(*) FROM public.subjects)<>0 THEN RAISE EXCEPTION 'Pending account sees catalog'; END IF; END $$;
RESET ROLE; ROLLBACK;
SELECT 'fresh migrations, draft seed, profile triggers, catalog RLS, private chunks/versions, worker permissions, and personal progress isolation passed' AS result;
` + await readFile('tests/learning/chapter-materials.sql', 'utf8');
const dbName = 'lockdin_test_' + Date.now();
const create = spawnSync(
  'docker',
  [
    'exec',
    'lockdin-learning-migration-test',
    'createdb',
    '-U',
    'postgres',
    dbName,
  ],
  { encoding: 'utf8', windowsHide: true },
);
if (create.status !== 0)
  throw new Error('Could not create isolated test database.');
const result = spawnSync(
  'docker',
  [
    'exec',
    '-i',
    'lockdin-learning-migration-test',
    'psql',
    '-U',
    'postgres',
    '-d',
    dbName,
    '-v',
    'ON_ERROR_STOP=1',
  ],
  { input: sql, encoding: 'utf8', timeout: 120000, windowsHide: true },
);
if (result.status !== 0) {
  console.error(result.stderr || 'Fresh migration test failed.');
  process.exitCode = 1;
} else
  console.log(
    'PASS: ' +
      result.stdout
        .split('\n')
        .filter((line) => line.includes('fresh migrations,') || line.includes('chapter materials, version permissions'))
        .map((line) => line.trim()).join('\nPASS: '),
  );

if (/^lockdin_test_[0-9]+$/.test(dbName))
  spawnSync(
    'docker',
    [
      'exec',
      'lockdin-learning-migration-test',
      'dropdb',
      '-U',
      'postgres',
      dbName,
    ],
    { windowsHide: true },
  );

// Uses only the explicitly named, network-isolated disposable PostgreSQL container.
import { readFile, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
const bootstrap = `
DO $$ BEGIN IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF; IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF; IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF; END $$;
CREATE SCHEMA auth; CREATE SCHEMA storage;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text NOT NULL,raw_user_meta_data jsonb DEFAULT '{}',email_confirmed_at timestamptz);
CREATE TABLE auth.identities(user_id uuid REFERENCES auth.users,provider text,identity_data jsonb);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
`;
const names = (await readdir('supabase/migrations'))
  .filter((n) => n.endsWith('.sql'))
  .sort();
const launchPrelude = `
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('a0000000-0000-0000-0000-000000000001','verified@example.invalid',now()),
 ('a0000000-0000-0000-0000-000000000002','suspended@example.invalid',now()),
 ('a0000000-0000-0000-0000-000000000003','banned@example.invalid',now()),
 ('a0000000-0000-0000-0000-000000000004','unverified@example.invalid',now());
INSERT INTO auth.identities
 SELECT id,'google',jsonb_build_object('email',email,'email_verified',email NOT LIKE 'unverified%')
 FROM auth.users WHERE id::text LIKE 'a0000000%';
UPDATE public.profiles SET status='suspended' WHERE id='a0000000-0000-0000-0000-000000000002';
UPDATE public.profiles SET status='banned' WHERE id='a0000000-0000-0000-0000-000000000003';
INSERT INTO public.units(id,subject_id,name,unit_number,status)
 SELECT 'a1000000-0000-0000-0000-000000000001',id,'Completed legacy chapter',97,'draft'
 FROM public.subjects WHERE status='published' ORDER BY code LIMIT 1;
INSERT INTO public.topics(id,unit_id,name,status) VALUES
 ('a2000000-0000-0000-0000-000000000001','a1000000-0000-0000-0000-000000000001','Legacy published topic','published'),
 ('a2000000-0000-0000-0000-000000000002','a1000000-0000-0000-0000-000000000001','Legacy draft topic','draft');
UPDATE public.units SET status='published' WHERE id='a1000000-0000-0000-0000-000000000001';
INSERT INTO public.student_topic_progress(student_id,topic_id,completed)
 VALUES ('a0000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001',true);
`;
const launchAssertions = `
DO $$ BEGIN
 IF (SELECT array_agg(status ORDER BY id) FROM public.profiles WHERE id::text LIKE 'a0000000%')
   <> ARRAY['approved','suspended','banned','pending'] THEN RAISE EXCEPTION 'Google backfill failed'; END IF;
 IF NOT EXISTS (SELECT FROM public.student_chapter_progress WHERE chapter_id='a1000000-0000-0000-0000-000000000001')
   THEN RAISE EXCEPTION 'Published topic completion did not carry over'; END IF;
 IF has_table_privilege('authenticated','public.study_personal_documents','SELECT') OR
    has_table_privilege('authenticated','public.study_personal_document_chunks','SELECT') OR
    has_table_privilege('authenticated','public.student_chapter_progress','UPDATE') OR
    has_function_privilege('authenticated','public.reserve_study_document(uuid,text,text,integer)','EXECUTE') OR
    has_function_privilege('anon','public.activate_my_google_profile()','EXECUTE')
   THEN RAISE EXCEPTION 'Launch permissions exposed'; END IF;
END $$;
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at)
 VALUES ('a0000000-0000-0000-0000-000000000005','new@example.invalid',now());
INSERT INTO auth.identities VALUES ('a0000000-0000-0000-0000-000000000005','google','{"email":"new@example.invalid","email_verified":true}');
SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.sub='a0000000-0000-0000-0000-000000000005';
SELECT public.activate_my_google_profile();
RESET ROLE;
DO $$ BEGIN
 IF (SELECT status FROM public.profiles WHERE id='a0000000-0000-0000-0000-000000000005') <> 'approved'
   THEN RAISE EXCEPTION 'Verified Google sign-in did not activate'; END IF;
END $$;
ROLLBACK;
DELETE FROM public.student_chapter_progress WHERE chapter_id='a1000000-0000-0000-0000-000000000001';
DELETE FROM public.student_topic_progress WHERE topic_id='a2000000-0000-0000-0000-000000000001';
DELETE FROM public.topics WHERE unit_id='a1000000-0000-0000-0000-000000000001';
DELETE FROM public.units WHERE id='a1000000-0000-0000-0000-000000000001';
DELETE FROM auth.identities WHERE user_id::text LIKE 'a0000000%';
DELETE FROM auth.users WHERE id::text LIKE 'a0000000%';
`;
const sql =
  bootstrap +
  (
    await Promise.all(
      names.map(async (n) => {
        const migration = await readFile('supabase/migrations/' + n, 'utf8');
        return n.endsWith('_launch_sections.sql') ? launchPrelude + migration + launchAssertions : migration;
      }),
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

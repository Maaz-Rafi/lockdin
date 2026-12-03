-- Run in Supabase SQL Editor (read-only transaction) to inspect query plans for hot paths.
BEGIN;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, difficulty, status
FROM public.battle_bank
WHERE subject_id = '00000000-0000-0000-0000-000000000000'
  AND difficulty = 'medium'
  AND status = 'approved'
LIMIT 50;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, status, created_at
FROM public.ranked_battles
WHERE status IN ('waiting', 'active')
ORDER BY created_at DESC
LIMIT 50;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, title, completed, created_at
FROM public.student_tasks
WHERE student_id = '00000000-0000-0000-0000-000000000000'
  AND completed = false
ORDER BY created_at DESC
LIMIT 50;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, status, created_at
FROM public.student_feedback
WHERE status IN ('new', 'review')
ORDER BY created_at DESC
LIMIT 50;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, status, created_at
FROM public.hub_reports
WHERE status = 'open'
ORDER BY created_at DESC
LIMIT 50;

ROLLBACK;

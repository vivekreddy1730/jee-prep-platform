-- Run against a LOCAL or STAGING PostgreSQL database before and after 0010_perf_indexes.sql.
-- Compare "Execution Time" and verify Seq Scan switches to Index Scan / Index Only Scan.

-- 1. Lockdown violation count (runs on every sync_attempt RPC)
EXPLAIN (ANALYZE, BUFFERS)
SELECT count(*)::int
FROM public.violations
WHERE attempt_id = '00000000-0000-0000-0000-000000000000'
  AND kind NOT IN ('no_face', 'multi_face', 'camera_off');

-- 2. Coach dashboard recent submitted attempts
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, submitted_at, test_id
FROM public.test_attempts
WHERE student_id = '00000000-0000-0000-0000-000000000000'
  AND submitted_at IS NOT NULL
ORDER BY submitted_at DESC
LIMIT 5;

-- 3. Weekly report quiz attempts window
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, correct, total, submitted_at
FROM public.quiz_attempts
WHERE submitted_at >= now() - interval '7 days'
ORDER BY submitted_at DESC;

-- 4. Daily reminders revisions due
EXPLAIN (ANALYZE, BUFFERS)
SELECT chapter_id
FROM public.chapter_progress
WHERE student_id = '00000000-0000-0000-0000-000000000000'
  AND next_revision_on = current_date;

-- 5. Scoring lookup by test_id
EXPLAIN (ANALYZE, BUFFERS)
SELECT question_id, position
FROM public.test_questions
WHERE test_id = '00000000-0000-0000-0000-000000000000';

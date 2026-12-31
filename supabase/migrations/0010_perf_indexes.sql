-- =============================================================================
-- 0010 Performance indexes identified by auditing hot queries across src/lib/
-- Additive and non-destructive. Apply to staging/local first and verify with
-- docs/EXPLAIN-ANALYZE.sql before applying to production.
-- =============================================================================

-- Hot path: lockdown_violation_count() runs inside every sync_attempt RPC.
create index if not exists violations_attempt_kind_idx
  on public.violations (attempt_id, kind);

-- Hot path: coach dashboard latest reports & weekly report queries.
create index if not exists test_attempts_student_submitted_idx
  on public.test_attempts (student_id, submitted_at desc)
  where submitted_at is not null;

-- Hot path: buildWeeklyReport() filters quiz_attempts by submitted_at window.
create index if not exists quiz_attempts_submitted_idx
  on public.quiz_attempts (submitted_at desc)
  where submitted_at is not null;

-- Hot path: runReminders() daily revision-due query.
create index if not exists chapter_progress_student_rev_idx
  on public.chapter_progress (student_id, next_revision_on)
  where next_revision_on is not null;

-- Hot path: loadTestScoringData() and blockedQuestionIds() filter by test_id.
create index if not exists test_questions_test_idx
  on public.test_questions (test_id);

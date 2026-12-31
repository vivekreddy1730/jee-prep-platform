-- =============================================================================
-- 0002 Row Level Security
--
-- Model: clients (browser) only READ through RLS. All WRITES go through
--   * Next.js API routes (role checked, then the service-role key), or
--   * the exam RPC functions in 0003 (security definer, checks auth.uid() and time).
-- Students can never read questions, answer keys, or tests directly: the paper
-- reaches them only through the attempt API after the test opens.
-- =============================================================================

create or replace function public.auth_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.auth_role() in ('faculty', 'admin'), false)
$$;

create or replace function public.results_released(p_test_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tests where id = p_test_id and results_released_at is not null)
$$;

alter table public.roles             enable row level security;
alter table public.profiles          enable row level security;
alter table public.batches           enable row level security;
alter table public.batch_members     enable row level security;
alter table public.subjects          enable row level security;
alter table public.chapters          enable row level security;
alter table public.topics            enable row level security;
alter table public.import_jobs       enable row level security;
alter table public.questions         enable row level security;
alter table public.question_keys     enable row level security;
alter table public.question_tags     enable row level security;
alter table public.exam_patterns     enable row level security;
alter table public.tests             enable row level security;
alter table public.test_batches      enable row level security;
alter table public.test_sections     enable row level security;
alter table public.test_questions    enable row level security;
alter table public.test_attempts     enable row level security;
alter table public.attempt_snapshots enable row level security;
alter table public.responses         enable row level security;
alter table public.violations        enable row level security;
alter table public.extra_time_grants enable row level security;
alter table public.attempt_results   enable row level security;
alter table public.audit_logs        enable row level security;
alter table public.app_settings      enable row level security;
alter table public.rate_limits       enable row level security;

-- Reference data readable by any signed-in user
create policy roles_read    on public.roles    for select to authenticated using (true);
create policy subjects_read on public.subjects for select to authenticated using (true);
create policy chapters_read on public.chapters for select to authenticated using (true);
create policy topics_read   on public.topics   for select to authenticated using (true);
create policy settings_read on public.app_settings for select to authenticated using (true);

-- Profiles: own row; staff see everyone
create policy profiles_self  on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_staff on public.profiles for select to authenticated using (public.is_staff());

-- Batches: members see their batches; staff see all
create policy batches_member on public.batches for select to authenticated
  using (public.is_staff() or exists (select 1 from public.batch_members m where m.batch_id = batches.id and m.user_id = auth.uid()));
create policy batch_members_read on public.batch_members for select to authenticated
  using (public.is_staff() or user_id = auth.uid());

-- Question bank, keys, patterns, tests: staff only (students get the paper via the API)
create policy questions_staff     on public.questions      for select to authenticated using (public.is_staff());
create policy question_keys_staff on public.question_keys  for select to authenticated using (public.is_staff());
create policy question_tags_staff on public.question_tags  for select to authenticated using (public.is_staff());
create policy import_jobs_staff   on public.import_jobs    for select to authenticated using (public.is_staff());
create policy patterns_staff      on public.exam_patterns  for select to authenticated using (public.is_staff());
create policy tests_staff         on public.tests          for select to authenticated using (public.is_staff());
create policy test_batches_staff  on public.test_batches   for select to authenticated using (public.is_staff());
create policy test_sections_staff on public.test_sections  for select to authenticated using (public.is_staff());
create policy test_questions_staff on public.test_questions for select to authenticated using (public.is_staff());

-- Attempts: own; staff all
create policy attempts_own on public.test_attempts for select to authenticated
  using (student_id = auth.uid() or public.is_staff());
create policy snapshots_own on public.attempt_snapshots for select to authenticated
  using (public.is_staff() or exists (select 1 from public.test_attempts a where a.id = attempt_id and a.student_id = auth.uid()));
create policy violations_own on public.violations for select to authenticated
  using (public.is_staff() or exists (select 1 from public.test_attempts a where a.id = attempt_id and a.student_id = auth.uid()));
create policy extra_time_own on public.extra_time_grants for select to authenticated
  using (public.is_staff() or exists (select 1 from public.test_attempts a where a.id = attempt_id and a.student_id = auth.uid()));

-- Final answers and results: own, but only after results are released
create policy responses_own on public.responses for select to authenticated
  using (public.is_staff() or exists (
    select 1 from public.test_attempts a
    where a.id = attempt_id and a.student_id = auth.uid() and public.results_released(a.test_id)));
create policy results_own on public.attempt_results for select to authenticated
  using (public.is_staff() or exists (
    select 1 from public.test_attempts a
    where a.id = attempt_id and a.student_id = auth.uid() and public.results_released(a.test_id)));

-- Audit log: admins only
create policy audit_admin on public.audit_logs for select to authenticated using (public.auth_role() = 'admin');

-- rate_limits: no client access at all (no policy = deny).

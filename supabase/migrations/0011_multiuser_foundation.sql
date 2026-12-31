-- =============================================================================
-- 0011 Multi-user foundation (Phase 1):
--   * Scopes 0009 single-student tables to student_id (profiles.id)
--   * Scopes library_items & resources by visibility ('all' | 'batch') + batch_id
--   * Replaces broad `using (true)` personal RLS policies with strict ownership
--   * Scopes teacher (role='faculty') access strictly to students in shared batches
--   * Backward-compatible: existing rows (if any) are backfilled to the earliest student profile
-- =============================================================================

-- ---------------------------------------------------------------- RBAC helpers
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.auth_role() = 'admin', false)
$$;

create or replace function public.in_batch(p_batch uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.batch_members
    where batch_id = p_batch and user_id = auth.uid()
  )
$$;

create or replace function public.teaches_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.auth_role() = 'faculty', false)
    and exists (
      select 1
      from public.batch_members tm
      join public.batch_members sm on sm.batch_id = tm.batch_id
      where tm.user_id = auth.uid()
        and tm.member_role = 'faculty'
        and sm.user_id = p_student
        and sm.member_role = 'student'
    )
$$;

-- Helper: earliest active student for safe backfill of pre-0011 rows.
do $$
declare
  v_first_student uuid;
begin
  select id into v_first_student
  from public.profiles
  where role = 'student'
  order by created_at asc
  limit 1;

  -- study_sessions
  alter table public.study_sessions
    add column if not exists student_id uuid references public.profiles (id) on delete cascade;
  if v_first_student is not null then
    update public.study_sessions set student_id = v_first_student where student_id is null;
  end if;

  -- past_results
  alter table public.past_results
    add column if not exists student_id uuid references public.profiles (id) on delete cascade;
  if v_first_student is not null then
    update public.past_results set student_id = v_first_student where student_id is null;
  end if;

  -- quizzes
  alter table public.quizzes
    add column if not exists student_id uuid references public.profiles (id) on delete cascade;
  if v_first_student is not null then
    update public.quizzes set student_id = v_first_student where student_id is null;
  end if;

  -- quiz_attempts
  alter table public.quiz_attempts
    add column if not exists student_id uuid references public.profiles (id) on delete cascade;
  if v_first_student is not null then
    update public.quiz_attempts set student_id = v_first_student where student_id is null;
  end if;

  -- daily_activity: convert PK (day) -> (student_id, day)
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'daily_activity' and column_name = 'student_id'
  ) then
    alter table public.daily_activity
      add column student_id uuid references public.profiles (id) on delete cascade;
    if v_first_student is not null then
      update public.daily_activity set student_id = v_first_student where student_id is null;
    end if;
    -- Clean any orphaned rows only if no student profile exists yet.
    delete from public.daily_activity where student_id is null;
    alter table public.daily_activity alter column student_id set not null;
    alter table public.daily_activity drop constraint if exists daily_activity_pkey;
    alter table public.daily_activity add primary key (student_id, day);
  end if;

  -- weekly_reports: convert PK (week_start) -> (student_id, week_start)
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'weekly_reports' and column_name = 'student_id'
  ) then
    alter table public.weekly_reports
      add column student_id uuid references public.profiles (id) on delete cascade;
    if v_first_student is not null then
      update public.weekly_reports set student_id = v_first_student where student_id is null;
    end if;
    delete from public.weekly_reports where student_id is null;
    alter table public.weekly_reports alter column student_id set not null;
    alter table public.weekly_reports drop constraint if exists weekly_reports_pkey;
    alter table public.weekly_reports add primary key (student_id, week_start);
  end if;
end $$;

-- Shared content scoping (library_items & resources)
alter table public.library_items
  add column if not exists visibility text not null default 'all'
    check (visibility in ('all', 'batch')),
  add column if not exists batch_id uuid references public.batches (id) on delete set null,
  add column if not exists uploaded_by uuid references public.profiles (id) on delete set null;

alter table public.resources
  add column if not exists visibility text not null default 'all'
    check (visibility in ('all', 'batch')),
  add column if not exists batch_id uuid references public.batches (id) on delete set null,
  add column if not exists uploaded_by uuid references public.profiles (id) on delete set null;

-- Replace global single-student daily quiz unique index with per-student uniqueness.
drop index if exists public.quizzes_daily_once_idx;
create unique index if not exists quizzes_daily_student_once_idx
  on public.quizzes (student_id, quiz_date)
  where kind = 'daily' and student_id is not null;

-- Performance indexes for multi-user lookups
create index if not exists study_sessions_student_started_idx on public.study_sessions (student_id, started_at desc);
create index if not exists quizzes_student_created_idx on public.quizzes (student_id, created_at desc);
create index if not exists quiz_attempts_student_submitted_idx on public.quiz_attempts (student_id, submitted_at desc);
create index if not exists past_results_student_date_idx on public.past_results (student_id, taken_on desc);
create index if not exists library_items_batch_idx on public.library_items (visibility, batch_id);
create index if not exists resources_batch_idx on public.resources (visibility, batch_id);

-- ---------------------------------------------------------------- Strict RLS policies
-- Replace broad 0009 `using (true)` policies.
drop policy if exists past_results_read  on public.past_results;
drop policy if exists study_read         on public.study_sessions;
drop policy if exists activity_read      on public.daily_activity;
drop policy if exists weekly_read        on public.weekly_reports;
drop policy if exists library_read       on public.library_items;
drop policy if exists resources_read     on public.resources;

create policy past_results_scoped on public.past_results for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or public.teaches_student(student_id));

create policy study_sessions_scoped on public.study_sessions for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or public.teaches_student(student_id));

create policy daily_activity_scoped on public.daily_activity for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or public.teaches_student(student_id));

create policy weekly_reports_scoped on public.weekly_reports for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or public.teaches_student(student_id));

create policy library_scoped on public.library_items for select to authenticated
  using (
    public.is_admin()
    or visibility = 'all'
    or (visibility = 'batch' and batch_id is not null and public.in_batch(batch_id))
  );

create policy resources_scoped on public.resources for select to authenticated
  using (
    public.is_admin()
    or visibility = 'all'
    or (visibility = 'batch' and batch_id is not null and public.in_batch(batch_id))
  );

-- Tighten profiles so teachers only see students in their own batches (admins see all).
drop policy if exists profiles_staff on public.profiles;
create policy profiles_admin on public.profiles for select to authenticated
  using (public.is_admin());
create policy profiles_teacher on public.profiles for select to authenticated
  using (public.teaches_student(id));

-- Tighten attempts, snapshots, violations, responses, results to own | teacher-of-batch | admin.
drop policy if exists attempts_own   on public.test_attempts;
drop policy if exists snapshots_own  on public.attempt_snapshots;
drop policy if exists violations_own on public.violations;
drop policy if exists responses_own  on public.responses;
drop policy if exists results_own    on public.attempt_results;

create policy attempts_scoped on public.test_attempts for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or public.teaches_student(student_id));

create policy snapshots_scoped on public.attempt_snapshots for select to authenticated
  using (exists (
    select 1 from public.test_attempts a
    where a.id = attempt_id
      and (a.student_id = auth.uid() or public.is_admin() or public.teaches_student(a.student_id))
  ));

create policy violations_scoped on public.violations for select to authenticated
  using (exists (
    select 1 from public.test_attempts a
    where a.id = attempt_id
      and (a.student_id = auth.uid() or public.is_admin() or public.teaches_student(a.student_id))
  ));

create policy responses_scoped on public.responses for select to authenticated
  using (exists (
    select 1 from public.test_attempts a
    where a.id = attempt_id
      and (
        public.is_admin()
        or public.teaches_student(a.student_id)
        or (a.student_id = auth.uid() and public.results_released(a.test_id))
      )
  ));

create policy results_scoped on public.attempt_results for select to authenticated
  using (exists (
    select 1 from public.test_attempts a
    where a.id = attempt_id
      and (
        public.is_admin()
        or public.teaches_student(a.student_id)
        or (a.student_id = auth.uid() and public.results_released(a.test_id))
      )
  ));

-- Explicitly grant zero client write access (all writes stay server-only or via RPCs).
revoke all on public.study_sessions, public.daily_activity, public.weekly_reports,
              public.past_results, public.quizzes, public.quiz_attempts
from anon;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.in_batch(uuid) to authenticated;
grant execute on function public.teaches_student(uuid) to authenticated;

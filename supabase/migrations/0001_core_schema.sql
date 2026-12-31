-- =============================================================================
-- 0001 Core schema: users, batches, syllabus, questions, tests, attempts, results
-- =============================================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- users & roles
create table public.roles (
  code  text primary key,
  label text not null
);
insert into public.roles (code, label) values
  ('student', 'Student'), ('faculty', 'Faculty'), ('admin', 'Admin'), ('parent', 'Parent');

create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  role                 text not null references public.roles (code),
  full_name            text not null check (char_length(full_name) between 1 and 120),
  roll_no              text unique,
  email                text unique,
  phone_enc            bytea,                       -- pgcrypto-encrypted, never plain text
  active_session_id    uuid,                        -- one active login per student
  accommodations       jsonb not null default '{}'::jsonb,  -- {"extra_time_percent": 25, "font_scale": 1.25}
  must_change_password boolean not null default true,
  is_active            boolean not null default true,
  created_at           timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role);

create table public.batches (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  academic_year text,
  starts_on     date,
  ends_on       date,
  created_at    timestamptz not null default now()
);

create table public.batch_members (
  batch_id    uuid not null references public.batches (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  member_role text not null check (member_role in ('student', 'faculty')),
  created_at  timestamptz not null default now(),
  primary key (batch_id, user_id)
);
create index batch_members_user_idx on public.batch_members (user_id);

-- ---------------------------------------------------------------- syllabus master
create table public.subjects (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  name       text not null,
  sort_order int not null default 0
);

create table public.chapters (
  id          uuid primary key default gen_random_uuid(),
  subject_id  uuid not null references public.subjects (id) on delete restrict,
  name        text not null,
  class_level text check (class_level in ('11', '12')),
  weightage   text check (weightage in ('High', 'Medium', 'Low')),
  sort_order  int not null default 0,
  unique (subject_id, name)
);

create table public.topics (
  id         uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters (id) on delete restrict,
  name       text not null,
  weightage  text check (weightage in ('High', 'Medium', 'Low')),
  sort_order int not null default 0,
  unique (chapter_id, name)
);

-- ---------------------------------------------------------------- questions
create table public.import_jobs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('xlsx', 'csv', 'docx', 'pdf')),
  file_name   text,
  status      text not null default 'done' check (status in ('queued', 'running', 'done', 'failed')),
  total_rows  int not null default 0,
  ok_rows     int not null default 0,
  errors      jsonb not null default '[]'::jsonb,
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now()
);

create table public.questions (
  id             uuid primary key default gen_random_uuid(),
  subject_id     uuid not null references public.subjects (id),
  chapter_id     uuid references public.chapters (id),
  topic_id       uuid references public.topics (id),
  question_type  text not null check (question_type in ('single', 'multi', 'numerical', 'matching')),
  difficulty     text not null check (difficulty in ('easy', 'medium', 'hard')),
  body           text not null,
  image_url      text,
  options        jsonb not null default '[]'::jsonb,   -- [{"key":"A","text":"..."}]
  paragraph_id   uuid,                                 -- groups paragraph-based questions (Phase 4)
  marks          numeric,                              -- optional per-question override
  negative_marks numeric,
  source         text not null default 'own' check (source in ('own', 'pyq', 'book')),
  pyq_year       int,
  pyq_session    text,                                 -- e.g. "Session 2 (April) · 07-04-2025 · Shift 2"
  status         text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  content_hash   text unique,                          -- duplicate detection
  created_by     uuid references public.profiles (id),
  import_job_id  uuid references public.import_jobs (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index questions_filter_idx on public.questions (subject_id, chapter_id, topic_id, difficulty, status);
create index questions_status_idx on public.questions (status, created_at desc);

-- Answers and solutions live apart from questions so students can be denied all access with one rule.
create table public.question_keys (
  question_id         uuid primary key references public.questions (id) on delete cascade,
  answer              jsonb not null,     -- {"keys":["A"]} | {"value":2.5} | {"min":2.4,"max":2.6}
  solution            text,
  solution_image_url  text
);

create table public.question_tags (
  question_id uuid not null references public.questions (id) on delete cascade,
  tag         text not null,
  primary key (question_id, tag)
);
create index question_tags_tag_idx on public.question_tags (tag);

-- ---------------------------------------------------------------- patterns & tests
create table public.exam_patterns (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique,
  exam_family    text not null check (exam_family in ('main', 'advanced', 'custom')),
  marking_scheme jsonb not null,
  is_preset      boolean not null default false,
  created_at     timestamptz not null default now()
);

create table public.tests (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null,
  test_kind           text not null default 'weekly' check (test_kind in ('weekly', 'grand', 'custom', 'practice')),
  pattern_id          uuid references public.exam_patterns (id),
  marking_scheme      jsonb not null,              -- own copy; editing a pattern never changes old tests
  starts_at           timestamptz not null,
  closes_at           timestamptz,                 -- flexible tests: last moment to START
  duration_minutes    int not null check (duration_minutes between 1 and 600),
  late_entry_minutes  int not null default 15 check (late_entry_minutes >= 0),
  timing_mode         text not null default 'fixed' check (timing_mode in ('fixed', 'flexible')),
  shuffle_questions   boolean not null default false,
  shuffle_options     boolean not null default false,
  max_violations      int not null default 5 check (max_violations >= 0),   -- 0 = never auto-submit
  allowed_devices     text not null default 'any' check (allowed_devices in ('any', 'pc_tablet', 'pc_only')),
  require_seb         boolean not null default false,
  webcam_checks       boolean not null default false,
  result_release      text not null default 'manual' check (result_release in ('immediate', 'manual')),
  results_released_at timestamptz,
  instructions        text,
  syllabus_coverage   jsonb not null default '[]'::jsonb,   -- chapter ids
  paper_json          jsonb,                        -- built at publish; never contains answers
  status              text not null default 'draft' check (status in ('draft', 'scheduled', 'live', 'closed', 'results_out')),
  created_by          uuid references public.profiles (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index tests_status_start_idx on public.tests (status, starts_at);

create table public.test_batches (
  test_id  uuid not null references public.tests (id) on delete cascade,
  batch_id uuid not null references public.batches (id) on delete cascade,
  primary key (test_id, batch_id)
);
create index test_batches_batch_idx on public.test_batches (batch_id);

create table public.test_sections (
  id                uuid primary key default gen_random_uuid(),
  test_id           uuid not null references public.tests (id) on delete cascade,
  section_key       text not null,
  title             text not null,
  subject_id        uuid references public.subjects (id),
  question_type     text not null,
  sort_order        int not null default 0,
  lock_after_submit boolean not null default false,
  unique (test_id, section_key)
);

create table public.test_questions (
  test_id           uuid not null references public.tests (id) on delete cascade,
  question_id       uuid not null references public.questions (id) on delete restrict,
  section_id        uuid not null references public.test_sections (id) on delete cascade,
  position          int not null,
  marks_override    numeric,
  negative_override numeric,
  primary key (test_id, question_id)
);
create index test_questions_section_idx on public.test_questions (section_id, position);

-- ---------------------------------------------------------------- attempts
create table public.test_attempts (
  id              uuid primary key default gen_random_uuid(),
  test_id         uuid not null references public.tests (id) on delete cascade,
  student_id      uuid not null references public.profiles (id) on delete cascade,
  started_at      timestamptz not null default now(),
  ends_at         timestamptz not null,             -- set by the server, never by the client
  submitted_at    timestamptz,
  status          text not null default 'in_progress'
                  check (status in ('in_progress', 'submitted', 'auto_submitted', 'violation_submitted')),
  submit_reason   text check (submit_reason in ('manual', 'time_up', 'violations', 'cron')),
  shuffle_seed    int not null,
  session_id      uuid,
  device_type     text check (device_type in ('pc', 'tablet', 'phone')),
  user_agent      text,
  last_synced_at  timestamptz not null default now(),
  violation_count int not null default 0,
  unique (test_id, student_id)                      -- one attempt per student per test
);
create index test_attempts_in_progress_idx on public.test_attempts (ends_at) where status = 'in_progress';
create index test_attempts_student_idx on public.test_attempts (student_id);

-- One row per attempt, overwritten by each sync: keeps writes to one small upsert per student.
create table public.attempt_snapshots (
  attempt_id uuid primary key references public.test_attempts (id) on delete cascade,
  seq        int not null default 0,
  responses  jsonb not null default '{}'::jsonb,   -- {question_id: {a, s, t, v, o}}
  updated_at timestamptz not null default now()
);

-- Final answers, written once at submit.
create table public.responses (
  attempt_id         uuid not null references public.test_attempts (id) on delete cascade,
  question_id        uuid not null references public.questions (id),
  answer             jsonb,
  status             text not null default 'not_visited'
                     check (status in ('not_visited', 'not_answered', 'answered', 'marked', 'answered_marked')),
  time_spent_seconds int not null default 0,
  visit_count        int not null default 0,
  first_seen_order   int,
  marks_awarded      numeric,
  outcome            text check (outcome in ('correct', 'partial', 'wrong', 'unattempted')),
  mistake_type       text check (mistake_type in ('concept', 'calculation', 'misread', 'time_pressure', 'guess')),
  updated_at         timestamptz not null default now(),
  primary key (attempt_id, question_id)
);
create index responses_question_idx on public.responses (question_id);

create table public.violations (
  id            bigserial primary key,
  attempt_id    uuid not null references public.test_attempts (id) on delete cascade,
  kind          text not null check (kind in ('fullscreen_exit', 'tab_switch', 'blur', 'copy', 'paste', 'shortcut',
                                              'context_menu', 'devtools', 'no_face', 'multi_face')),
  occurred_at   timestamptz not null default now(),
  snapshot_path text,
  unique (attempt_id, kind, occurred_at)            -- a retried sync never double-counts
);

create table public.extra_time_grants (
  id         uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.test_attempts (id) on delete cascade,
  minutes    int not null check (minutes between 1 and 180),
  reason     text not null,
  granted_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

-- Report cache: computed once at results release (or on submit for immediate tests).
create table public.attempt_results (
  attempt_id    uuid primary key references public.test_attempts (id) on delete cascade,
  total_score   numeric not null,
  max_score     numeric not null,
  rank          int,
  percentile    numeric,
  accuracy      numeric not null,
  attempt_rate  numeric not null,
  counts        jsonb not null,
  negative_marks numeric not null default 0,
  by_section    jsonb not null default '[]'::jsonb,
  by_subject    jsonb not null default '[]'::jsonb,
  by_difficulty jsonb not null default '[]'::jsonb,
  computed_at   timestamptz not null default now()
);
create index attempt_results_score_idx on public.attempt_results (total_score desc);

-- ---------------------------------------------------------------- misc
create table public.audit_logs (
  id         bigserial primary key,
  actor_id   uuid references public.profiles (id) on delete set null,
  action     text not null,
  entity     text not null,
  entity_id  text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity, entity_id);

create table public.app_settings (
  key   text primary key,
  value jsonb not null
);
insert into public.app_settings (key, value) values
  ('report_thresholds', '{"strong": 80, "weak": 50}'),
  ('sync', '{"interval_seconds": 30, "min_gap_seconds": 10, "grace_seconds": 60, "takeover_after_seconds": 120}');

create table public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  count        int not null default 0,
  primary key (key, window_start)
);

-- Keep updated_at fresh.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger questions_touch before update on public.questions for each row execute function public.touch_updated_at();
create trigger tests_touch before update on public.tests for each row execute function public.touch_updated_at();

-- =============================================================================
-- 0009 Single-student app ("JEE 2028 Prep"): one student + one coach.
--   * removes multi-user features (doubts, announcements, parent links)
--   * chapter status as in the coach's syllabus record, weekend test calendar + scope,
--     past results, library, resources, AI quizzes, study sessions, daily activity, weekly reports
--   * camera_off events; default 3 warnings before auto-submit; revision on day 1, 7, 21
-- Earlier migrations stay because they are already applied to the database (history must match);
-- this migration brings the schema to the new spec.
-- =============================================================================

-- ---------------------------------------------------------------- remove multi-user features
create or replace function public.is_parent_of(p_student uuid) returns boolean
language sql stable as $$ select false $$;
drop table if exists public.doubt_replies cascade;
drop table if exists public.doubts cascade;
drop table if exists public.announcements cascade;
drop table if exists public.parent_links cascade;

-- ---------------------------------------------------------------- chapters + status
alter table public.chapters add column if not exists code text unique;

alter table public.chapter_progress add column if not exists status text not null default 'not_recorded'
  check (status in ('not_recorded', 'not_started', 'in_progress', 'studied', 'completed', 'needs_restudy', 'revised'));
alter table public.chapter_progress add column if not exists needs_revision boolean not null default false;
alter table public.chapter_progress add column if not exists note text not null default '';
alter table public.chapter_progress add column if not exists status_updated_at timestamptz;

-- ---------------------------------------------------------------- weekend test calendar
alter table public.tests add column if not exists code text unique;
alter table public.tests add column if not exists weekend text;          -- W3, G1, W5 …
alter table public.tests add column if not exists level int;
alter table public.tests add column if not exists target_score numeric;
alter table public.tests add column if not exists difficulty_mix jsonb;  -- {"easy":40,"medium":50,"hard":10}
alter table public.tests add column if not exists syllabus_note text;
alter table public.tests alter column max_violations set default 3;

create table if not exists public.test_scope (
  weekend    text not null,
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  is_new     boolean not null default false,
  primary key (weekend, chapter_id)
);

-- Results from before the app (e.g. Weekly Test 1 taken on paper), used as the comparison baseline.
create table if not exists public.past_results (
  code        text primary key,
  name        text not null,
  taken_on    date not null,
  pattern     text not null check (pattern in ('main', 'advanced')),
  score       numeric not null,
  max_marks   numeric not null,
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- library & resources
create table if not exists public.library_items (
  id           uuid primary key default gen_random_uuid(),
  category     text not null check (category in ('colleges', 'cutoffs', 'formulas', 'notes', 'reports', 'papers', 'other')),
  title        text not null check (char_length(title) between 1 and 200),
  description  text not null default '',
  file_path    text,          -- storage path in the private "library" bucket
  mime_type    text,
  size_bytes   int,
  url          text,          -- or an external link
  first_seen_at timestamptz,  -- when the student first opened it ("New" badge until then)
  created_at   timestamptz not null default now(),
  check (file_path is not null or url is not null)
);
create index if not exists library_items_cat_idx on public.library_items (category, created_at desc);

create table if not exists public.resources (
  id          uuid primary key default gen_random_uuid(),
  chapter_id  uuid references public.chapters (id) on delete cascade,
  title       text not null,
  url         text not null check (url ~ '^https://'),
  source      text not null default 'Other',   -- YouTube, PW, NPTEL, Khan Academy, Other
  pinned      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists resources_chapter_idx on public.resources (chapter_id, pinned desc);

-- ---------------------------------------------------------------- quizzes
create table if not exists public.quizzes (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('topic', 'daily')),
  title       text not null,
  quiz_date   date,                              -- daily quiz date (IST)
  chapter_ids uuid[] not null default '{}',
  topics      text not null default '',
  source      text not null,                     -- ai:gemini | ai:groq | ai:ollama | bank | mixed
  questions   jsonb not null,                    -- includes answers + solutions: served only through the API
  created_at  timestamptz not null default now()
);
create unique index if not exists quizzes_daily_once_idx on public.quizzes (quiz_date) where kind = 'daily';

create table if not exists public.quiz_attempts (
  id           uuid primary key default gen_random_uuid(),
  quiz_id      uuid not null references public.quizzes (id) on delete cascade,
  answers      jsonb not null default '{}'::jsonb,
  results      jsonb not null default '[]'::jsonb,
  correct      int not null default 0,
  total        int not null default 0,
  score        numeric not null default 0,
  started_at   timestamptz not null default now(),
  submitted_at timestamptz
);
create index if not exists quiz_attempts_quiz_idx on public.quiz_attempts (quiz_id, submitted_at desc);

-- ---------------------------------------------------------------- study time, activity, streak, weekly report
create table if not exists public.study_sessions (
  id          uuid primary key default gen_random_uuid(),
  started_at  timestamptz not null,
  ended_at    timestamptz,
  minutes     int,
  subject     text,
  chapter_id  uuid references public.chapters (id) on delete set null,
  note        text not null default '',
  source      text not null default 'timer' check (source in ('timer', 'manual'))
);
create index if not exists study_sessions_started_idx on public.study_sessions (started_at desc);

create table if not exists public.daily_activity (
  day            date primary key,               -- IST date
  first_seen_at  timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  active_seconds int not null default 0,
  logins         int not null default 0
);

create table if not exists public.weekly_reports (
  week_start  date primary key,                  -- Monday (IST)
  content     jsonb not null,
  source      text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- camera events
alter table public.violations drop constraint if exists violations_kind_check;
alter table public.violations add constraint violations_kind_check check (kind in (
  'fullscreen_exit', 'tab_switch', 'blur', 'copy', 'paste', 'shortcut', 'context_menu', 'devtools',
  'no_face', 'multi_face', 'camera_off'));

-- Camera events never count towards auto-submit (same rule as 0008, now including camera_off).
create or replace function public.lockdown_violation_count(p_attempt uuid) returns int
language sql stable as $$
  select count(*)::int from public.violations where attempt_id = p_attempt and kind not in ('no_face', 'multi_face', 'camera_off')
$$;

-- ---------------------------------------------------------------- storage: library files (private)
insert into storage.buckets (id, name, public, file_size_limit)
values ('library', 'library', false, 26214400)
on conflict (id) do nothing;

-- ---------------------------------------------------------------- RLS (clients read through the API; deny by default)
alter table public.test_scope     enable row level security;
alter table public.past_results   enable row level security;
alter table public.library_items  enable row level security;
alter table public.resources      enable row level security;
alter table public.quizzes        enable row level security;
alter table public.quiz_attempts  enable row level security;
alter table public.study_sessions enable row level security;
alter table public.daily_activity enable row level security;
alter table public.weekly_reports enable row level security;

create policy test_scope_read    on public.test_scope    for select to authenticated using (true);
create policy past_results_read  on public.past_results  for select to authenticated using (true);
create policy library_read       on public.library_items for select to authenticated using (true);
create policy resources_read     on public.resources     for select to authenticated using (true);
create policy study_read         on public.study_sessions for select to authenticated using (true);
create policy activity_read      on public.daily_activity for select to authenticated using (true);
create policy weekly_read        on public.weekly_reports for select to authenticated using (true);
-- quizzes / quiz_attempts: no client policy (answers must never reach the browser before submit).

-- ---------------------------------------------------------------- settings
insert into public.app_settings (key, value) values
  ('student', '{"streak_hours_weekday": 4.5, "streak_hours_sunday": 9.5, "jee_main_date": "2028-01-21", "jee_advanced_date": "2028-05-21", "student_name": "Student"}')
on conflict (key) do nothing;
update public.app_settings set value = jsonb_set(value, '{days}', '[1, 7, 21]') where key = 'revision';

-- ---------------------------------------------------------------- sync: count lockdown warnings only
create or replace function public.sync_attempt(
  p_attempt_id uuid, p_session_id uuid, p_seq int, p_responses jsonb, p_violations jsonb default '[]'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_attempt public.test_attempts;
  v_max     int;
  v_seq     int;
  v_grace   int;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if pg_column_size(p_responses) > 262144 then raise exception 'PAYLOAD_TOO_LARGE'; end if;

  select * into v_attempt from public.test_attempts where id = p_attempt_id for update;
  if not found or v_attempt.student_id <> v_uid then raise exception 'NOT_FOUND'; end if;
  if v_attempt.session_id is distinct from p_session_id then raise exception 'SESSION_MISMATCH'; end if;

  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object('accepted_seq', -1, 'server_now', now(), 'ends_at', v_attempt.ends_at,
                              'status', v_attempt.status, 'violation_count', v_attempt.violation_count, 'force_submit', false);
  end if;

  v_grace := coalesce((select (value ->> 'grace_seconds')::int from public.app_settings where key = 'sync'), 60);
  if now() > v_attempt.ends_at + make_interval(secs => v_grace) then
    perform public.finalize_attempt(v_attempt.id, 'time_up');
    return jsonb_build_object('accepted_seq', -1, 'server_now', now(), 'ends_at', v_attempt.ends_at,
                              'status', 'auto_submitted', 'violation_count', v_attempt.violation_count, 'force_submit', false);
  end if;

  if jsonb_typeof(p_violations) = 'array' and jsonb_array_length(p_violations) > 0 then
    insert into public.violations (attempt_id, kind, occurred_at)
    select v_attempt.id, e ->> 'kind',
           least(coalesce((e ->> 'at')::timestamptz, now()), now())
    from jsonb_array_elements(p_violations) e
    where e ->> 'kind' in ('fullscreen_exit', 'tab_switch', 'blur', 'copy', 'paste', 'shortcut', 'context_menu', 'devtools')
    limit 50
    on conflict do nothing;
  end if;

  update public.test_attempts
     set last_synced_at = now(),
         violation_count = public.lockdown_violation_count(v_attempt.id)
   where id = v_attempt.id
  returning * into v_attempt;

  update public.attempt_snapshots
     set seq = p_seq, responses = p_responses, updated_at = now()
   where attempt_id = v_attempt.id and seq < p_seq;
  select seq into v_seq from public.attempt_snapshots where attempt_id = v_attempt.id;

  select max_violations into v_max from public.tests where id = v_attempt.test_id;

  return jsonb_build_object(
    'accepted_seq', v_seq,
    'server_now', now(),
    'ends_at', v_attempt.ends_at,
    'status', v_attempt.status,
    'violation_count', v_attempt.violation_count,
    'force_submit', v_max > 0 and v_attempt.violation_count >= v_max);
end $$;

revoke all on function public.sync_attempt(uuid, uuid, int, jsonb, jsonb) from public, anon;
grant execute on function public.sync_attempt(uuid, uuid, int, jsonb, jsonb) to authenticated;

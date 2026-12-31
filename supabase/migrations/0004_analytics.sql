-- =============================================================================
-- 0004 Phase 2: full report (chapter/topic/time/flags/action plan), review mode,
-- mistake notebook, doubts, announcements, in-app notifications.
-- Writes go through Next.js API routes (service role); clients only read via RLS.
-- =============================================================================

-- ---------------------------------------------------------------- richer report cache
alter table public.attempt_results
  add column if not exists by_chapter    jsonb not null default '[]'::jsonb,
  add column if not exists by_topic      jsonb not null default '[]'::jsonb,
  add column if not exists time_analysis jsonb not null default '{}'::jsonb,
  add column if not exists flags         jsonb not null default '{}'::jsonb,
  add column if not exists action_plan   jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------- mistake notebook
create table public.mistake_notes (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.profiles (id) on delete cascade,
  question_id  uuid not null references public.questions (id) on delete cascade,
  attempt_id   uuid references public.test_attempts (id) on delete set null,
  note         text not null default '' check (char_length(note) <= 4000),
  mistake_type text check (mistake_type in ('concept', 'calculation', 'misread', 'time_pressure', 'guess')),
  revisit_on   date,
  resolved     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (student_id, question_id)
);
create index mistake_notes_student_idx on public.mistake_notes (student_id, resolved, revisit_on);
create trigger mistake_notes_touch before update on public.mistake_notes for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- doubts
create table public.doubts (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.profiles (id) on delete cascade,
  question_id uuid references public.questions (id) on delete set null,
  attempt_id  uuid references public.test_attempts (id) on delete set null,
  subject_id  uuid references public.subjects (id),
  body        text not null check (char_length(body) between 1 and 4000),
  status      text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index doubts_status_idx on public.doubts (status, created_at desc);
create index doubts_student_idx on public.doubts (student_id, created_at desc);
create trigger doubts_touch before update on public.doubts for each row execute function public.touch_updated_at();

create table public.doubt_replies (
  id         uuid primary key default gen_random_uuid(),
  doubt_id   uuid not null references public.doubts (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index doubt_replies_doubt_idx on public.doubt_replies (doubt_id, created_at);

-- ---------------------------------------------------------------- announcements & notifications
create table public.announcements (
  id         uuid primary key default gen_random_uuid(),
  batch_id   uuid references public.batches (id) on delete cascade,   -- null = everyone
  title      text not null check (char_length(title) between 1 and 150),
  body       text not null default '' check (char_length(body) <= 4000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index announcements_batch_idx on public.announcements (batch_id, created_at desc);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null,
  title      text not null,
  body       text not null default '',
  link       text,
  dedupe_key text,                       -- stops a cron job from sending the same reminder twice
  read_at    timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, read_at, created_at desc);

-- ---------------------------------------------------------------- parents
create table public.parent_links (
  parent_id  uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (parent_id, student_id)
);
create index parent_links_student_idx on public.parent_links (student_id);

-- ---------------------------------------------------------------- RLS
alter table public.parent_links   enable row level security;
create policy parent_links_read on public.parent_links for select to authenticated
  using (parent_id = auth.uid() or student_id = auth.uid() or public.is_staff());

alter table public.mistake_notes  enable row level security;
alter table public.doubts         enable row level security;
alter table public.doubt_replies  enable row level security;
alter table public.announcements  enable row level security;
alter table public.notifications  enable row level security;

create policy mistakes_own on public.mistake_notes for select to authenticated
  using (student_id = auth.uid() or public.is_staff());
create policy doubts_own on public.doubts for select to authenticated
  using (student_id = auth.uid() or public.is_staff());
create policy doubt_replies_own on public.doubt_replies for select to authenticated
  using (public.is_staff() or exists (select 1 from public.doubts d where d.id = doubt_id and d.student_id = auth.uid()));
create policy announcements_read on public.announcements for select to authenticated
  using (public.is_staff() or batch_id is null
         or exists (select 1 from public.batch_members m where m.batch_id = announcements.batch_id and m.user_id = auth.uid()));
create policy notifications_own on public.notifications for select to authenticated
  using (user_id = auth.uid());

insert into public.app_settings (key, value) values
  ('analytics', '{"guess_seconds": 15, "too_long_factor": 1.5, "expected_seconds": {"single": 120, "multi": 180, "numerical": 180, "matching": 150}}')
on conflict (key) do nothing;

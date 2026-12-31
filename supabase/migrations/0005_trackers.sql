-- =============================================================================
-- 0005 Phase 3: syllabus tracker, timetable tracker, revision suggestions,
-- push subscriptions, notification preferences.
-- Writes go through Next.js API routes (service role); clients only read via RLS.
-- =============================================================================

-- Short names used in timetables / imports ("Rotational Motion", "GOC") that map to a chapter.
alter table public.chapters add column if not exists aliases text[] not null default '{}';
alter table public.chapters add column if not exists planned_hours numeric;
alter table public.chapters add column if not exists priority text check (priority in ('Must', 'Should', 'Stretch'));

alter table public.profiles add column if not exists notification_prefs jsonb not null default '{"email": true, "push": true, "study_reminders": true}'::jsonb;

-- ---------------------------------------------------------------- syllabus tracker
-- Topic-level status per student.
create table public.syllabus_progress (
  student_id       uuid not null references public.profiles (id) on delete cascade,
  topic_id         uuid not null references public.topics (id) on delete cascade,
  status           text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed', 'revised')),
  completed_on     date,
  revision_count   int not null default 0,
  next_revision_on date,
  flagged_weak     boolean not null default false,
  weak_attempt_id  uuid references public.test_attempts (id) on delete set null,
  updated_at       timestamptz not null default now(),
  primary key (student_id, topic_id)
);
create index syllabus_progress_weak_idx on public.syllabus_progress (student_id, flagged_weak);
create index syllabus_progress_revision_idx on public.syllabus_progress (next_revision_on) where next_revision_on is not null;

-- Chapter-level mastery checklist (mirrors the institute's "Chapter Completion & Mastery Tracker").
create table public.chapter_progress (
  student_id       uuid not null references public.profiles (id) on delete cascade,
  chapter_id       uuid not null references public.chapters (id) on delete cascade,
  theory           boolean not null default false,   -- theory re-check done
  concept_problems boolean not null default false,   -- 15+ concept problems
  main_pyqs        boolean not null default false,   -- JEE Main PYQs (last 5 years)
  adv_pyqs         boolean not null default false,   -- selected JEE Advanced PYQs
  error_log        boolean not null default false,   -- error log cleared
  completed_on     date,                              -- set when all five are done
  next_revision_on date,
  revision_count   int not null default 0,
  flagged_weak     boolean not null default false,
  weak_attempt_id  uuid references public.test_attempts (id) on delete set null,
  updated_at       timestamptz not null default now(),
  primary key (student_id, chapter_id)
);
create index chapter_progress_weak_idx on public.chapter_progress (student_id, flagged_weak);

-- ---------------------------------------------------------------- timetable tracker
create table public.timetable_templates (
  id         uuid primary key default gen_random_uuid(),
  batch_id   uuid not null references public.batches (id) on delete cascade,
  name       text not null,
  valid_from date not null,
  valid_to   date not null,
  is_active  boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (valid_to >= valid_from)
);
create index timetable_templates_batch_idx on public.timetable_templates (batch_id, is_active);

create table public.timetable_slots (
  id          uuid primary key default gen_random_uuid(),
  template_id uuid references public.timetable_templates (id) on delete cascade,  -- null for personal slots
  owner_id    uuid references public.profiles (id) on delete cascade,             -- personal slot (e.g. accepted revision)
  weekday     int check (weekday between 0 and 6),                                 -- weekly repeating (0 = Sunday)
  slot_date   date,                                                                -- or one specific day
  starts_at   time not null,
  ends_at     time not null,
  activity    text not null check (activity in ('study', 'revision', 'test', 'college', 'routine', 'break', 'buffer')),
  subject_id  uuid references public.subjects (id),
  chapter_id  uuid references public.chapters (id) on delete set null,
  topic_id    uuid references public.topics (id) on delete set null,
  title       text not null default '',         -- what to cover
  details     text not null default '',         -- activity & problem progression
  target      text not null default '',         -- measurable target
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  check ((weekday is null) <> (slot_date is null)),
  check (template_id is not null or owner_id is not null)
);
create index timetable_slots_template_date_idx on public.timetable_slots (template_id, slot_date);
create index timetable_slots_owner_idx on public.timetable_slots (owner_id, slot_date);
create index timetable_slots_chapter_idx on public.timetable_slots (chapter_id);

create table public.timetable_logs (
  id             uuid primary key default gen_random_uuid(),
  slot_id        uuid not null references public.timetable_slots (id) on delete cascade,
  student_id     uuid not null references public.profiles (id) on delete cascade,
  log_date       date not null,
  status         text not null check (status in ('done', 'partial', 'skipped')),
  actual_minutes int check (actual_minutes between 0 and 1440),
  note           text not null default '' check (char_length(note) <= 1000),
  updated_at     timestamptz not null default now(),
  unique (slot_id, student_id, log_date)
);
create index timetable_logs_student_date_idx on public.timetable_logs (student_id, log_date);

-- Weak topics from a report, offered as revision slots. Nothing is added to the timetable until accepted.
create table public.revision_suggestions (
  id               uuid primary key default gen_random_uuid(),
  student_id       uuid not null references public.profiles (id) on delete cascade,
  chapter_id       uuid references public.chapters (id) on delete cascade,
  topic_id         uuid references public.topics (id) on delete cascade,
  attempt_id       uuid references public.test_attempts (id) on delete cascade,
  title            text not null,
  reason           text not null default '',
  proposed_date    date not null,
  proposed_start   time not null,
  proposed_end     time not null,
  buffer_slot_id   uuid references public.timetable_slots (id) on delete set null,
  status           text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  created_slot_id  uuid references public.timetable_slots (id) on delete set null,
  created_at       timestamptz not null default now(),
  check (chapter_id is not null or topic_id is not null)
);
create unique index revision_suggestions_once_idx on public.revision_suggestions (student_id, attempt_id, coalesce(topic_id, chapter_id));
create index revision_suggestions_student_idx on public.revision_suggestions (student_id, status);

-- ---------------------------------------------------------------- web push
create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique,
  keys       jsonb not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------- triggers
create trigger syllabus_progress_touch before update on public.syllabus_progress for each row execute function public.touch_updated_at();
create trigger chapter_progress_touch before update on public.chapter_progress for each row execute function public.touch_updated_at();
create trigger timetable_logs_touch before update on public.timetable_logs for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------- RLS
create or replace function public.is_parent_of(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.parent_links where parent_id = auth.uid() and student_id = p_student)
$$;

alter table public.syllabus_progress    enable row level security;
alter table public.chapter_progress     enable row level security;
alter table public.timetable_templates  enable row level security;
alter table public.timetable_slots      enable row level security;
alter table public.timetable_logs       enable row level security;
alter table public.revision_suggestions enable row level security;
alter table public.push_subscriptions   enable row level security;

create policy syllabus_progress_read on public.syllabus_progress for select to authenticated
  using (student_id = auth.uid() or public.is_staff() or public.is_parent_of(student_id));
create policy chapter_progress_read on public.chapter_progress for select to authenticated
  using (student_id = auth.uid() or public.is_staff() or public.is_parent_of(student_id));
create policy timetable_templates_read on public.timetable_templates for select to authenticated
  using (public.is_staff() or exists (select 1 from public.batch_members m where m.batch_id = timetable_templates.batch_id and m.user_id = auth.uid()));
create policy timetable_slots_read on public.timetable_slots for select to authenticated
  using (public.is_staff() or owner_id = auth.uid()
         or exists (select 1 from public.timetable_templates t join public.batch_members m on m.batch_id = t.batch_id
                    where t.id = timetable_slots.template_id and m.user_id = auth.uid()));
create policy timetable_logs_read on public.timetable_logs for select to authenticated
  using (student_id = auth.uid() or public.is_staff() or public.is_parent_of(student_id));
create policy revision_suggestions_read on public.revision_suggestions for select to authenticated
  using (student_id = auth.uid() or public.is_staff());
create policy push_subscriptions_own on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());

insert into public.app_settings (key, value) values
  ('revision', '{"days": [1, 3, 7, 21, 45], "default_start": "18:00", "default_minutes": 45}'),
  ('trackers', '{"low_syllabus_percent": 40, "low_adherence_percent": 50, "adherence_window_days": 14}'),
  ('retention', '{"snapshot_days": 30}')
on conflict (key) do nothing;

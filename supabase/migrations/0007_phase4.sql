-- =============================================================================
-- 0007 Phase 4: document parsing, question bank usage, Safe Exam Browser,
-- optional webcam checks (snapshots only when flagged, reviewed, then deleted).
-- =============================================================================

-- Uploads can now be Word, PDF, plain text (from on-device OCR) or images.
alter table public.import_jobs drop constraint if exists import_jobs_kind_check;
alter table public.import_jobs add constraint import_jobs_kind_check check (kind in ('xlsx', 'csv', 'docx', 'pdf', 'txt', 'image'));

-- Parser / tagger notes shown to faculty in review.
alter table public.questions add column if not exists review_note text;
alter table public.questions add column if not exists tag_confidence numeric;

-- Safe Exam Browser: optional Config Key (from the SEB Config Tool) and Browser Exam Key.
alter table public.tests add column if not exists seb_config_key text;
alter table public.tests add column if not exists seb_browser_exam_key text;

-- How often and how recently each question was used in a published test (for the generator and the bank).
create or replace view public.question_usage with (security_invoker = true) as
  select tq.question_id, count(*)::int as used_count, max(t.starts_at) as last_used_at
  from public.test_questions tq
  join public.tests t on t.id = tq.test_id
  where t.status <> 'draft'
  group by tq.question_id;

-- Faculty verdicts on webcam snapshots.
create table public.webcam_reviews (
  violation_id bigint primary key references public.violations (id) on delete cascade,
  reviewer_id  uuid references public.profiles (id) on delete set null,
  verdict      text not null check (verdict in ('ok', 'suspicious')),
  note         text not null default '' check (char_length(note) <= 1000),
  reviewed_at  timestamptz not null default now()
);
alter table public.webcam_reviews enable row level security;
create policy webcam_reviews_staff on public.webcam_reviews for select to authenticated using (public.is_staff());

-- Storage: private bucket for webcam snapshots, public bucket for question images.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('webcam-snapshots', 'webcam-snapshots', false, 200000, array['image/jpeg']),
       ('question-images', 'question-images', true, 1000000, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

-- The paper tells the exam screen whether SEB / webcam checks apply (still never contains answers).
create or replace function public.build_paper(p_test_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'testId', t.id,
    'title', t.title,
    'durationMinutes', t.duration_minutes,
    'shuffleQuestions', t.shuffle_questions,
    'shuffleOptions', t.shuffle_options,
    'maxViolations', t.max_violations,
    'requireSeb', t.require_seb,
    'webcamChecks', t.webcam_checks,
    'sections', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', s.section_key,
        'title', s.title,
        'subject', sub.code,
        'questionType', s.question_type,
        'marking', sec.def -> 'marking',
        'attemptLimit', sec.def -> 'attempt_limit',
        'questions', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', q.id,
            'type', q.question_type,
            'body', q.body,
            'imageUrl', q.image_url,
            'options', q.options
          ) order by tq.position)
          from public.test_questions tq
          join public.questions q on q.id = tq.question_id
          where tq.section_id = s.id
        ), '[]'::jsonb)
      ) order by s.sort_order)
      from public.test_sections s
      left join public.subjects sub on sub.id = s.subject_id
      left join lateral (
        select x as def from jsonb_array_elements(t.marking_scheme -> 'sections') x
        where x ->> 'key' = s.section_key limit 1
      ) sec on true
      where s.test_id = t.id
    ), '[]'::jsonb)
  )
  from public.tests t
  where t.id = p_test_id
$$;
revoke all on function public.build_paper(uuid) from public, anon, authenticated;
grant execute on function public.build_paper(uuid) to service_role;

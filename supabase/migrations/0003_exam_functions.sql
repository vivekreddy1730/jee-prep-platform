-- =============================================================================
-- 0003 Exam functions
--
-- The database clock (now()) is the only clock. Browsers call start/sync/submit
-- directly as RPCs with the student's JWT; each function checks the user, the
-- session (one device at a time), the attempt and the time before writing.
-- Errors are raised with a short code as the message (e.g. NOT_OPEN_YET) that
-- the client maps to friendly text.
-- =============================================================================

-- ---------------------------------------------------------------- paper builder
-- Builds the student paper from the test's sections and questions. No answers, no solutions.
create or replace function public.build_paper(p_test_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'testId', t.id,
    'title', t.title,
    'durationMinutes', t.duration_minutes,
    'shuffleQuestions', t.shuffle_questions,
    'shuffleOptions', t.shuffle_options,
    'maxViolations', t.max_violations,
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

-- ---------------------------------------------------------------- finalize (internal)
-- Copies the last snapshot into responses and closes the attempt. Idempotent.
create or replace function public.finalize_attempt(p_attempt_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_attempt public.test_attempts;
  v_snapshot jsonb;
begin
  select * into v_attempt from public.test_attempts where id = p_attempt_id for update;
  if not found or v_attempt.status <> 'in_progress' then
    return;
  end if;

  select responses into v_snapshot from public.attempt_snapshots where attempt_id = p_attempt_id;
  v_snapshot := coalesce(v_snapshot, '{}'::jsonb);

  insert into public.responses (attempt_id, question_id, answer, status, time_spent_seconds, visit_count, first_seen_order)
  select
    p_attempt_id,
    tq.question_id,
    nullif(r -> 'a', 'null'::jsonb),
    case when r ->> 's' in ('not_visited', 'not_answered', 'answered', 'marked', 'answered_marked')
         then r ->> 's' else 'not_visited' end,
    greatest(0, least(coalesce((r ->> 't')::numeric, 0), 86400))::int,
    greatest(0, coalesce((r ->> 'v')::numeric, 0))::int,
    (r ->> 'o')::int
  from public.test_questions tq
  left join lateral (select v_snapshot -> tq.question_id::text as r) x on true
  where tq.test_id = v_attempt.test_id
  on conflict (attempt_id, question_id) do nothing;

  update public.test_attempts
     set status = case p_reason
                    when 'manual' then 'submitted'
                    when 'violations' then 'violation_submitted'
                    else 'auto_submitted' end,
         submit_reason = p_reason,
         submitted_at = now()
   where id = p_attempt_id;
end $$;

-- ---------------------------------------------------------------- helpers
create or replace function public.attempt_summary(p_attempt_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'answered',     count(*) filter (where status in ('answered', 'answered_marked')),
    'marked',       count(*) filter (where status in ('marked', 'answered_marked')),
    'notAnswered',  count(*) filter (where status = 'not_answered'),
    'notVisited',   count(*) filter (where status = 'not_visited')
  )
  from public.responses where attempt_id = p_attempt_id
$$;

-- ---------------------------------------------------------------- start
create or replace function public.start_attempt(p_test_id uuid, p_session_id uuid, p_device jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_profile public.profiles;
  v_test    public.tests;
  v_attempt public.test_attempts;
  v_device  text := coalesce(nullif(p_device ->> 'type', ''), 'pc');
  v_pct     numeric;
  v_secs    numeric;
  v_ends    timestamptz;
  v_takeover int;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if v_device not in ('pc', 'tablet', 'phone') then v_device := 'pc'; end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found or not v_profile.is_active or v_profile.role <> 'student' then raise exception 'NOT_STUDENT'; end if;
  if v_profile.active_session_id is distinct from p_session_id then raise exception 'SESSION_MISMATCH'; end if;

  select * into v_test from public.tests where id = p_test_id;
  if not found or v_test.status not in ('scheduled', 'live') or v_test.paper_json is null then
    raise exception 'TEST_NOT_AVAILABLE';
  end if;

  if not exists (
    select 1 from public.test_batches tb
    join public.batch_members bm on bm.batch_id = tb.batch_id
    where tb.test_id = v_test.id and bm.user_id = v_uid and bm.member_role = 'student'
  ) then
    raise exception 'NOT_ASSIGNED';
  end if;

  if (v_test.allowed_devices = 'pc_only' and v_device <> 'pc')
     or (v_test.allowed_devices = 'pc_tablet' and v_device = 'phone') then
    raise exception 'DEVICE_NOT_ALLOWED';
  end if;

  -- Existing attempt: resume (same device) or take over (old device silent for 2 minutes).
  select * into v_attempt from public.test_attempts
   where test_id = v_test.id and student_id = v_uid for update;
  if found then
    if v_attempt.status <> 'in_progress' then raise exception 'ALREADY_SUBMITTED'; end if;
    if v_attempt.session_id is distinct from p_session_id then
      v_takeover := coalesce((select (value ->> 'takeover_after_seconds')::int from public.app_settings where key = 'sync'), 120);
      if v_attempt.last_synced_at > now() - make_interval(secs => v_takeover) then
        raise exception 'ACTIVE_ON_ANOTHER_DEVICE';
      end if;
      update public.test_attempts
         set session_id = p_session_id, device_type = v_device, user_agent = left(p_device ->> 'ua', 300), last_synced_at = now()
       where id = v_attempt.id
      returning * into v_attempt;
    end if;
    return jsonb_build_object(
      'attempt_id', v_attempt.id, 'status', v_attempt.status, 'server_now', now(),
      'ends_at', v_attempt.ends_at, 'shuffle_seed', v_attempt.shuffle_seed, 'resumed', true);
  end if;

  -- New attempt: check the entry window.
  if now() < v_test.starts_at then raise exception 'NOT_OPEN_YET'; end if;
  if v_test.timing_mode = 'fixed' and now() > v_test.starts_at + make_interval(mins => v_test.late_entry_minutes) then
    raise exception 'LATE_ENTRY_CLOSED';
  end if;
  if v_test.timing_mode = 'flexible' and v_test.closes_at is not null and now() > v_test.closes_at then
    raise exception 'TEST_CLOSED';
  end if;

  -- Accommodation: extra time as a percentage of the duration.
  v_pct  := least(greatest(coalesce((v_profile.accommodations ->> 'extra_time_percent')::numeric, 0), 0), 200);
  v_secs := v_test.duration_minutes * 60 * (1 + v_pct / 100);
  if v_test.timing_mode = 'fixed' then
    v_ends := v_test.starts_at + make_interval(secs => v_secs);   -- late students get no extra time
  else
    v_ends := now() + make_interval(secs => v_secs);
  end if;

  begin
    insert into public.test_attempts (test_id, student_id, ends_at, shuffle_seed, session_id, device_type, user_agent)
    values (v_test.id, v_uid, v_ends, floor(random() * 2147483647)::int, p_session_id, v_device, left(p_device ->> 'ua', 300))
    returning * into v_attempt;
  exception when unique_violation then
    -- Two clicks at once: the other call created it.
    raise exception 'ACTIVE_ON_ANOTHER_DEVICE';
  end;

  insert into public.attempt_snapshots (attempt_id) values (v_attempt.id);
  update public.tests set status = 'live' where id = v_test.id and status = 'scheduled';

  return jsonb_build_object(
    'attempt_id', v_attempt.id, 'status', v_attempt.status, 'server_now', now(),
    'ends_at', v_attempt.ends_at, 'shuffle_seed', v_attempt.shuffle_seed, 'resumed', false);
end $$;

-- ---------------------------------------------------------------- sync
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
    -- Too late to accept new answers: close with what was last saved.
    perform public.finalize_attempt(v_attempt.id, 'time_up');
    return jsonb_build_object('accepted_seq', -1, 'server_now', now(), 'ends_at', v_attempt.ends_at,
                              'status', 'auto_submitted', 'violation_count', v_attempt.violation_count, 'force_submit', false);
  end if;

  -- Violations (deduplicated by attempt + kind + timestamp, so retries never double-count).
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
         violation_count = (select count(*) from public.violations where attempt_id = v_attempt.id)
   where id = v_attempt.id
  returning * into v_attempt;

  -- Only newer snapshots replace older ones (requests can arrive out of order).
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

-- ---------------------------------------------------------------- submit
create or replace function public.submit_attempt(
  p_attempt_id uuid, p_session_id uuid, p_seq int, p_responses jsonb, p_reason text default 'manual')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_attempt public.test_attempts;
  v_grace   int;
  v_reason  text := case when p_reason in ('manual', 'time_up', 'violations') then p_reason else 'manual' end;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if pg_column_size(p_responses) > 262144 then raise exception 'PAYLOAD_TOO_LARGE'; end if;

  select * into v_attempt from public.test_attempts where id = p_attempt_id for update;
  if not found or v_attempt.student_id <> v_uid then raise exception 'NOT_FOUND'; end if;

  -- Idempotent: a repeated submit returns the stored result.
  if v_attempt.status <> 'in_progress' then
    return jsonb_build_object('status', v_attempt.status, 'submitted_at', v_attempt.submitted_at,
                              'summary', public.attempt_summary(v_attempt.id));
  end if;
  if v_attempt.session_id is distinct from p_session_id then raise exception 'SESSION_MISMATCH'; end if;

  v_grace := coalesce((select (value ->> 'grace_seconds')::int from public.app_settings where key = 'sync'), 60);
  -- Accept the final answers only within the grace window; otherwise keep the last saved snapshot.
  if now() <= v_attempt.ends_at + make_interval(secs => v_grace) and p_responses is not null then
    update public.attempt_snapshots
       set seq = p_seq, responses = p_responses, updated_at = now()
     where attempt_id = v_attempt.id and seq <= p_seq;
  end if;

  perform public.finalize_attempt(v_attempt.id, v_reason);
  select * into v_attempt from public.test_attempts where id = p_attempt_id;

  return jsonb_build_object('status', v_attempt.status, 'submitted_at', v_attempt.submitted_at,
                            'summary', public.attempt_summary(v_attempt.id));
end $$;

-- ---------------------------------------------------------------- cron sweep
-- Closes attempts whose time ran out while the device was offline or closed.
create or replace function public.finalize_expired_attempts() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select id from public.test_attempts
    where status = 'in_progress' and ends_at < now() - interval '2 minutes'
    limit 500
  loop
    perform public.finalize_attempt(r.id, 'cron');
    n := n + 1;
  end loop;
  -- Fixed-window tests whose every possible attempt has ended are closed.
  update public.tests t set status = 'closed'
   where t.status = 'live' and t.timing_mode = 'fixed'
     and now() > t.starts_at + make_interval(mins => t.late_entry_minutes + t.duration_minutes * 3)
     and not exists (select 1 from public.test_attempts a where a.test_id = t.id and a.status = 'in_progress');
  return n;
end $$;

-- ---------------------------------------------------------------- rate limiting
-- Returns true if the call is allowed. Fixed windows; used by login, import and submit routes.
create or replace function public.check_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count int;
begin
  insert into public.rate_limits (key, window_start, count) values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into v_count;
  delete from public.rate_limits where window_start < now() - interval '1 day';
  return v_count <= p_max;
end $$;

-- ---------------------------------------------------------------- permissions
-- Internal functions: server (service role) only.
revoke all on function public.build_paper(uuid)                from public, anon, authenticated;
revoke all on function public.finalize_attempt(uuid, text)     from public, anon, authenticated;
revoke all on function public.finalize_expired_attempts()      from public, anon, authenticated;
revoke all on function public.check_rate_limit(text, int, int) from public, anon, authenticated;
revoke all on function public.attempt_summary(uuid)            from public, anon, authenticated;
grant execute on function public.build_paper(uuid)                to service_role;
grant execute on function public.finalize_attempt(uuid, text)     to service_role;
grant execute on function public.finalize_expired_attempts()      to service_role;
grant execute on function public.check_rate_limit(text, int, int) to service_role;
grant execute on function public.attempt_summary(uuid)            to service_role;

-- Exam RPCs: signed-in users only (each function checks the role itself).
revoke all on function public.start_attempt(uuid, uuid, jsonb)            from public, anon;
revoke all on function public.sync_attempt(uuid, uuid, int, jsonb, jsonb)  from public, anon;
revoke all on function public.submit_attempt(uuid, uuid, int, jsonb, text) from public, anon;
grant execute on function public.start_attempt(uuid, uuid, jsonb)            to authenticated;
grant execute on function public.sync_attempt(uuid, uuid, int, jsonb, jsonb)  to authenticated;
grant execute on function public.submit_attempt(uuid, uuid, int, jsonb, text) to authenticated;

-- ---------------------------------------------------------------- schedule
create extension if not exists pg_cron;
select cron.schedule('finalize-expired-attempts', '* * * * *', $$select public.finalize_expired_attempts()$$);

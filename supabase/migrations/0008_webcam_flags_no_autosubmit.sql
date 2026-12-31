-- =============================================================================
-- 0008 Webcam flags (no_face / multi_face) must never count towards auto-submit:
-- they can be false positives (poor light, someone walking past) and are reviewed by faculty.
-- Only browser-lockdown warnings count. Same function as 0003 except the count.
-- =============================================================================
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
         violation_count = (select count(*) from public.violations
                            where attempt_id = v_attempt.id and kind not in ('no_face', 'multi_face'))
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

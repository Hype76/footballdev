-- A release operator enrols a verified tester separately. No enrolment is
-- created by the client, the release migration or a normal report request.
-- Keep these disposable test copies out of the ordinary WAL stream.
create unlogged table public.coach_social_test_windows (
  tester_id uuid primary key references auth.users(id) on delete cascade,
  started_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  unique (tester_id, expires_at),
  -- Leave at least twelve hourly cleanup opportunities before seven days.
  check (started_at <= clock_timestamp() and expires_at > started_at and expires_at <= started_at + interval '156 hours'),
  check (expires_at = date_trunc('day', expires_at at time zone 'UTC') at time zone 'UTC')
);
create unique index coach_social_one_test_window on public.coach_social_test_windows ((true));
create unlogged table public.coach_social_test_samples (
  id uuid primary key default gen_random_uuid(),
  tester_id uuid not null,
  expires_at timestamptz not null,
  captured_at timestamptz not null default clock_timestamp(),
  kind text not null check (kind in ('fixture','quick')),
  action text not null check (action in ('generate','regenerate')),
  comments text not null check (length(comments) <= 8000),
  model_request jsonb not null check (octet_length(model_request::text) <= 131072),
  model_reply text check (length(model_reply) <= 16384),
  finish_reason text check (length(finish_reason) <= 64),
  shown_draft text not null check (length(shown_draft) <= 65536),
  outcome text not null check (outcome in ('ready','fallback','unchanged')),
  foreign key (tester_id,expires_at) references public.coach_social_test_windows (tester_id,expires_at) on delete cascade,
  check (captured_at < expires_at and clock_timestamp() < expires_at)
);
create index coach_social_test_window_samples on public.coach_social_test_samples (tester_id,expires_at);
alter table public.coach_social_test_windows enable row level security;
alter table public.coach_social_test_samples enable row level security;
revoke all on public.coach_social_test_windows, public.coach_social_test_samples from public, anon, authenticated, service_role;
grant select (tester_id,expires_at), delete on public.coach_social_test_windows to service_role;
grant insert (tester_id,expires_at,kind,action,comments,model_request,model_reply,finish_reason,shown_draft,outcome)
  on public.coach_social_test_samples to service_role;

-- Ending a window manually or via the existing daily retention function
-- removes the entire sample set and rejects writes still in flight.
comment on table public.coach_social_test_samples is 'Temporary report diagnostics. Database operator review only. Purge by deleting the parent window.';

-- Use this operator-only read path for trial review. Even if a scheduled
-- physical deletion is delayed it stops returning data at the cutoff.
create view app_private.active_coach_social_test_samples
  with (security_barrier=true,security_invoker=true) as
select id,captured_at,expires_at,kind,action,comments,model_request,model_reply,finish_reason,shown_draft,outcome
from public.coach_social_test_samples where expires_at > clock_timestamp();
revoke all on app_private.active_coach_social_test_samples from public,anon,authenticated,service_role;

-- Enrolment is operator-only. Schedule an independent database expiry at
-- the UTC boundary with hourly retries until cleanup succeeds. Early purge
-- is the same cascading delete. No recurring task survives an empty trial.
create function app_private.expire_coach_social_test()
returns void language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.coach_social_test_windows where expires_at <= clock_timestamp();
  if not exists (select 1 from public.coach_social_test_windows) then
    perform cron.unschedule(jobid) from cron.job where jobname = 'expire-coach-social-test';
  end if;
end;
$$;
create function app_private.schedule_coach_social_expiry()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  perform cron.schedule('expire-coach-social-test','0 * * * *','select app_private.expire_coach_social_test()');
  return new;
end;
$$;
revoke all on function app_private.expire_coach_social_test(), app_private.schedule_coach_social_expiry()
  from public,anon,authenticated,service_role;
create trigger start_coach_social_expiry after insert on public.coach_social_test_windows
  for each row execute function app_private.schedule_coach_social_expiry();

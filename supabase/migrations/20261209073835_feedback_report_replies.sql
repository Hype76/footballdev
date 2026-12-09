alter table public.tester_feedback_reports
  add column submitted_by_auth_user_id uuid references auth.users(id) on delete set null;

-- Preserve an exact account identity. Never guess a historical owner by email.
update public.tester_feedback_reports report
set submitted_by_auth_user_id = account.id
from auth.users account
where account.id = report.submitted_by_user_id;

create table public.feedback_report_replies (
  id uuid primary key,
  report_id uuid not null references public.tester_feedback_reports(id) on delete cascade,
  author_id uuid references public.users(id) on delete set null,
  recipient_auth_user_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (length(trim(message)) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  push_attempted_at timestamptz,
  push_warning text not null default ''
);
create index feedback_report_replies_recipient_idx
  on public.feedback_report_replies(recipient_auth_user_id, created_at desc);
create index feedback_report_replies_report_idx
  on public.feedback_report_replies(report_id, created_at);
alter table public.feedback_report_replies enable row level security;
alter table public.feedback_report_replies force row level security;
revoke all on public.feedback_report_replies from public, anon, authenticated;
grant select, insert, update, delete on public.feedback_report_replies to service_role;

create function public.send_feedback_report_reply(reply_id uuid, report_id_value uuid, author_id_value uuid, message_value text)
returns setof public.feedback_report_replies
language plpgsql security invoker set search_path = '' as $$
declare recipient_id uuid; inserted_id uuid;
begin
  if not exists (select 1 from public.users u join public.platform_admins a on a.id = u.id
    where u.id = author_id_value and u.role = 'super_admin' and u.status = 'active' and a.status = 'active') then
    raise exception using errcode = '42501', message = 'Only active platform admins can reply.';
  end if;
  if message_value is null or length(trim(message_value)) not between 1 and 4000 then
    raise exception using errcode = '22023', message = 'Enter a reply of 1 to 4,000 characters.';
  end if;
  select submitted_by_auth_user_id into recipient_id from public.tester_feedback_reports where id = report_id_value;
  if recipient_id is null then
    raise exception using errcode = '22023', message = 'This report has no linked account to receive a reply.';
  end if;
  insert into public.feedback_report_replies(id, report_id, author_id, recipient_auth_user_id, message)
  values (reply_id, report_id_value, author_id_value, recipient_id, trim(message_value))
  on conflict (id) do nothing returning id into inserted_id;
  if not exists (select 1 from public.feedback_report_replies r where r.id = reply_id
    and r.report_id = report_id_value and r.author_id = author_id_value and r.message = trim(message_value)) then
    raise exception using errcode = '22023', message = 'This reply request has already been used.';
  end if;
  if inserted_id is not null then
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
    values (author_id_value, 'feedback_report_reply_sent', 'tester_feedback_report', report_id_value,
      jsonb_build_object('replyId', reply_id));
  end if;
  return query select * from public.feedback_report_replies where id = reply_id;
end;
$$;
revoke all on function public.send_feedback_report_reply(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.send_feedback_report_reply(uuid, uuid, uuid, text) to service_role;

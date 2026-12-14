begin;

-- One preference per account across all linked children. No contact details or invitation tokens.
create table public.parent_app_onboarding (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  first_store_click_at timestamptz,
  dismissed_at timestamptz,
  reminder_due_at timestamptz,
  reminder_attempted_at timestamptz,
  reminder_result text check (reminder_result in ('sent', 'cancelled', 'skipped', 'failed')),
  constraint parent_app_reminder_requested check (
    reminder_due_at is not null or (reminder_result is null and reminder_attempted_at is null)
  )
);

create index parent_app_onboarding_due_idx on public.parent_app_onboarding (reminder_due_at)
  where reminder_result is null and reminder_due_at is not null;

alter table public.parent_app_onboarding enable row level security;
alter table public.parent_app_onboarding force row level security;
revoke all on public.parent_app_onboarding from public, anon, authenticated;
grant select, insert, update on public.parent_app_onboarding to service_role;

commit;

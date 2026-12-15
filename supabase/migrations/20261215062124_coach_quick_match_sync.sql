-- Service-only receipts commit in the same write as the score. They contain
-- batch hashes, revisions and clock anchors, never names or credentials.
alter table public.coach_quick_matches
  add column sync_receipts jsonb not null default '[]'::jsonb
  check (jsonb_typeof(sync_receipts) = 'array' and jsonb_array_length(sync_receipts) <= 32);

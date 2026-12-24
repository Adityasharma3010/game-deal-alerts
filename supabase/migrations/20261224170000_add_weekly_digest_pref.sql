-- Add optional Weekly Deal Digest email preference to user profiles.
alter table public.profiles
  add column if not exists weekly_digest_enabled boolean not null default false,
  add column if not exists last_digest_sent_at timestamptz;

-- Add optional Discord & Telegram webhook alert preferences to user profiles.
alter table public.profiles
  add column if not exists discord_webhook_url text,
  add column if not exists telegram_bot_token text,
  add column if not exists telegram_chat_id text,
  add column if not exists webhook_alerts_enabled boolean not null default false;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_discord_webhook_url_check'
  ) then
    alter table public.profiles
      add constraint profiles_discord_webhook_url_check
      check (
        discord_webhook_url is null
        or discord_webhook_url ~* '^https://(ptb\.|canary\.)?discord(app)?\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+'
      );
  end if;
end $$;

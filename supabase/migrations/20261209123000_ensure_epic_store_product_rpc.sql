-- Allow adding Epic Games Store tracking to an existing tracked game via SECURITY DEFINER RPC.

create or replace function public.ensure_epic_store_product(
  p_tracked_game_id uuid,
  p_epic_product_url text default null,
  p_currency text default 'USD'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_tg record;
  v_product_id uuid;
  v_url text;
  v_currency text := upper(coalesce(nullif(trim(p_currency), ''), 'USD'));
begin
  if v_user_id is null then
    raise exception 'You must be signed in.' using errcode = '28000';
  end if;

  select tg.id, tg.user_id, tg.game_id, tg.edition, gc.title
  into v_tg
  from public.tracked_games tg
  join public.game_catalog gc on gc.id = tg.game_id
  where tg.id = p_tracked_game_id;

  if not found or v_tg.user_id <> v_user_id then
    raise exception 'Tracked game not found.' using errcode = 'P0002';
  end if;

  v_url := coalesce(
    nullif(trim(p_epic_product_url), ''),
    'https://store.epicgames.com/en-US/browse?q=' || replace(trim(v_tg.title), ' ', '%20')
  );

  select id into v_product_id
  from public.store_products
  where store = 'epic'
    and game_id = v_tg.game_id
    and region_code = 'US'
    and lower(coalesce(edition, '')) = lower(v_tg.edition)
  limit 1;

  if v_product_id is null then
    insert into public.store_products (
      game_id, store, product_url, product_title, edition, currency, is_verified, region_code, steam_package_id
    ) values (
      v_tg.game_id, 'epic', v_url, v_tg.title, v_tg.edition, v_currency, true, 'US', null
    )
    returning id into v_product_id;
  end if;

  return v_product_id;
end;
$$;

revoke all on function public.ensure_epic_store_product(uuid, text, text) from public, anon;
grant execute on function public.ensure_epic_store_product(uuid, text, text) to authenticated;

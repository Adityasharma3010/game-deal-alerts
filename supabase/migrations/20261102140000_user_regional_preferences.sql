-- User-level default storefront region. Existing users remain on IN/INR.
alter table public.profiles
  add column if not exists default_region_code text not null default 'IN',
  add column if not exists default_currency text not null default 'INR';

update public.profiles
set default_region_code = 'IN', default_currency = 'INR'
where default_region_code is null or btrim(default_region_code) = ''
   or default_currency is null or btrim(default_currency) = '';

alter table public.profiles
  drop constraint if exists profiles_default_region_code_format_check,
  drop constraint if exists profiles_default_currency_format_check;

alter table public.profiles
  add constraint profiles_default_region_code_format_check
    check (default_region_code ~ '^[A-Z]{2}$'),
  add constraint profiles_default_currency_format_check
    check (default_currency ~ '^[A-Z]{3}$');

create or replace function public.gamepulse_set_profile_region_currency()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_currency text;
begin
  new.default_region_code := upper(coalesce(nullif(btrim(new.default_region_code), ''), 'IN'));
  v_currency := public.gamepulse_currency_for_region(new.default_region_code);
  if v_currency is null then
    raise exception 'Currency is not configured for region %.', new.default_region_code using errcode = '22023';
  end if;
  -- Region determines the expected currency; clients cannot save a mismatched pair.
  new.default_currency := v_currency;
  return new;
end;
$$;

drop trigger if exists profiles_set_region_currency on public.profiles;
create trigger profiles_set_region_currency
before insert or update of default_region_code, default_currency on public.profiles
for each row execute function public.gamepulse_set_profile_region_currency();

comment on column public.profiles.default_region_code is 'Default country/region for newly tracked game editions; per-game gmg_region_code remains the effective region.';
comment on column public.profiles.default_currency is 'Expected currency mapped from default_region_code; storefront responses must still verify actual currency.';

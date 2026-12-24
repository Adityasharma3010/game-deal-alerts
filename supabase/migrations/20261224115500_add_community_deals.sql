-- Community Deals feed with upvotes and per-user ownership RLS.

create table if not exists public.community_deals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 2 and 120),
  store text not null check (store in ('steam', 'epic', 'xbox', 'ps', 'other')),
  region_code text not null default 'IN' check (region_code ~ '^[A-Z]{2}$'),
  currency text not null default 'INR' check (currency ~ '^[A-Z]{3}$'),
  price numeric not null check (price >= 0),
  original_price numeric check (original_price is null or original_price >= price),
  discount_percent integer not null default 0 check (discount_percent between 0 and 100),
  deal_url text not null check (deal_url ~* '^https?://'),
  note text check (note is null or char_length(note) <= 280),
  created_at timestamptz not null default now()
);

create index if not exists community_deals_created_idx
  on public.community_deals (created_at desc);

create table if not exists public.community_deal_votes (
  deal_id uuid not null references public.community_deals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (deal_id, user_id)
);

alter table public.community_deals enable row level security;
alter table public.community_deal_votes enable row level security;

drop policy if exists "Authenticated users can view community deals" on public.community_deals;
create policy "Authenticated users can view community deals"
  on public.community_deals for select
  to authenticated
  using (true);

drop policy if exists "Users can post their own community deals" on public.community_deals;
create policy "Users can post their own community deals"
  on public.community_deals for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own community deals" on public.community_deals;
create policy "Users can delete their own community deals"
  on public.community_deals for delete
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Authenticated users can view deal votes" on public.community_deal_votes;
create policy "Authenticated users can view deal votes"
  on public.community_deal_votes for select
  to authenticated
  using (true);

drop policy if exists "Users can upvote deals" on public.community_deal_votes;
create policy "Users can upvote deals"
  on public.community_deal_votes for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can remove their own upvotes" on public.community_deal_votes;
create policy "Users can remove their own upvotes"
  on public.community_deal_votes for delete
  to authenticated
  using (auth.uid() = user_id);

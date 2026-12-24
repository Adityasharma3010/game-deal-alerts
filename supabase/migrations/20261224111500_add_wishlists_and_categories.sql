-- Wishlists & categories for organizing tracked games per user.

create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 40),
  color text not null default 'cyan' check (color in ('cyan', 'emerald', 'purple', 'amber', 'indigo', 'rose')),
  created_at timestamptz not null default now()
);

create unique index if not exists wishlists_user_lower_name_idx
  on public.wishlists (user_id, lower(name));

alter table public.wishlists enable row level security;

drop policy if exists "Users can view their own wishlists" on public.wishlists;
create policy "Users can view their own wishlists"
  on public.wishlists for select
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own wishlists" on public.wishlists;
create policy "Users can create their own wishlists"
  on public.wishlists for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own wishlists" on public.wishlists;
create policy "Users can update their own wishlists"
  on public.wishlists for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own wishlists" on public.wishlists;
create policy "Users can delete their own wishlists"
  on public.wishlists for delete
  using (auth.uid() = user_id);

alter table public.tracked_games
  add column if not exists wishlist_id uuid references public.wishlists(id) on delete set null;

create index if not exists tracked_games_user_wishlist_idx
  on public.tracked_games (user_id, wishlist_id);

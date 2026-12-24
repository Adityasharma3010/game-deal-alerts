-- Allow public (anon) read-only access to community deals and vote counts
-- so the Landing Page can showcase top shared deals. Posting and deleting
-- remain strictly restricted to authenticated owners via RLS.

grant select on table public.community_deals to anon;
grant select on table public.community_deal_votes to anon;

drop policy if exists "Anyone can view community deals" on public.community_deals;
create policy "Anyone can view community deals"
  on public.community_deals for select
  to anon, authenticated
  using (true);

drop policy if exists "Anyone can view deal votes" on public.community_deal_votes;
create policy "Anyone can view deal votes"
  on public.community_deal_votes for select
  to anon, authenticated
  using (true);

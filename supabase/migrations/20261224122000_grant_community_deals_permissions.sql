-- Ensure authenticated users have table-level privileges (in addition to RLS policies)
-- for community_deals, community_deal_votes, and wishlists.

grant select, insert, delete on table public.community_deals to authenticated;
grant select, insert, delete on table public.community_deal_votes to authenticated;
grant select, insert, update, delete on table public.wishlists to authenticated;

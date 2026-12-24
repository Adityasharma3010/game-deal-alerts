import { supabase } from "../lib/supabase";
import type { CommunityDeal, CommunityDealRow, StoreId } from "../types/domain";

export async function getCommunityDeals(): Promise<CommunityDeal[]> {
  const { data: userData } = await supabase.auth.getUser();
  const currentUserId = userData?.user?.id || null;

  const [{ data: deals, error: dealsError }, { data: votes, error: votesError }] = await Promise.all([
    supabase
      .from("community_deals")
      .select("id, user_id, title, store, region_code, currency, price, original_price, discount_percent, deal_url, note, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("community_deal_votes").select("deal_id, user_id"),
  ]);

  if (dealsError) throw dealsError;
  if (votesError) throw votesError;

  const countMap = new Map<string, number>();
  const votedSet = new Set<string>();
  for (const v of votes || []) {
    countMap.set(v.deal_id, (countMap.get(v.deal_id) || 0) + 1);
    if (currentUserId && v.user_id === currentUserId) {
      votedSet.add(v.deal_id);
    }
  }

  return ((deals || []) as CommunityDealRow[]).map((deal) => ({
    ...deal,
    voteCount: countMap.get(deal.id) || 0,
    hasVoted: votedSet.has(deal.id),
    isOwner: Boolean(currentUserId && deal.user_id === currentUserId),
  }));
}

export async function submitCommunityDeal({
  title,
  store,
  regionCode = "IN",
  currency = "INR",
  price,
  originalPrice = null,
  dealUrl,
  note = "",
}: {
  title: string;
  store: StoreId | "other" | string;
  regionCode?: string;
  currency?: string;
  price: number | string;
  originalPrice?: number | string | null;
  dealUrl: string;
  note?: string;
}): Promise<CommunityDeal> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("You must be signed in to post a deal.");

  const cleanTitle = String(title || "").trim();
  const cleanUrl = String(dealUrl || "").trim();
  const numPrice = Number(price);
  const numOriginal = originalPrice === "" || originalPrice === null ? null : Number(originalPrice);

  if (cleanTitle.length < 2) throw new Error("Enter a valid game title.");
  if (!/^https?:\/\//i.test(cleanUrl)) throw new Error("Deal URL must start with http:// or https://");
  if (!Number.isFinite(numPrice) || numPrice < 0) throw new Error("Enter a valid price (0 or higher).");
  if (numOriginal !== null && (!Number.isFinite(numOriginal) || numOriginal < numPrice)) {
    throw new Error("Original price must be greater than or equal to the deal price.");
  }

  const discountPercent =
    numOriginal && numOriginal > 0
      ? Math.max(0, Math.min(100, Math.round((1 - numPrice / numOriginal) * 100)))
      : numPrice === 0
        ? 100
        : 0;

  const { data, error } = await supabase
    .from("community_deals")
    .insert({
      user_id: userData.user.id,
      title: cleanTitle,
      store,
      region_code: String(regionCode || "IN").toUpperCase(),
      currency: String(currency || "INR").toUpperCase(),
      price: numPrice,
      original_price: numOriginal,
      discount_percent: discountPercent,
      deal_url: cleanUrl,
      note: String(note || "").trim().slice(0, 280) || null,
    })
    .select("id, user_id, title, store, region_code, currency, price, original_price, discount_percent, deal_url, note, created_at")
    .single();

  if (error) throw error;
  return { ...(data as CommunityDealRow), voteCount: 0, hasVoted: false, isOwner: true };
}

export async function toggleCommunityDealVote(dealId: string, currentlyVoted: boolean): Promise<void> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("You must be signed in to vote.");

  if (currentlyVoted) {
    const { error } = await supabase
      .from("community_deal_votes")
      .delete()
      .eq("deal_id", dealId)
      .eq("user_id", userData.user.id);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("community_deal_votes")
      .insert({ deal_id: dealId, user_id: userData.user.id });
    if (error && error.code !== "23505") throw error;
  }
}

export async function deleteCommunityDeal(dealId: string): Promise<void> {
  const { error } = await supabase.from("community_deals").delete().eq("id", dealId);
  if (error) throw error;
}

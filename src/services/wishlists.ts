import { supabase } from "../lib/supabase";
import type { SharedWishlistPayload, Wishlist, WishlistColorMeta } from "../types/domain";

export const WISHLIST_COLORS: WishlistColorMeta[] = [
  { id: "cyan", label: "Cyan", dot: "bg-cyan-400", ring: "border-cyan-400/50 bg-cyan-400/15 text-cyan-200" },
  { id: "emerald", label: "Emerald", dot: "bg-emerald-400", ring: "border-emerald-400/50 bg-emerald-400/15 text-emerald-200" },
  { id: "purple", label: "Purple", dot: "bg-purple-400", ring: "border-purple-400/50 bg-purple-400/15 text-purple-200" },
  { id: "amber", label: "Amber", dot: "bg-amber-400", ring: "border-amber-400/50 bg-amber-400/15 text-amber-200" },
  { id: "indigo", label: "Indigo", dot: "bg-indigo-400", ring: "border-indigo-400/50 bg-indigo-400/15 text-indigo-200" },
  { id: "rose", label: "Rose", dot: "bg-rose-400", ring: "border-rose-400/50 bg-rose-400/15 text-rose-200" },
];

export function getWishlistColorMeta(colorId: string | null | undefined): WishlistColorMeta {
  return WISHLIST_COLORS.find((c) => c.id === colorId) || WISHLIST_COLORS[0];
}

export async function getMyWishlists(): Promise<Wishlist[]> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) return [];

  const { data, error } = await supabase
    .from("wishlists")
    .select("id, name, color, created_at, share_token, is_public")
    .eq("user_id", userData.user.id)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data ?? []) as Wishlist[];
}

export async function createWishlist({
  name,
  color = "cyan",
}: {
  name: string;
  color?: string;
}): Promise<Wishlist> {
  const cleanName = String(name || "").trim();
  if (!cleanName) throw new Error("Enter a list name.");
  if (cleanName.length > 40) throw new Error("List name must be 40 characters or fewer.");

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("You must be signed in to create a list.");

  const { data, error } = await supabase
    .from("wishlists")
    .insert({ user_id: userData.user.id, name: cleanName, color })
    .select("id, name, color, created_at, share_token, is_public")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error(`You already have a list named "${cleanName}".`);
    }
    throw error;
  }
  return data as Wishlist;
}

export async function deleteWishlist(wishlistId: string): Promise<void> {
  const { error } = await supabase.from("wishlists").delete().eq("id", wishlistId);
  if (error) throw error;
}

export async function assignGameWishlist(
  trackedGameId: string,
  wishlistId: string | null | undefined,
): Promise<void> {
  const { error } = await supabase
    .from("tracked_games")
    .update({ wishlist_id: wishlistId || null, updated_at: new Date().toISOString() })
    .eq("id", trackedGameId);
  if (error) throw error;
}

function generateShareToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().replace(/-/g, "");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
}

export async function toggleWishlistSharing(
  wishlist: Wishlist,
  enable: boolean,
): Promise<Wishlist> {
  const nextToken = enable ? wishlist.share_token || generateShareToken() : wishlist.share_token || null;

  const { data, error } = await supabase
    .from("wishlists")
    .update({
      is_public: enable,
      share_token: nextToken,
    })
    .eq("id", wishlist.id)
    .select("id, name, color, created_at, share_token, is_public")
    .single();

  if (error) throw error;
  return data as Wishlist;
}

export async function getSharedWishlistByToken(
  token: string,
): Promise<SharedWishlistPayload | null> {
  const cleanToken = String(token || "").trim();
  if (!cleanToken) return null;

  const { data, error } = await supabase.rpc("get_shared_wishlist", {
    p_token: cleanToken,
  });

  if (error) throw error;
  return (data ?? null) as SharedWishlistPayload | null;
}

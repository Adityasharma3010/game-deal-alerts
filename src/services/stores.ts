import { supabase } from "../lib/supabase";
import type { LegacyStoreId } from "../types/domain";

export async function getMyPriceHistory(limit = 200) {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("You must be signed in to view price history.");

  const { data, error } = await supabase
    .from("price_history")
    .select(`
      id,
      price,
      original_price,
      discount_percent,
      currency,
      recorded_at,
      store_product:store_products (
        id,
        store,
        region_code,
        steam_package_id,
        product_title,
        edition,
        game:game_catalog ( id, title, cover_image_url )
      )
    `)
    .order("recorded_at", { ascending: false })
    .limit(Math.max(1, Math.min(Number(limit) || 200, 250)));

  if (error) throw error;
  return data ?? [];
}

export async function getMyAlertActivityCount(): Promise<number> {
  const { count, error } = await supabase
    .from("alert_events")
    .select("id", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

export function formatMoney(value: number | string | null | undefined, currency = "INR"): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency || "INR",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency || "INR"} ${amount}`;
  }
}

export function formatStoreName(store: LegacyStoreId | string | null | undefined): string {
  if (store === "steam") return "Steam";
  if (store === "epic") return "Epic Games";
  if (store === "xbox") return "Xbox Store";
  if (store === "ps") return "PlayStation Store";
  if (store === "gmg") return "Steam";
  return store || "Unknown store";
}

export function formatShortDate(value: string | number | Date | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatShortDateTime(value: string | number | Date | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

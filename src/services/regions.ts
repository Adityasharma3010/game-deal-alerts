import { supabase } from "../lib/supabase";
import type { RegionInfo } from "../types/domain";

const EURO_REGION_CODES = [
  "AT", "BE", "BG", "CY", "DE", "ES", "FI", "FR", "GR", "HR",
  "IE", "IT", "LU", "NL", "PT", "SK", "SI", "EE", "LV", "LT", "MT",
] as const;

const regionDisplayNames = new Intl.DisplayNames(["en"], { type: "region" });

export const SUPPORTED_REGIONS: RegionInfo[] = [
  { code: "IN", name: "India", currency: "INR" },
  { code: "US", name: "United States", currency: "USD" },
  { code: "GB", name: "United Kingdom", currency: "GBP" },
  { code: "CA", name: "Canada", currency: "CAD" },
  { code: "AU", name: "Australia", currency: "AUD" },
  { code: "NZ", name: "New Zealand", currency: "NZD" },
  { code: "JP", name: "Japan", currency: "JPY" },
  { code: "CN", name: "China", currency: "CNY" },
  { code: "KR", name: "South Korea", currency: "KRW" },
  { code: "CH", name: "Switzerland", currency: "CHF" },
  { code: "BR", name: "Brazil", currency: "BRL" },
  { code: "CO", name: "Colombia", currency: "COP" },
  { code: "AR", name: "Argentina", currency: "ARS" },
  { code: "CL", name: "Chile", currency: "CLP" },
  { code: "PE", name: "Peru", currency: "PEN" },
  { code: "MX", name: "Mexico", currency: "MXN" },
  { code: "SG", name: "Singapore", currency: "SGD" },
  { code: "HK", name: "Hong Kong", currency: "HKD" },
  { code: "TW", name: "Taiwan", currency: "TWD" },
  { code: "ID", name: "Indonesia", currency: "IDR" },
  { code: "MY", name: "Malaysia", currency: "MYR" },
  { code: "PH", name: "Philippines", currency: "PHP" },
  { code: "TH", name: "Thailand", currency: "THB" },
  { code: "VN", name: "Vietnam", currency: "VND" },
  { code: "UA", name: "Ukraine", currency: "UAH" },
  { code: "IL", name: "Israel", currency: "ILS" },
  { code: "KZ", name: "Kazakhstan", currency: "KZT" },
  { code: "KW", name: "Kuwait", currency: "KWD" },
  { code: "QA", name: "Qatar", currency: "QAR" },
  { code: "PL", name: "Poland", currency: "PLN" },
  { code: "SE", name: "Sweden", currency: "SEK" },
  { code: "NO", name: "Norway", currency: "NOK" },
  { code: "DK", name: "Denmark", currency: "DKK" },
  { code: "TR", name: "Türkiye", currency: "TRY" },
  { code: "ZA", name: "South Africa", currency: "ZAR" },
  { code: "RO", name: "Romania", currency: "RON" },
  { code: "CZ", name: "Czechia", currency: "CZK" },
  { code: "HU", name: "Hungary", currency: "HUF" },
  { code: "AE", name: "United Arab Emirates", currency: "AED" },
  { code: "SA", name: "Saudi Arabia", currency: "SAR" },
  ...EURO_REGION_CODES.map((code) => ({
    code,
    name: regionDisplayNames.of(code) || code,
    currency: "EUR",
  })),
];

export function getRegion(code: string | null | undefined): RegionInfo | null {
  return SUPPORTED_REGIONS.find((region) => region.code === String(code || "").toUpperCase()) || null;
}

export async function getMyRegionalPreference(): Promise<{ regionCode: string; currency: string }> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("You must be signed in to view regional settings.");

  const { data, error } = await supabase
    .from("profiles")
    .select("default_region_code, default_currency")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (error) throw error;
  const region = getRegion(data?.default_region_code || "IN") || getRegion("IN")!;
  return { regionCode: region.code, currency: region.currency };
}

export async function saveMyRegionalPreference(regionCode: string): Promise<RegionInfo> {
  const region = getRegion(regionCode);
  if (!region) throw new Error("Choose a supported country or region.");
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData.user) throw new Error("You must be signed in to update regional settings.");

  const { error } = await supabase
    .from("profiles")
    .update({ default_region_code: region.code, default_currency: region.currency })
    .eq("id", userData.user.id);
  if (error) throw error;
  return region;
}

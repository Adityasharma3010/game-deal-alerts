export interface SupabaseRpcResult {
  data: unknown;
  error: { code?: string; message?: string } | null;
}

export interface SupabaseLike {
  rpc(fn: string, params?: Record<string, unknown>): Promise<SupabaseRpcResult>;
}

export const REGION_CURRENCY_MAP: Readonly<Record<string, string>> = Object.freeze({
  IN: "INR", US: "USD", GB: "GBP", CA: "CAD", AU: "AUD", NZ: "NZD",
  JP: "JPY", CN: "CNY", KR: "KRW", CH: "CHF", BR: "BRL", CO: "COP",
  AR: "ARS", CL: "CLP", PE: "PEN", MX: "MXN",
  SG: "SGD", HK: "HKD", TW: "TWD", ID: "IDR", MY: "MYR", PH: "PHP",
  TH: "THB", VN: "VND", UA: "UAH", IL: "ILS", KZ: "KZT", KW: "KWD",
  QA: "QAR", PL: "PLN", SE: "SEK", NO: "NOK",
  DK: "DKK", TR: "TRY", ZA: "ZAR", RO: "RON", CZ: "CZK", HU: "HUF",
  AE: "AED", SA: "SAR",
  AT: "EUR", BE: "EUR", BG: "EUR", CY: "EUR", DE: "EUR", ES: "EUR",
  FI: "EUR", FR: "EUR", GR: "EUR", HR: "EUR", IE: "EUR", IT: "EUR",
  LU: "EUR", NL: "EUR", PT: "EUR", SK: "EUR", SI: "EUR", EE: "EUR",
  LV: "EUR", LT: "EUR", MT: "EUR",
});

export function getRegionCurrencyCode(regionCode: string | null | undefined): string | null {
  const region = String(regionCode || "").trim().toUpperCase();
  return REGION_CURRENCY_MAP[region] || null;
}

const REGION_CURRENCY_FALLBACK = REGION_CURRENCY_MAP;

/**
 * Resolve the expected storefront currency from the database's canonical
 * region mapping, falling back to the identical static table only if the
 * multi-region RPC migration has not been applied yet.
 */
export async function getExpectedRegionCurrency(
  supabase: SupabaseLike,
  regionCode: string | null | undefined,
): Promise<string> {
  const region = String(regionCode || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(region)) {
    throw new Error(`Invalid storefront region "${regionCode}".`);
  }

  let currency: string;
  const { data, error } = await supabase.rpc("gamepulse_currency_for_region", { p_region: region });
  if (error) {
    const missingRpc = error.code === "PGRST202" || /Could not find the function/i.test(error.message || "");
    if (!missingRpc) {
      throw new Error(`Could not resolve the expected currency for region ${region}: ${error.message}`);
    }
    currency = REGION_CURRENCY_FALLBACK[region] || "";
  } else {
    currency = String(data || "").trim().toUpperCase();
  }

  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error(`GamePulse does not have a currency mapping for region ${region}.`);
  }
  return currency;
}

export function assertRegionCurrency(
  regionCode: string,
  actualCurrency: string | null | undefined,
  expectedCurrency: string,
  storeName: string,
): void {
  const actual = String(actualCurrency || "").trim().toUpperCase();
  if (actual !== expectedCurrency) {
    throw new Error(
      `${storeName} returned ${actual || "an unknown currency"} for region ${regionCode}; ` +
      `GamePulse expects ${expectedCurrency}. Price was not recorded. Check the regional storefront URL or availability.`,
    );
  }
}

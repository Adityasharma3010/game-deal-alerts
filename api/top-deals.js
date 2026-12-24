import { getRegionCurrencyCode } from "./_lib/region-currency.js";

function formatMinorPrice(minorAmount, currency) {
  const value = Number(minorAmount);
  if (!Number.isFinite(value) || value < 0) return null;
  const major = value / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: major % 1 === 0 ? 0 : 2,
    }).format(major);
  } catch {
    return `${currency} ${major}`;
  }
}

export function normalizeSteamFeatured(payload, regionCode) {
  const expectedCurrency = getRegionCurrencyCode(regionCode) || "USD";
  const specials = Array.isArray(payload?.specials?.items) ? payload.specials.items : [];
  const topSellers = Array.isArray(payload?.top_sellers?.items) ? payload.top_sellers.items : [];

  const seen = new Set();
  const combined = [...specials, ...topSellers].filter((item) => {
    if (!item?.id || !item?.name || seen.has(item.id)) return false;
    seen.add(item.id);
    return Number(item.final_price) > 0;
  });

  return combined.slice(0, 4).map((item) => {
    const currency = String(item.currency || expectedCurrency).toUpperCase();
    const finalMinor = Number(item.final_price);
    const originalMinor = Number(item.original_price);
    const discountPercent = Number.isFinite(Number(item.discount_percent))
      ? Math.max(0, Math.min(100, Math.trunc(Number(item.discount_percent))))
      : 0;
    const price = Math.round(finalMinor) / 100;
    const originalPrice = Number.isFinite(originalMinor) && originalMinor > finalMinor
      ? Math.round(originalMinor) / 100
      : null;

    return {
      id: `steam-${item.id}`,
      steamAppId: item.id,
      platform: "steam",
      stores: ["steam"],
      title: item.name,
      edition: "Steam Storefront",
      regionCode,
      currency,
      price,
      originalPrice,
      priceFormatted: formatMinorPrice(finalMinor, currency),
      originalFormatted: originalPrice ? formatMinorPrice(originalMinor, currency) : null,
      discountPercent,
      headerImage: typeof item.header_image === "string" ? item.header_image : null,
      url: `https://store.steampowered.com/app/${item.id}/`,
    };
  });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const regionCode = String(req.query?.cc || "IN").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(regionCode)) {
    return res.status(400).json({ error: "Invalid two-letter region code." });
  }

  try {
    const url = new URL("https://store.steampowered.com/api/featuredcategories");
    url.searchParams.set("cc", regionCode.toLowerCase());
    url.searchParams.set("l", "english");

    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      throw new Error(`Steam returned HTTP ${response.status}`);
    }

    const payload = await response.json();
    const deals = normalizeSteamFeatured(payload, regionCode);

    return res.status(200).json({
      regionCode,
      currency: deals[0]?.currency || getRegionCurrencyCode(regionCode) || "USD",
      providers: {
        steam: "live",
        xbox: "planned",
        playstation: "planned",
      },
      deals,
    });
  } catch (error) {
    console.error("Top deals lookup failed:", error.message);
    return res.status(502).json({ error: "Unable to load live regional deals right now." });
  }
}

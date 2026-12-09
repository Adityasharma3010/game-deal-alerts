const EPIC_FREE_GAMES_URL =
  "https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions";

function extractEpicSlug(item) {
  const mappings = item?.catalogNs?.mappings;
  if (Array.isArray(mappings) && mappings.length > 0) {
    const pageSlug = mappings.find((m) => m?.pageSlug)?.pageSlug;
    if (pageSlug) return pageSlug;
  }
  return item?.productSlug || item?.urlSlug || null;
}

function extractCoverImage(item) {
  const images = Array.isArray(item?.keyImages) ? item.keyImages : [];
  const preferred =
    images.find((img) => img.type === "OfferImageWide") ||
    images.find((img) => img.type === "DieselStoreFrontWide") ||
    images.find((img) => img.type === "Thumbnail") ||
    images[0];
  return preferred?.url || null;
}

export function normalizeEpicFreeGames(payload) {
  const elements = payload?.data?.Catalog?.searchStore?.elements;
  if (!Array.isArray(elements)) return { currentFree: [], upcomingFree: [] };

  const currentFree = [];
  const upcomingFree = [];

  for (const item of elements) {
    const promos = item?.promotions;
    const activePromo = promos?.promotionalOffers?.[0]?.promotionalOffers?.[0];
    const upcomingPromo = promos?.upcomingPromotionalOffers?.[0]?.promotionalOffers?.[0];
    const totalPrice = item?.price?.totalPrice;
    const isCurrentlyFree =
      Boolean(activePromo) &&
      activePromo?.discountSetting?.discountPercentage === 0 &&
      totalPrice?.discountPrice === 0;
    const isUpcomingFree =
      !isCurrentlyFree &&
      Boolean(upcomingPromo) &&
      upcomingPromo?.discountSetting?.discountPercentage === 0;

    if (!isCurrentlyFree && !isUpcomingFree) continue;

    const slug = extractEpicSlug(item)?.replace(/\/home$/, "");
    const storeUrl =
      slug && /^[a-z0-9][a-z0-9-_]*$/i.test(slug)
        ? `https://store.epicgames.com/en-US/p/${slug}`
        : "https://store.epicgames.com/en-US/free-games";

    const divisor = Math.pow(10, Number(totalPrice?.currencyInfo?.decimals ?? 2));
    const originalPrice = Number.isFinite(Number(totalPrice?.originalPrice))
      ? Number(totalPrice.originalPrice) / divisor
      : null;

    const entry = {
      id: item.id || item.title,
      title: item.title || "Epic Games Title",
      coverImageUrl: extractCoverImage(item),
      originalPrice,
      currency: totalPrice?.currencyCode || "USD",
      storeUrl,
      startDate: (isCurrentlyFree ? activePromo?.startDate : upcomingPromo?.startDate) || null,
      endDate: (isCurrentlyFree ? activePromo?.endDate : upcomingPromo?.endDate) || null,
    };

    if (isCurrentlyFree) currentFree.push(entry);
    else upcomingFree.push(entry);
  }

  return { currentFree, upcomingFree };
}

export default async function handler(req, res) {
  const cc = String(req.query?.cc || "IN").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) {
    return res.status(400).json({ error: "Valid two-letter country code is required." });
  }

  try {
    const url = `${EPIC_FREE_GAMES_URL}?locale=en-US&country=${cc}&allowCountries=${cc}`;
    const upstream = await fetch(url, {
      headers: { "User-Agent": "GamePulse/1.0 (+https://game-deal-alerts.vercel.app)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      return res.status(502).json({ error: `Epic Games Store responded with ${upstream.status}` });
    }
    const json = await upstream.json();
    res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=7200");
    return res.status(200).json({ regionCode: cc, ...normalizeEpicFreeGames(json) });
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to fetch Epic Games Store promotions." });
  }
}

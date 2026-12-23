import { getRegionCurrencyCode } from "./region-currency.js";

const PS_CHIHIRO_URL = "https://store.playstation.com/store/api/chihiro/00_09_000/tumbler";
const PS_GRAPHQL_URL = "https://web.np.playstation.com/api/graphql/v1/op";
const PS_PRODUCT_HASH = "a128042177bd93dd831164103d53b73ef790d56f51dae647064cb8f9d9fc9d1a";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

const PS_MINOR_UNIT_CURRENCIES = new Set(["USD", "GBP", "EUR", "CAD", "AUD"]);

function parsePsPrice(rawPrice, displayPrice, currency) {
  const numeric = Number(rawPrice);
  if (Number.isFinite(numeric) && numeric >= 0) {
    // Chihiro returns whole INR for India (e.g. 2999 = Rs 2,999), cents for USD/EUR/GBP/CAD/AUD (e.g. 1999 = $19.99).
    if (currency === "INR") return numeric;
    if (PS_MINOR_UNIT_CURRENCIES.has(currency) && numeric >= 100 && !String(displayPrice || "").includes(",")) {
      return Math.round(numeric) / 100;
    }
    const parsedDisplay = String(displayPrice || "").replace(/[^0-9.]/g, "");
    const fromDisplay = Number(parsedDisplay);
    if (Number.isFinite(fromDisplay) && fromDisplay >= 0 && parsedDisplay !== "") {
      return fromDisplay;
    }
    return numeric;
  }
  const parsedDisplay = String(displayPrice || "").replace(/[^0-9.]/g, "");
  const fromDisplay = Number(parsedDisplay);
  return Number.isFinite(fromDisplay) && fromDisplay >= 0 && parsedDisplay !== "" ? fromDisplay : null;
}

function isModernPlatform(platforms) {
  if (!Array.isArray(platforms) || platforms.length === 0) return true;
  return platforms.some((p) => /ps5|ps4/i.test(String(p || "")));
}

function extractProductIdFromUrl(rawUrl) {
  const match = String(rawUrl || "").match(/\/product\/([A-Z0-9_-]+)/i);
  return match?.[1] || null;
}

function extractCoverImage(item) {
  const images = Array.isArray(item?.images) ? item.images : [];
  const preferred =
    images.find((img) => img?.type === 10) ||
    images.find((img) => img?.type === 1) ||
    images[0];
  return preferred?.url || null;
}

export function normalizePlayStationLinks(links, regionCode) {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const currency = getRegionCurrencyCode(cc) || "USD";
  if (!Array.isArray(links)) return [];

  const seen = new Set();
  const mapped = [];

  for (const item of links) {
    const id = String(item?.id || "").trim();
    const title = String(item?.name || "").trim();
    if (!id || !title || seen.has(id)) continue;

    const contentType = String(item?.game_contentType || "").toLowerCase();
    if (contentType && !/(full game|bundle|game|edition)/i.test(contentType)) continue;
    if (/\b(upgrade|soundtrack|artbook|avatar|theme|season pass|coins|points|pack|dlc|add-on|demo|trial)\b/i.test(title)) {
      continue;
    }

    const sku = item?.default_sku || {};
    const displayPrice = sku?.display_price || "";
    const currentPrice = parsePsPrice(sku?.price, displayPrice, currency);
    const reward = Array.isArray(sku?.rewards) ? sku.rewards[0] : null;
    const rewardDisplay = reward?.display_price || "";
    const discounted = reward ? parsePsPrice(reward?.price, rewardDisplay, currency) : null;
    const finalPrice = discounted !== null && currentPrice !== null && discounted < currentPrice ? discounted : currentPrice;
    const originalPrice = discounted !== null && currentPrice !== null && discounted < currentPrice ? currentPrice : null;
    const discountPercent =
      originalPrice && originalPrice > 0 && finalPrice !== null
        ? Math.max(0, Math.min(100, Math.round((1 - finalPrice / originalPrice) * 100)))
        : 0;

    seen.add(id);
    mapped.push({
      id,
      store: "ps",
      title,
      coverImageUrl: extractCoverImage(item),
      currentPrice: finalPrice,
      originalPrice,
      discountPercent,
      currency,
      isModern: isModernPlatform(item?.playable_platform),
      storeUrl: `https://store.playstation.com/en-${cc.toLowerCase()}/product/${encodeURIComponent(id)}`,
    });
  }

  const modern = mapped.filter((g) => g.isModern);
  const chosen = modern.length > 0 ? modern : mapped;
  return chosen.map((item) => {
    const rest = { ...item };
    delete rest.isModern;
    return rest;
  });
}

export async function searchPlayStationGames(query, regionCode = "IN") {
  const q = String(query || "").trim();
  const cc = String(regionCode || "IN").trim().toUpperCase();
  if (q.length < 2) return [];

  const url = `${PS_CHIHIRO_URL}/${encodeURIComponent(cc)}/en/999/${encodeURIComponent(q)}?suggested_size=25&mode=game`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`PlayStation search returned ${res.status}`);
  }
  const json = await res.json();
  return normalizePlayStationLinks(json?.links, cc);
}

export async function fetchPlayStationMedia({ title, psUrl, regionCode = "IN" }) {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  let productId = extractProductIdFromUrl(psUrl);

  if (!productId && title) {
    const matches = await searchPlayStationGames(title, cc).catch(() => []);
    productId = matches[0]?.id || null;
  }

  if (!productId) {
    return { store: "ps", trailerUrl: null, hlsUrl: null, trailerPoster: null, trailers: [], screenshots: [] };
  }

  const ext = JSON.stringify({ persistedQuery: { version: 1, sha256Hash: PS_PRODUCT_HASH } });
  const vars = JSON.stringify({ productId });
  const res = await fetch(
    `${PS_GRAPHQL_URL}?operationName=metGetProductById&variables=${encodeURIComponent(vars)}&extensions=${encodeURIComponent(ext)}`,
    {
      headers: {
        "User-Agent": UA,
        "Content-Type": "application/json",
        "x-psn-store-locale-override": `en-${cc}`,
      },
      signal: AbortSignal.timeout(8000),
    },
  ).catch(() => null);

  if (!res?.ok) {
    return { store: "ps", trailerUrl: null, hlsUrl: null, trailerPoster: null, trailers: [], screenshots: [] };
  }

  const json = await res.json().catch(() => null);
  const media = Array.isArray(json?.data?.productRetrieve?.media) ? json.data.productRetrieve.media : [];
  const trailers = [];
  const screenshots = [];
  const seen = new Set();

  for (const entry of media) {
    const url = entry?.url;
    if (!url || typeof url !== "string" || !url.startsWith("https://") || seen.has(url)) continue;
    seen.add(url);
    if (entry?.type === "VIDEO" || /\.mp4(\?|$)/i.test(url)) {
      trailers.push({ trailerUrl: url, hlsUrl: null, trailerPoster: null });
    } else if (entry?.type === "IMAGE") {
      screenshots.push(url);
    }
  }

  const poster = screenshots[0] || null;
  const enrichedTrailers = trailers.map((t) => ({ ...t, trailerPoster: poster }));

  return {
    store: "ps",
    psUrl: `https://store.playstation.com/en-${cc.toLowerCase()}/product/${encodeURIComponent(productId)}`,
    trailerUrl: enrichedTrailers[0]?.trailerUrl || null,
    hlsUrl: null,
    trailerPoster: poster,
    trailers: enrichedTrailers,
    screenshots,
  };
}

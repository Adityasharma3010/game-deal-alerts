import { getRegionCurrencyCode } from "./region-currency.ts";

const PS_CHIHIRO_URL = "https://store.playstation.com/store/api/chihiro/00_09_000/tumbler";
const PS_GRAPHQL_URL = "https://web.np.playstation.com/api/graphql/v1/op";
const PS_PRODUCT_HASH = "a128042177bd93dd831164103d53b73ef790d56f51dae647064cb8f9d9fc9d1a";
const PSN_AUTH_URL = "https://ca.account.sony.com/api/authz/v3/oauth/authorize";
const PSN_TOKEN_URL = "https://ca.account.sony.com/api/authz/v3/oauth/token";
const PSN_CLIENT_ID = "09515159-7237-4370-9b40-3806e67c0891";
const PSN_CLIENT_AUTH = "Basic MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";

const PS_MINOR_UNIT_CURRENCIES = new Set(["USD", "GBP", "EUR", "CAD", "AUD"]);

interface PsReward {
  isPlus?: boolean;
  price?: number | string | null;
  display_price?: string | null;
}

interface PsSku {
  price?: number | string | null;
  display_price?: string | null;
  rewards?: PsReward[];
}

interface PsImage {
  type?: number;
  url?: string | null;
}

export interface PsRawLinkItem {
  id?: string | null;
  name?: string | null;
  game_contentType?: string | null;
  default_sku?: PsSku | null;
  images?: PsImage[] | null;
  playable_platform?: string[] | null;
}

export interface PsNormalizedGame {
  id: string;
  store: "ps";
  title: string;
  coverImageUrl: string | null;
  currentPrice: number | null;
  originalPrice: number | null;
  discountPercent: number;
  currency: string;
  isPsPlusPrice?: boolean;
  personalized?: boolean;
  storeUrl: string;
  isPsPlusMonthly?: boolean;
}

interface PsSearchOptions {
  preferPsPlus?: boolean;
  npsso?: string | null;
}

interface PsMediaEntry {
  url?: string | null;
  type?: string | null;
}

export interface PsTrailer {
  trailerUrl: string;
  hlsUrl: null;
  trailerPoster: string | null;
}

export interface PsMediaResult {
  store: "ps";
  psUrl?: string;
  trailerUrl: string | null;
  hlsUrl: null;
  trailerPoster: string | null;
  trailers: PsTrailer[];
  screenshots: string[];
}

export interface PsCatalogEntry {
  id: string;
  store: "ps";
  title: string;
  platforms: string;
  tier: string;
  storeUrl: string;
  coverImageUrl?: string | null;
}

export interface PsPlusMonthlyResult {
  monthLabel: string | null;
  announcementTitle: string | null;
  announcementUrl: string | null;
  games: PsNormalizedGame[];
  catalog: PsCatalogEntry[];
  catalogMonthLabel: string | null;
  catalogUrl: string | null;
}

function parseDisplayPriceAmount(displayPrice: string | null | undefined): number | null {
  const cleaned = String(displayPrice || "").replace(/[^0-9.]/g, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function isValidNpsso(token: string | null | undefined): boolean {
  return /^[A-Za-z0-9]{32,128}$/.test(String(token || "").trim());
}

// Exchanges a user-supplied npsso cookie purely in memory for a short-lived PSN access token.
// Neither value is ever logged or persisted on the server.
export async function exchangeNpssoForAccessToken(npsso: string): Promise<string> {
  const clean = String(npsso || "").trim();
  if (!isValidNpsso(clean)) {
    throw new Error("Invalid npsso token format.");
  }

  const authParams = new URLSearchParams({
    access_type: "offline",
    client_id: PSN_CLIENT_ID,
    response_type: "code",
    scope: "psn:mobile.v2.core psn:clientapp",
    redirect_uri: "com.scee.psxandroid.scecompcall://redirect",
  });

  const codeRes = await fetch(`${PSN_AUTH_URL}?${authParams.toString()}`, {
    method: "GET",
    headers: {
      Cookie: `npsso=${clean}`,
      "User-Agent": UA,
    },
    redirect: "manual",
    signal: AbortSignal.timeout(7000),
  });

  const location = codeRes.headers.get("location") || "";
  const codeMatch = location.match(/[?&]code=([^&]+)/);
  if (!codeMatch?.[1]) {
    throw new Error("PSN session token expired or rejected by Sony.");
  }

  const tokenBody = new URLSearchParams({
    code: decodeURIComponent(codeMatch[1]),
    redirect_uri: "com.scee.psxandroid.scecompcall://redirect",
    grant_type: "authorization_code",
    token_format: "jwt",
  });

  const tokenRes = await fetch(PSN_TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: PSN_CLIENT_AUTH,
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": UA,
    },
    body: tokenBody.toString(),
    signal: AbortSignal.timeout(7000),
  });

  if (!tokenRes.ok) {
    throw new Error("Unable to exchange PSN session token.");
  }
  const tokenJson = (await tokenRes.json().catch(() => null)) as { access_token?: string } | null;
  if (!tokenJson?.access_token) {
    throw new Error("PSN did not return an access token.");
  }
  return tokenJson.access_token;
}

async function fetchPersonalizedProductPrice(
  productId: string,
  regionCode: string,
  accessToken: string,
): Promise<{
  currentPrice: number | null;
  originalPrice: number | null;
  discountPercent: number;
  currency: string;
  personalized: true;
} | null> {
  const ext = JSON.stringify({ persistedQuery: { version: 1, sha256Hash: PS_PRODUCT_HASH } });
  const vars = JSON.stringify({ productId });
  const res = await fetch(
    `${PS_GRAPHQL_URL}?operationName=metGetProductById&variables=${encodeURIComponent(vars)}&extensions=${encodeURIComponent(ext)}`,
    {
      headers: {
        "User-Agent": UA,
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
        "x-psn-store-locale-override": `en-${regionCode}`,
      },
      signal: AbortSignal.timeout(6000),
    },
  ).catch(() => null);

  if (!res?.ok) return null;
  const json = (await res.json().catch(() => null)) as {
    data?: {
      productRetrieve?: {
        skus?: Array<{ price?: { discountedPrice?: string; basePrice?: string; currencyCode?: string } }>;
        webctas?: Array<{ price?: { discountedPrice?: string; basePrice?: string; currencyCode?: string } }>;
      };
    };
  } | null;
  const priceObj =
    json?.data?.productRetrieve?.skus?.[0]?.price ||
    json?.data?.productRetrieve?.webctas?.[0]?.price ||
    null;
  if (!priceObj) return null;
  const discounted = parseDisplayPriceAmount(priceObj.discountedPrice);
  const base = parseDisplayPriceAmount(priceObj.basePrice);
  if (discounted === null && base === null) return null;
  const currentPrice = discounted ?? base;
  const originalPrice = base !== null && currentPrice !== null && base > currentPrice ? base : null;
  const discountPercent =
    originalPrice && originalPrice > 0 && currentPrice !== null
      ? Math.max(0, Math.min(100, Math.round((1 - currentPrice / originalPrice) * 100)))
      : 0;
  return {
    currentPrice,
    originalPrice,
    discountPercent,
    currency: priceObj.currencyCode || getRegionCurrencyCode(regionCode) || "USD",
    personalized: true,
  };
}

function parsePsPrice(
  rawPrice: number | string | null | undefined,
  displayPrice: string | null | undefined,
  currency: string,
): number | null {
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

function isModernPlatform(platforms: string[] | null | undefined): boolean {
  if (!Array.isArray(platforms) || platforms.length === 0) return true;
  return platforms.some((p) => /ps5|ps4/i.test(String(p || "")));
}

function extractProductIdFromUrl(rawUrl: string | null | undefined): string | null {
  const match = String(rawUrl || "").match(/\/product\/([A-Z0-9_-]+)/i);
  return match?.[1] || null;
}

function extractCoverImage(item: PsRawLinkItem): string | null {
  const images = Array.isArray(item?.images) ? item.images : [];
  const preferred =
    images.find((img) => img?.type === 10) ||
    images.find((img) => img?.type === 1) ||
    images[0];
  return preferred?.url || null;
}

export function normalizePlayStationLinks(
  links: PsRawLinkItem[] | null | undefined,
  regionCode: string,
  { preferPsPlus = false }: { preferPsPlus?: boolean } = {},
): PsNormalizedGame[] {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const currency = getRegionCurrencyCode(cc) || "USD";
  if (!Array.isArray(links)) return [];

  const seen = new Set<string>();
  const mapped: Array<PsNormalizedGame & { isModern?: boolean }> = [];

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
    const rewards = Array.isArray(sku?.rewards) ? sku.rewards : [];
    const psPlusReward = rewards.find((r) => r?.isPlus);
    const regularReward = rewards.find((r) => !r?.isPlus);
    const reward = (preferPsPlus && psPlusReward) || regularReward || null;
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
      isPsPlusPrice: Boolean(preferPsPlus && psPlusReward && discounted !== null && discounted < (currentPrice ?? Infinity)),
      personalized: false,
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

export async function searchPlayStationGames(
  query: string,
  regionCode = "IN",
  options: PsSearchOptions = {},
): Promise<PsNormalizedGame[]> {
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
  const json = (await res.json()) as { links?: PsRawLinkItem[] };
  const games = normalizePlayStationLinks(json?.links, cc, { preferPsPlus: Boolean(options.preferPsPlus) });

  // Optional session-only personalized lookup using user-supplied npsso (in memory only, never persisted/logged).
  if (options.npsso && games.length > 0) {
    try {
      const accessToken = await exchangeNpssoForAccessToken(options.npsso);
      const enriched = await Promise.all(
        games.slice(0, 6).map(async (game) => {
          const personal = await fetchPersonalizedProductPrice(game.id, cc, accessToken);
          return personal ? { ...game, ...personal } : game;
        }),
      );
      return [...enriched, ...games.slice(6)];
    } catch {
      return games;
    }
  }

  return games;
}

function normalizeStrictTitle(value: string | null | undefined): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[’'"`™®©:–—-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchPlayStationMedia({
  title,
  psUrl,
  regionCode = "IN",
}: {
  title?: string | null;
  psUrl?: string | null;
  regionCode?: string;
}): Promise<PsMediaResult> {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  let productId = extractProductIdFromUrl(psUrl);

  if (!productId && title) {
    const matches = await searchPlayStationGames(title, cc).catch(() => []);
    const target = normalizeStrictTitle(title);
    const exactMatch =
      matches.find((m) => normalizeStrictTitle(m.title) === target) ||
      matches.find((m) => normalizeStrictTitle(m.title).startsWith(`${target} `));
    productId = exactMatch?.id || null;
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

  const json = (await res.json().catch(() => null)) as {
    data?: {
      productRetrieve?: {
        media?: PsMediaEntry[];
        concept?: { media?: PsMediaEntry[] };
      };
    };
  } | null;
  const prod = json?.data?.productRetrieve;
  const media: PsMediaEntry[] = [
    ...(Array.isArray(prod?.media) ? prod.media : []),
    ...(Array.isArray(prod?.concept?.media) ? prod.concept.media : []),
  ];
  const trailers: PsTrailer[] = [];
  const screenshots: string[] = [];
  const seen = new Set<string>();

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

const PS_BLOG_RSS_URL = "https://blog.playstation.com/tag/playstation-plus/feed/";

function decodeHtmlEntities(str: string | null | undefined): string {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&#8216;|&lsquo;/g, "‘")
    .replace(/&#8211;|&ndash;/g, "–")
    .replace(/&#8212;|&mdash;/g, "—")
    .replace(/&#038;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function lookupSteamHeaderFallback(title: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(title)}&l=english&cc=US`,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(3000) },
    );
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as { items?: Array<{ id?: number; name?: string }> } | null;
    const items = Array.isArray(json?.items) ? json.items : [];
    const target = normalizeStrictTitle(title);
    const hit =
      items.find((it) => normalizeStrictTitle(it?.name) === target) ||
      items.find((it) => normalizeStrictTitle(it?.name).startsWith(`${target} `)) ||
      items[0];
    if (!hit?.id) return null;
    return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${hit.id}/header.jpg`;
  } catch {
    return null;
  }
}

function parsePsCatalogEntries(body: string, fallbackUrl: string): PsCatalogEntry[] {
  const catalog: PsCatalogEntry[] = [];
  const seen = new Set<string>();
  let currentTier = "Extra / Premium";

  const strongs = [...String(body || "").matchAll(/<strong[^>]*>([\s\S]*?)<\/strong>/gi)].map((m) =>
    decodeHtmlEntities(m[1].replace(/<[^>]+>/g, "")),
  );

  for (const text of strongs) {
    if (!text) continue;
    if (/playstation plus premium/i.test(text) && !text.includes("|")) {
      currentTier = "Premium";
      continue;
    }
    if (/extra and premium/i.test(text)) {
      currentTier = "Extra / Premium";
      continue;
    }
    const pipeIdx = text.indexOf("|");
    if (pipeIdx === -1) continue;
    const title = text.slice(0, pipeIdx).trim();
    const platforms = text.slice(pipeIdx + 1).trim();
    if (!title || !/ps4|ps5|ps1|ps2|psp|ps vr/i.test(platforms)) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    catalog.push({
      id: `ps-cat-${key.replace(/[^a-z0-9]+/g, "-")}`,
      store: "ps",
      title,
      platforms,
      tier: currentTier,
      storeUrl: fallbackUrl,
    });
  }
  return catalog;
}

export async function fetchPsPlusMonthlyGames(regionCode = "IN"): Promise<PsPlusMonthlyResult> {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const res = await fetch(PS_BLOG_RSS_URL, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) {
    return { monthLabel: null, announcementTitle: null, announcementUrl: null, games: [], catalog: [], catalogMonthLabel: null, catalogUrl: null };
  }

  const xml = await res.text();
  const itemBlocks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  const monthlyBlock = itemBlocks.find((b) => /<title>[^<]*playstation plus monthly games for/i.test(b));
  const catalogBlock = itemBlocks.find((b) => /<title>[^<]*playstation plus game catalog for/i.test(b));

  let monthLabel: string | null = null;
  let announcementTitle: string | null = null;
  let announcementUrl: string | null = null;
  let games: PsNormalizedGame[] = [];

  if (monthlyBlock) {
    announcementTitle = decodeHtmlEntities(monthlyBlock.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/)?.[1] || "");
    announcementUrl = decodeHtmlEntities(monthlyBlock.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "");
    const match = announcementTitle.match(/Monthly Games for\s+([^:]+):\s*(.+)$/i);
    monthLabel = match?.[1]?.trim() || null;
    const rawList = match?.[2] || "";
    const titles = rawList
      .split(/,\s*|\s+and\s+/i)
      .map((t) => decodeHtmlEntities(t).replace(/\.$/, "").trim())
      .filter((t) => t.length >= 2)
      .slice(0, 4);

    games = await Promise.all(
      titles.map(async (title) => {
        const results = await searchPlayStationGames(title, cc).catch(() => []);
        const target = normalizeStrictTitle(title);
        const hit =
          results.find((g) => normalizeStrictTitle(g.title) === target) ||
          results.find((g) => normalizeStrictTitle(g.title).startsWith(`${target} `)) ||
          results[0] ||
          null;
        const coverImageUrl = hit?.coverImageUrl || (await lookupSteamHeaderFallback(title));
        return {
          id: hit?.id || `ps-plus-${target.replace(/\s+/g, "-")}`,
          store: "ps" as const,
          title,
          coverImageUrl,
          currentPrice: 0,
          originalPrice: hit?.currentPrice && hit.currentPrice > 0 ? hit.currentPrice : null,
          discountPercent: 100,
          currency: getRegionCurrencyCode(cc) || "INR",
          storeUrl: hit?.storeUrl || announcementUrl || `https://store.playstation.com/en-${cc.toLowerCase()}/search/${encodeURIComponent(title)}`,
          isPsPlusMonthly: true,
        };
      }),
    );
  }

  let catalogMonthLabel: string | null = null;
  let catalogUrl: string | null = null;
  let catalog: PsCatalogEntry[] = [];

  if (catalogBlock) {
    const catTitle = decodeHtmlEntities(catalogBlock.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/)?.[1] || "");
    catalogUrl = decodeHtmlEntities(catalogBlock.match(/<link>([\s\S]*?)<\/link>/)?.[1] || "");
    const catMatch = catTitle.match(/Game Catalog for\s+([^:]+):/i);
    catalogMonthLabel = catMatch?.[1]?.trim() || monthLabel;
    const catBody = catalogBlock.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/)?.[1] || "";
    const rawCatalog = parsePsCatalogEntries(catBody, catalogUrl).slice(0, 12);

    catalog = await Promise.all(
      rawCatalog.map(async (entry) => {
        const results = await searchPlayStationGames(entry.title, cc).catch(() => []);
        const target = normalizeStrictTitle(entry.title);
        const hit =
          results.find((g) => normalizeStrictTitle(g.title) === target) ||
          results.find((g) => normalizeStrictTitle(g.title).startsWith(`${target} `)) ||
          null;
        const coverImageUrl = hit?.coverImageUrl || (await lookupSteamHeaderFallback(entry.title));
        return {
          ...entry,
          coverImageUrl,
          storeUrl: hit?.storeUrl || entry.storeUrl,
        };
      }),
    );
  }

  return { monthLabel, announcementTitle, announcementUrl, games, catalog, catalogMonthLabel, catalogUrl };
}

const PS_FEATURED_QUERIES = ["Cyberpunk 2077", "Alan Wake 2", "Elden Ring", "God of War"];

export async function fetchPlayStationFeaturedDeals(regionCode = "IN"): Promise<PsNormalizedGame[]> {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const batches = await Promise.all(
    PS_FEATURED_QUERIES.map((q) => searchPlayStationGames(q, cc).catch(() => [])),
  );
  const seen = new Set<string>();
  const out: PsNormalizedGame[] = [];
  for (let i = 0; i < batches.length; i += 1) {
    const target = normalizeStrictTitle(PS_FEATURED_QUERIES[i]);
    const pick =
      batches[i].find((g) => g.currentPrice && g.currentPrice > 0 && normalizeStrictTitle(g.title) === target) ||
      batches[i].find((g) => g.currentPrice && g.currentPrice > 0 && normalizeStrictTitle(g.title).startsWith(target)) ||
      batches[i].find((g) => g.currentPrice && g.currentPrice > 0);
    if (pick && !seen.has(pick.id)) {
      seen.add(pick.id);
      out.push(pick);
    }
  }
  return out;
}

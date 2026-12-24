import { getRegionCurrencyCode } from "./_lib/region-currency.ts";
import {
  exchangeNpssoForAccessToken,
  fetchPlayStationFeaturedDeals,
  fetchPlayStationMedia,
  fetchPsPlusMonthlyGames,
  searchPlayStationGames,
} from "./_lib/ps-store.ts";
import { fetchSteamFreeToKeep, fetchXboxGamePassMonthly } from "./_lib/store-highlights.ts";

const XBOX_AUTOSUGGEST_URL = "https://displaycatalog.mp.microsoft.com/v7.0/productFamilies/autosuggest";
const XBOX_CATALOG_URL = "https://displaycatalog.mp.microsoft.com/v7.0/products";

const IMAGE_PRIORITY = [
  "SuperHeroArt",
  "TitledHeroArt",
  "BrandedKeyArt",
  "FeaturePromotionalSquareArt",
  "BoxArt",
  "Poster",
];

function normalizeImageUri(uri) {
  if (!uri || typeof uri !== "string") return null;
  if (uri.startsWith("https://")) return uri;
  if (uri.startsWith("//")) return `https:${uri}`;
  return null;
}

function extractCoverImage(product) {
  const images = product?.LocalizedProperties?.[0]?.Images;
  if (!Array.isArray(images) || images.length === 0) return null;
  for (const purpose of IMAGE_PRIORITY) {
    const match = images.find((img) => img?.ImagePurpose === purpose && img?.Uri);
    if (match) return normalizeImageUri(match.Uri);
  }
  return normalizeImageUri(images[0]?.Uri);
}

function extractBestPrice(product, expectedCurrency) {
  const skuList = Array.isArray(product?.DisplaySkuAvailabilities)
    ? product.DisplaySkuAvailabilities
    : [];
  let fallback = null;

  for (const sku of skuList) {
    const avails = Array.isArray(sku?.Availabilities) ? sku.Availabilities : [];
    for (const avail of avails) {
      const price = avail?.OrderManagementData?.Price;
      if (!price) continue;
      const currency = String(price.CurrencyCode || "").toUpperCase();
      const listPrice = Number(price.ListPrice);
      const msrp = Number(price.MSRP);
      if (!Number.isFinite(listPrice) || listPrice < 0) continue;

      const actions = Array.isArray(avail?.Actions) ? avail.Actions : [];
      const isPurchase = actions.includes("Purchase");

      if (currency === expectedCurrency && listPrice >= 0 && isPurchase) {
        return {
          currency,
          currentPrice: Math.round(listPrice * 100) / 100,
          originalPrice: Number.isFinite(msrp) && msrp > listPrice ? Math.round(msrp * 100) / 100 : null,
        };
      }
      if (!fallback && currency === expectedCurrency && listPrice >= 0) {
        fallback = {
          currency,
          currentPrice: Math.round(listPrice * 100) / 100,
          originalPrice: Number.isFinite(msrp) && msrp > listPrice ? Math.round(msrp * 100) / 100 : null,
        };
      }
    }
  }
  return fallback;
}

export function normalizeXboxProducts(products, regionCode) {
  const cc = String(regionCode || "IN").toUpperCase();
  const expectedCurrency = getRegionCurrencyCode(cc) || "USD";
  if (!Array.isArray(products)) return [];

  return products
    .map((prod) => {
      const id = prod?.ProductId;
      const title = prod?.LocalizedProperties?.[0]?.ProductTitle;
      const priceInfo = extractBestPrice(prod, expectedCurrency);
      if (!id || !title || !priceInfo) return null;

      const { currentPrice, originalPrice, currency } = priceInfo;
      const discountPercent =
        originalPrice && originalPrice > 0
          ? Math.max(0, Math.min(100, Math.round((1 - currentPrice / originalPrice) * 100)))
          : 0;

      return {
        id,
        store: "xbox",
        title,
        coverImageUrl: extractCoverImage(prod),
        currentPrice,
        originalPrice,
        discountPercent,
        currency,
        storeUrl: `https://www.xbox.com/en-${cc.toLowerCase()}/games/store/game/${encodeURIComponent(id)}`,
      };
    })
    .filter(Boolean);
}

function toRoman(num) {
  let n = Number(num);
  if (!Number.isInteger(n) || n < 2 || n > 39) return null;
  const pairs = [
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let out = "";
  for (const [val, sym] of pairs) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function fromRoman(str) {
  const s = String(str || "").toUpperCase();
  if (!/^(?:X{0,3})(?:IX|IV|V?I{0,3})$/.test(s) || !s) return null;
  const vals = { I: 1, V: 5, X: 10 };
  let total = 0;
  for (let i = 0; i < s.length; i += 1) {
    const cur = vals[s[i]];
    const next = vals[s[i + 1]] || 0;
    total += cur < next ? -cur : cur;
  }
  return total >= 2 && total <= 39 ? String(total) : null;
}

const ROMAN_WORD_RE = /\b(x{0,3}(?:ix|iv|v?i{0,3}))\b/gi;
function hasRomanNumeral(text) {
  const words = String(text || "").split(/[^a-zA-Z]+/).filter(Boolean);
  return words.some((w) => fromRoman(w) !== null);
}

const ALIAS_MAP = [
  [/\bgta\b/gi, "Grand Theft Auto"],
  [/\brdr\b/gi, "Red Dead Redemption"],
  [/\bcod\b/gi, "Call of Duty"],
  [/\bff\b/gi, "Final Fantasy"],
  [/\bmgs\b/gi, "Metal Gear Solid"],
];

function expandSearchVariants(raw) {
  const variants = new Set([raw]);
  let expanded = raw;
  for (const [re, full] of ALIAS_MAP) {
    if (re.test(expanded)) {
      expanded = expanded.replace(re, full);
      variants.add(expanded);
    }
  }
  for (const term of [...variants]) {
    const toRomanTerm = term.replace(/\b([2-9]|[1-3]\d)\b/g, (m) => toRoman(m) || m);
    if (toRomanTerm !== term) variants.add(toRomanTerm);
    const toArabicTerm = term.replace(ROMAN_WORD_RE, (m) => fromRoman(m) || m);
    if (toArabicTerm !== term) variants.add(toArabicTerm);
  }
  return [...variants].slice(0, 4);
}

function extractBigIdFromUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const match = rawUrl.match(/\/([A-Z0-9]{12})(?:[/?#]|$)/i);
  return match?.[1] || null;
}

export function normalizeXboxMedia(product) {
  const lp = product?.LocalizedProperties?.[0];
  if (!lp) {
    return { store: "xbox", trailerUrl: null, hlsUrl: null, trailerPoster: null, trailers: [], screenshots: [] };
  }

  const videos = Array.isArray(lp.CMSVideos) ? [...lp.CMSVideos] : [];
  videos.sort((a, b) => Number(a?.SortOrder ?? 99) - Number(b?.SortOrder ?? 99));

  const trailers = videos
    .map((v) => {
      const hlsUrl = typeof v?.HLS === "string" && v.HLS.startsWith("https://") ? v.HLS : null;
      if (!hlsUrl) return null;
      return {
        trailerUrl: null,
        hlsUrl,
        trailerPoster: normalizeImageUri(v?.PreviewImage?.Uri),
      };
    })
    .filter(Boolean);

  const images = Array.isArray(lp.Images) ? lp.Images : [];
  const screenshotUrls = images
    .filter((img) => img?.ImagePurpose === "Screenshot")
    .map((img) => normalizeImageUri(img?.Uri))
    .filter(Boolean);
  const heroFallbacks = images
    .filter((img) => img?.ImagePurpose === "SuperHeroArt" || img?.ImagePurpose === "TitledHeroArt")
    .map((img) => normalizeImageUri(img?.Uri))
    .filter(Boolean);

  const screenshots = [...new Set([...screenshotUrls, ...heroFallbacks])];
  const firstTrailer = trailers[0] || null;

  return {
    store: "xbox",
    trailerUrl: firstTrailer?.trailerUrl || null,
    hlsUrl: firstTrailer?.hlsUrl || null,
    trailerPoster: firstTrailer?.trailerPoster || screenshots[0] || null,
    trailers,
    screenshots,
  };
}

async function handleXboxMedia(req, res) {
  const title = String(req.query?.title || "").trim();
  const xboxUrl = String(req.query?.url || "").trim();
  const cc = String(req.query?.cc || "IN").trim().toUpperCase();

  let bigId = extractBigIdFromUrl(xboxUrl);
  if (!bigId && title.length < 2) {
    return res.status(400).json({ error: "Game title or Xbox product URL is required." });
  }

  try {
    if (!bigId) {
      const baseVariants = expandSearchVariants(title);
      const romanVariants = baseVariants.filter((v) => hasRomanNumeral(v));
      const ordered = [...new Set([title, ...romanVariants, ...baseVariants])];
      for (const term of ordered) {
        const suggestUrl = new URL(XBOX_AUTOSUGGEST_URL);
        suggestUrl.searchParams.set("market", cc);
        suggestUrl.searchParams.set("languages", `en-${cc},en-US`);
        suggestUrl.searchParams.set("productFamilyNames", "Games");
        suggestUrl.searchParams.set("query", term);

        const suggestRes = await fetch(suggestUrl, {
          headers: { "User-Agent": "GamePulse/1.0 (+https://gamepulse.adityasharma.site)" },
          signal: AbortSignal.timeout(4000),
        }).catch(() => null);
        if (suggestRes?.ok) {
          const suggestJson = await suggestRes.json().catch(() => null);
          bigId = suggestJson?.Results?.[0]?.Products?.[0]?.ProductId || null;
          if (bigId) break;
        }
      }
    }

    if (!bigId) {
      return res.status(200).json({
        store: "xbox",
        trailerUrl: null,
        hlsUrl: null,
        trailerPoster: null,
        trailers: [],
        screenshots: [],
      });
    }

    const catalogUrl = new URL(XBOX_CATALOG_URL);
    catalogUrl.searchParams.set("bigIds", bigId);
    catalogUrl.searchParams.set("market", cc);
    catalogUrl.searchParams.set("languages", `en-${cc},en-US`);

    const catalogRes = await fetch(catalogUrl, {
      headers: { "User-Agent": "GamePulse/1.0 (+https://gamepulse.adityasharma.site)" },
      signal: AbortSignal.timeout(5000),
    });
    if (!catalogRes.ok) {
      return res.status(502).json({ error: `Xbox catalog responded with ${catalogRes.status}` });
    }

    const catalogJson = await catalogRes.json();
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json(normalizeXboxMedia(catalogJson?.Products?.[0]));
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to fetch Xbox media." });
  }
}

export default async function handler(req, res) {
  if (req.query?.mode === "gamepass") {
    const data = await fetchXboxGamePassMonthly();
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json(data);
  }
  if (req.query?.mode === "steam-free") {
    const cc = String(req.query?.cc || "IN").trim().toUpperCase();
    const games = await fetchSteamFreeToKeep(/^[A-Z]{2}$/.test(cc) ? cc : "IN");
    res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=7200");
    return res.status(200).json({ regionCode: cc, games });
  }
  if (req.query?.store === "ps") {
    const cc = String(req.query?.cc || "IN").trim().toUpperCase();
    const npsso = String(req.headers?.["x-psn-npsso"] || "").trim();
    const preferPsPlus = req.query?.psPlus === "1";

    if (req.query?.mode === "verify-session") {
      res.setHeader("Cache-Control", "no-store");
      if (!npsso) {
        return res.status(400).json({ ok: false, error: "Missing npsso token header." });
      }
      try {
        await exchangeNpssoForAccessToken(npsso);
        return res.status(200).json({ ok: true });
      } catch (error) {
        return res.status(401).json({ ok: false, error: error?.message || "Invalid or expired PSN session token." });
      }
    }

    if (!/^[A-Z]{2}$/.test(cc)) {
      return res.status(400).json({ error: "Valid two-letter country code is required." });
    }
    try {
      if (req.query?.mode === "monthly") {
        const monthly = await fetchPsPlusMonthlyGames(cc);
        res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
        return res.status(200).json(monthly);
      }
      if (req.query?.mode === "deals") {
        const games = await fetchPlayStationFeaturedDeals(cc);
        res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=7200");
        return res.status(200).json({ regionCode: cc, source: "ps-store-featured", games });
      }
      if (req.query?.mode === "media") {
        const title = String(req.query?.title || "").trim();
        const psUrl = String(req.query?.url || "").trim();
        const media = await fetchPlayStationMedia({ title, psUrl, regionCode: cc });
        res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
        return res.status(200).json(media);
      }
      const q = String(req.query?.q || "").trim();
      if (q.length < 2) {
        return res.status(400).json({ error: "Search query must be at least 2 characters." });
      }
      const games = await searchPlayStationGames(q, cc, { npsso, preferPsPlus });
      const isPersonalized = games.some((g) => g.personalized);
      // Never cache personalized account responses at the CDN edge.
      res.setHeader(
        "Cache-Control",
        npsso ? "no-store, private" : "public, s-maxage=900, stale-while-revalidate=3600",
      );
      return res.status(200).json({
        regionCode: cc,
        source: isPersonalized ? "ps-store-personal" : "ps-store",
        personalized: isPersonalized,
        games,
      });
    } catch (error) {
      return res.status(502).json({ error: error?.message || "Failed to query PlayStation Store." });
    }
  }
  if (req.query?.mode === "media") {
    return handleXboxMedia(req, res);
  }
  const q = String(req.query?.q || "").trim();
  const cc = String(req.query?.cc || "IN").trim().toUpperCase();

  if (q.length < 2) {
    return res.status(400).json({ error: "Search query must be at least 2 characters." });
  }
  if (!/^[A-Z]{2}$/.test(cc)) {
    return res.status(400).json({ error: "Valid two-letter country code is required." });
  }

  try {
    // Microsoft Display Catalog autosuggest is strict on exact phrasing/Roman numerals and returns 1 product per query.
    const baseVariants = expandSearchVariants(q);
    // Prefer the longest expanded Roman-numeral variant when fanning out edition suffixes (Microsoft's catalog indexes full titles + Roman numerals).
    const romanVariants = baseVariants.filter((v) => hasRomanNumeral(v));
    const primaryBase =
      (romanVariants.length ? romanVariants : baseVariants).sort((a, b) => b.length - a.length)[0] ||
      q;
    const queries = [
      ...new Set([
        ...baseVariants,
        `${primaryBase} ultimate`,
        `${primaryBase} deluxe`,
        `${primaryBase} edition`,
        `${primaryBase} gold`,
        `${primaryBase} complete`,
      ]),
    ].slice(0, 10);
    const suggestResponses = await Promise.all(
      queries.map((term) => {
        const suggestUrl = new URL(XBOX_AUTOSUGGEST_URL);
        suggestUrl.searchParams.set("market", cc);
        suggestUrl.searchParams.set("languages", `en-${cc},en-US`);
        suggestUrl.searchParams.set("productFamilyNames", "Games");
        suggestUrl.searchParams.set("query", term);
        return fetch(suggestUrl, {
          headers: { "User-Agent": "GamePulse/1.0 (+https://gamepulse.adityasharma.site)" },
          signal: AbortSignal.timeout(5000),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
      }),
    );

    const seenIds = new Set();
    const ids = [];
    for (const sJson of suggestResponses) {
      for (const p of sJson?.Results?.[0]?.Products || []) {
        const pid = p?.ProductId;
        if (pid && !seenIds.has(pid)) {
          seenIds.add(pid);
          ids.push(pid);
        }
      }
    }

    if (ids.length === 0) {
      res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=3600");
      return res.status(200).json({ regionCode: cc, source: "xbox-displaycatalog", games: [] });
    }

    const catalogUrl = new URL(XBOX_CATALOG_URL);
    catalogUrl.searchParams.set("bigIds", ids.join(","));
    catalogUrl.searchParams.set("market", cc);
    catalogUrl.searchParams.set("languages", `en-${cc},en-US`);

    const catalogRes = await fetch(catalogUrl, {
      headers: { "User-Agent": "GamePulse/1.0 (+https://gamepulse.adityasharma.site)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!catalogRes.ok) {
      return res.status(502).json({ error: `Xbox catalog returned ${catalogRes.status}` });
    }

    const catalogJson = await catalogRes.json();
    const games = normalizeXboxProducts(catalogJson?.Products, cc);

    res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=3600");
    return res.status(200).json({ regionCode: cc, source: "xbox-displaycatalog", games });
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to search Xbox Store." });
  }
}

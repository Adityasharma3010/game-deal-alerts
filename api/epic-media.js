import { normalizeSteamMedia } from "./steam-media.js";

const EPIC_FREE_GAMES_URL =
  "https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US";
const EPIC_CONTENT_PRODUCT_URL = "https://store-content-ipv4.ak.epicgames.com/api/en-US/content/products";
const CHEAPSHARK_EPIC_URL = "https://www.cheapshark.com/api/1.0/deals";
const STEAM_SEARCH_URL = "https://store.steampowered.com/api/storesearch/";
const STEAM_APPDETAILS_URL = "https://store.steampowered.com/api/appdetails";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
};

function stripEditionSuffix(value) {
  return String(value || "")
    .replace(/\s*[-–—:]\s*(standard|deluxe|ultimate|complete|gold|premium|definitive|goty|game of the year).*$/i, "")
    .replace(/\s+(standard|deluxe|ultimate|complete|gold|premium|definitive)\s+edition$/i, "")
    .trim();
}

function normalizeTitleTokens(value) {
  return stripEditionSuffix(value)
    .toLowerCase()
    .replace(/['’™®©]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function titlesMatch(expectedTitle, candidateTitle) {
  const expected = normalizeTitleTokens(expectedTitle);
  const candidate = normalizeTitleTokens(candidateTitle);
  if (!expected.length || !candidate.length) return false;
  const a = expected.join(" ");
  const b = candidate.join(" ");
  if (a === b) return true;
  if (expected.length >= 2 && (b.startsWith(`${a} `) || a.startsWith(`${b} `))) return true;
  const candidateSet = new Set(candidate);
  const matched = expected.filter((tok) => candidateSet.has(tok)).length;
  return matched === expected.length && candidate.length <= expected.length + 2;
}

function slugifyTitle(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/['’™®©]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function extractSlugFromUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const match = rawUrl.match(/epicgames\.com\/[^/]+\/p\/([^/?#]+)/i);
  if (!match?.[1]) return null;
  return match[1].replace(/\/home$/i, "").trim() || null;
}

function buildCandidateSlugs(title, epicUrl) {
  const slugs = [];
  const add = (slug) => {
    const clean = String(slug || "").replace(/\/home$/i, "").trim().toLowerCase();
    if (clean && /^[a-z0-9-]+$/.test(clean) && !slugs.includes(clean)) {
      slugs.push(clean);
    }
  };

  add(extractSlugFromUrl(epicUrl));
  add(slugifyTitle(title));
  add(slugifyTitle(stripEditionSuffix(title)));

  const beforeColon = String(title || "").split(/[:–—]/)[0].trim();
  add(slugifyTitle(beforeColon));

  return slugs.slice(0, 4);
}

function parseCarouselRecipes(rawRecipes) {
  if (!rawRecipes) return null;
  let parsed = rawRecipes;
  if (typeof rawRecipes === "string") {
    try {
      parsed = JSON.parse(rawRecipes);
    } catch {
      return null;
    }
  }
  const localeList =
    parsed?.["en-US"] ||
    Object.values(parsed || {}).find((val) => Array.isArray(val)) ||
    [];
  if (!Array.isArray(localeList)) return null;

  let hlsUrl = null;
  let trailerUrl = null;
  let trailerPoster = null;

  for (const recipe of localeList) {
    const outputs = Array.isArray(recipe?.outputs) ? recipe.outputs : [];
    for (const out of outputs) {
      if (out?.key === "thumbnail" && out?.url && !trailerPoster) {
        trailerPoster = out.url;
      }
      if (recipe?.recipe === "video-hls" && out?.key === "manifest" && out?.url && !hlsUrl) {
        hlsUrl = out.url;
      }
      if (
        (out?.contentType === "video/mp4" || /\.mp4(\?|$)/i.test(out?.url || "")) &&
        out?.url &&
        !trailerUrl
      ) {
        trailerUrl = out.url;
      }
    }
  }

  if (!hlsUrl && !trailerUrl) return null;
  return { trailerUrl, hlsUrl, trailerPoster };
}

function extractMediaFromEpicContent(contentJson) {
  const trailers = [];
  const screenshots = [];
  const seenImg = new Set();
  const seenHls = new Set();

  const pushImg = (url) => {
    if (url && typeof url === "string" && url.startsWith("https://") && !seenImg.has(url)) {
      seenImg.add(url);
      screenshots.push(url);
    }
  };

  const pages = Array.isArray(contentJson?.pages) ? contentJson.pages : [];
  for (const page of pages) {
    const data = page?.data;
    if (!data) continue;

    const items = Array.isArray(data?.carousel?.items) ? data.carousel.items : [];
    for (const item of items) {
      const parsedVideo = parseCarouselRecipes(item?.video?.recipes);
      if (parsedVideo) {
        const key = parsedVideo.hlsUrl || parsedVideo.trailerUrl;
        if (key && !seenHls.has(key)) {
          seenHls.add(key);
          trailers.push(parsedVideo);
        }
      }
      pushImg(item?.image?.src);
    }

    pushImg(data?.hero?.backgroundImageUrl);
    pushImg(data?.hero?.portraitBackgroundImageUrl);
    pushImg(data?.about?.image?.src);
  }

  return { trailers, screenshots };
}

async function fetchEpicContentBySlugs(slugs, expectedTitle) {
  for (const slug of slugs) {
    try {
      const res = await fetch(`${EPIC_CONTENT_PRODUCT_URL}/${encodeURIComponent(slug)}`, {
        headers: HEADERS,
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) continue;
      const json = await res.json().catch(() => null);
      const pageTitle = json?.productName || json?._title || "";
      if (pageTitle && !titlesMatch(expectedTitle, pageTitle)) {
        continue;
      }
      const media = extractMediaFromEpicContent(json);
      if (media.trailers.length > 0 || media.screenshots.length > 0) {
        return { ...media, matchedSlug: slug };
      }
    } catch {
      // try next slug candidate
    }
  }
  return { trailers: [], screenshots: [], matchedSlug: null };
}

async function fetchSteamFallbackMedia(title) {
  const cleanTitle = stripEditionSuffix(title);
  const searchRes = await fetch(
    `${STEAM_SEARCH_URL}?term=${encodeURIComponent(cleanTitle || title)}&l=english&cc=US`,
    { headers: HEADERS, signal: AbortSignal.timeout(3500) },
  ).catch(() => null);
  if (!searchRes?.ok) return null;

  const searchJson = await searchRes.json().catch(() => null);
  const matchedItem = (searchJson?.items || []).find((item) => titlesMatch(title, item?.name));
  const appId = matchedItem?.id;
  if (!appId) return null;

  const detailsRes = await fetch(
    `${STEAM_APPDETAILS_URL}?appids=${encodeURIComponent(appId)}&l=english`,
    { headers: HEADERS, signal: AbortSignal.timeout(4000) },
  ).catch(() => null);
  if (!detailsRes?.ok) return null;

  const detailsJson = await detailsRes.json().catch(() => null);
  const entry = detailsJson?.[String(appId)];
  if (!entry?.success || !entry?.data) return null;
  return normalizeSteamMedia(entry.data);
}

export default async function handler(req, res) {
  const title = String(req.query?.title || "").trim();
  const epicUrl = String(req.query?.url || "").trim();
  if (title.length < 2) {
    return res.status(400).json({ error: "Game title is required." });
  }

  try {
    const candidateSlugs = buildCandidateSlugs(title, epicUrl);
    const screenshots = [];
    const seen = new Set();
    const pushImg = (url) => {
      if (url && typeof url === "string" && url.startsWith("https://") && !seen.has(url)) {
        seen.add(url);
        screenshots.push(url);
      }
    };

    const [contentMedia, freeRes] = await Promise.all([
      fetchEpicContentBySlugs(candidateSlugs, title),
      fetch(EPIC_FREE_GAMES_URL, { headers: HEADERS, signal: AbortSignal.timeout(3500) }).catch(() => null),
    ]);

    let matchedSlug = contentMedia.matchedSlug || null;
    const trailers = [...contentMedia.trailers];
    for (const img of contentMedia.screenshots) {
      pushImg(img);
    }

    if (freeRes?.ok) {
      const freeJson = await freeRes.json().catch(() => null);
      const elements = freeJson?.data?.Catalog?.searchStore?.elements || [];
      const match = elements.find((el) => titlesMatch(title, el?.title));
      if (match?.keyImages) {
        for (const img of match.keyImages) {
          pushImg(img?.url);
        }
      }
      const freeSlug =
        match?.catalogNs?.mappings?.find((m) => m?.pageSlug)?.pageSlug ||
        match?.productSlug ||
        match?.urlSlug;
      if (freeSlug && trailers.length === 0) {
        const cleanFreeSlug = freeSlug.replace(/\/home$/i, "");
        const extra = await fetchEpicContentBySlugs([cleanFreeSlug], title);
        if (extra.matchedSlug && !matchedSlug) matchedSlug = extra.matchedSlug;
        trailers.push(...extra.trailers);
        for (const img of extra.screenshots) pushImg(img);
      }
    }

    // If Epic Content API had no media (e.g. non-matching slug), fall back to CheapShark + verified Steam storesearch
    if (trailers.length === 0 && screenshots.length === 0) {
      const [csRes, steamFallback] = await Promise.all([
        fetch(`${CHEAPSHARK_EPIC_URL}?storeID=25&title=${encodeURIComponent(title)}&pageSize=5`, {
          headers: HEADERS,
          signal: AbortSignal.timeout(3500),
        }).catch(() => null),
        fetchSteamFallbackMedia(title),
      ]);

      if (steamFallback) {
        trailers.push(...(steamFallback.trailers || []));
        for (const img of steamFallback.screenshots || []) pushImg(img);
      }
      if (csRes?.ok) {
        const deals = await csRes.json().catch(() => []);
        if (Array.isArray(deals)) {
          for (const deal of deals) {
            if (titlesMatch(title, deal?.title)) {
              pushImg(deal?.thumb);
            }
          }
        }
      }
    }

    const firstTrailer = trailers[0] || null;
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({
      store: "epic",
      epicUrl: matchedSlug ? `https://store.epicgames.com/en-US/p/${matchedSlug}` : null,
      trailerUrl: firstTrailer?.trailerUrl || null,
      hlsUrl: firstTrailer?.hlsUrl || null,
      trailerPoster: firstTrailer?.trailerPoster || screenshots[0] || null,
      trailers,
      screenshots,
    });
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to fetch Epic media." });
  }
}

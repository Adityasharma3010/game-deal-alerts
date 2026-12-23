const XBOX_AUTOSUGGEST_URL = "https://displaycatalog.mp.microsoft.com/v7.0/productFamilies/autosuggest";
const XBOX_CATALOG_URL = "https://displaycatalog.mp.microsoft.com/v7.0/products";

const HEADERS = {
  "User-Agent": "GamePulse/1.0 (+https://game-deal-alerts.vercel.app)",
};

function normalizeImageUri(uri) {
  if (!uri || typeof uri !== "string") return null;
  if (uri.startsWith("https://")) return uri;
  if (uri.startsWith("//")) return `https:${uri}`;
  return null;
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

export default async function handler(req, res) {
  const title = String(req.query?.title || "").trim();
  const xboxUrl = String(req.query?.url || "").trim();
  const cc = String(req.query?.cc || "IN").trim().toUpperCase();

  let bigId = extractBigIdFromUrl(xboxUrl);
  if (!bigId && title.length < 2) {
    return res.status(400).json({ error: "Game title or Xbox product URL is required." });
  }

  try {
    if (!bigId) {
      const suggestUrl = new URL(XBOX_AUTOSUGGEST_URL);
      suggestUrl.searchParams.set("market", cc);
      suggestUrl.searchParams.set("languages", `en-${cc},en-US`);
      suggestUrl.searchParams.set("productFamilyNames", "Games");
      suggestUrl.searchParams.set("query", title);

      const suggestRes = await fetch(suggestUrl, {
        headers: HEADERS,
        signal: AbortSignal.timeout(4000),
      });
      if (suggestRes.ok) {
        const suggestJson = await suggestRes.json().catch(() => null);
        bigId = suggestJson?.Results?.[0]?.Products?.[0]?.ProductId || null;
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
      headers: HEADERS,
      signal: AbortSignal.timeout(5000),
    });
    if (!catalogRes.ok) {
      return res.status(502).json({ error: `Xbox catalog responded with ${catalogRes.status}` });
    }

    const catalogJson = await catalogRes.json();
    const product = catalogJson?.Products?.[0];
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json(normalizeXboxMedia(product));
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to fetch Xbox media." });
  }
}

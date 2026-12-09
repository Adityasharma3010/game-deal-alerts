const EPIC_FREE_GAMES_URL =
  "https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=US&allowCountries=US";
const CHEAPSHARK_EPIC_URL = "https://www.cheapshark.com/api/1.0/deals";

export default async function handler(req, res) {
  const title = String(req.query?.title || "").trim();
  if (title.length < 2) {
    return res.status(400).json({ error: "Game title is required." });
  }

  try {
    const screenshots = [];
    const seen = new Set();
    const pushImg = (url) => {
      if (url && typeof url === "string" && url.startsWith("https://") && !seen.has(url)) {
        seen.add(url);
        screenshots.push(url);
      }
    };

    const [freeRes, csRes] = await Promise.all([
      fetch(EPIC_FREE_GAMES_URL, { signal: AbortSignal.timeout(4000) }).catch(() => null),
      fetch(`${CHEAPSHARK_EPIC_URL}?storeID=25&title=${encodeURIComponent(title)}&pageSize=5`, {
        signal: AbortSignal.timeout(4000),
      }).catch(() => null),
    ]);

    if (freeRes?.ok) {
      const freeJson = await freeRes.json().catch(() => null);
      const elements = freeJson?.data?.Catalog?.searchStore?.elements || [];
      const lower = title.toLowerCase();
      const match = elements.find((el) => el?.title?.toLowerCase().includes(lower));
      if (match?.keyImages) {
        for (const img of match.keyImages) {
          pushImg(img?.url);
        }
      }
    }

    if (csRes?.ok) {
      const deals = await csRes.json().catch(() => []);
      if (Array.isArray(deals)) {
        for (const deal of deals) {
          pushImg(deal?.thumb);
        }
      }
    }

    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json({
      store: "epic",
      trailerUrl: null,
      hlsUrl: null,
      trailerPoster: screenshots[0] || null,
      trailers: [],
      screenshots,
    });
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to fetch Epic media." });
  }
}

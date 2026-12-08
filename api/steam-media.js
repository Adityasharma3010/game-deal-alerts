const STEAM_APPDETAILS_URL = "https://store.steampowered.com/api/appdetails";

export function normalizeSteamMedia(appData) {
  if (!appData || typeof appData !== "object") {
    return { store: "steam", trailerUrl: null, hlsUrl: null, trailerPoster: null, screenshots: [] };
  }

  const movies = Array.isArray(appData.movies) ? appData.movies : [];
  const firstMovie =
    movies.find((m) => m?.highlight && (m?.hls_h264 || m?.mp4?.["480"] || m?.mp4?.max || m?.webm?.["480"] || m?.webm?.max)) ||
    movies.find((m) => m?.hls_h264 || m?.mp4?.["480"] || m?.mp4?.max || m?.webm?.["480"] || m?.webm?.max) ||
    null;

  const trailerUrl =
    firstMovie?.mp4?.["480"] ||
    firstMovie?.mp4?.max ||
    firstMovie?.webm?.["480"] ||
    firstMovie?.webm?.max ||
    null;

  const hlsUrl = firstMovie?.hls_h264 || null;
  const trailerPoster = firstMovie?.thumbnail || null;

  const screenshots = (Array.isArray(appData.screenshots) ? appData.screenshots : [])
    .map((s) => s?.path_thumbnail || s?.path_full)
    .filter(Boolean)
    .slice(0, 6);

  return {
    store: "steam",
    trailerUrl,
    hlsUrl,
    trailerPoster,
    screenshots,
  };
}

export default async function handler(req, res) {
  const appId = String(req.query?.appId || "").trim();
  if (!/^\d+$/.test(appId)) {
    return res.status(400).json({ error: "Valid numeric Steam appId is required." });
  }

  try {
    const upstream = await fetch(`${STEAM_APPDETAILS_URL}?appids=${encodeURIComponent(appId)}&l=english`, {
      headers: {
        "User-Agent": "GamePulse/1.0 (+https://game-deal-alerts.vercel.app)",
      },
    });

    if (!upstream.ok) {
      return res.status(502).json({ error: `Steam responded with ${upstream.status}` });
    }

    const json = await upstream.json();
    const entry = json?.[appId];
    if (!entry?.success || !entry?.data) {
      return res.status(200).json({ store: "steam", trailerUrl: null, hlsUrl: null, trailerPoster: null, screenshots: [] });
    }

    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).json(normalizeSteamMedia(entry.data));
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to fetch Steam media." });
  }
}

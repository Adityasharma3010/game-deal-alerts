const STEAM_APPDETAILS_URL = "https://store.steampowered.com/api/appdetails";

export function normalizeSteamMedia(appData) {
  if (!appData || typeof appData !== "object") {
    return { store: "steam", trailerUrl: null, hlsUrl: null, trailerPoster: null, trailers: [], screenshots: [] };
  }

  const movies = Array.isArray(appData.movies) ? appData.movies : [];
  const sortedMovies = [...movies].sort((a, b) => (b?.highlight ? 1 : 0) - (a?.highlight ? 1 : 0));
  const trailers = sortedMovies
    .map((movie) => {
      const mp4OrWebm =
        movie?.mp4?.["480"] ||
        movie?.mp4?.max ||
        movie?.webm?.["480"] ||
        movie?.webm?.max ||
        null;
      const hls = movie?.hls_h264 || null;
      if (!hls && !mp4OrWebm) return null;
      return {
        trailerUrl: mp4OrWebm,
        hlsUrl: hls,
        trailerPoster: movie?.thumbnail || null,
      };
    })
    .filter(Boolean);

  const firstMovie = trailers[0] || null;
  const trailerUrl = firstMovie?.trailerUrl || null;
  const hlsUrl = firstMovie?.hlsUrl || null;
  const trailerPoster = firstMovie?.trailerPoster || null;

  const screenshots = (Array.isArray(appData.screenshots) ? appData.screenshots : [])
    .map((s) => s?.path_thumbnail || s?.path_full)
    .filter(Boolean);

  return {
    store: "steam",
    trailerUrl,
    hlsUrl,
    trailerPoster,
    trailers,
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

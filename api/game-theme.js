const ITUNES_SEARCH_URL = "https://itunes.apple.com/search";
const DEEZER_SEARCH_URL = "https://api.deezer.com/search";
const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";
const SPOTIFY_SEARCH_URL = "https://api.spotify.com/v1/search";

function cleanGameTitle(title) {
  return String(title || "")
    .replace(/[™®©]/g, "")
    .replace(/\bdirector'?s?\s+cut\b/gi, "")
    .replace(/\b(ultimate|deluxe|digital|premium|complete|definitive|enhanced|remastered|anniversary|special|collector'?s?|edition|goty)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWord(text, word) {
  return new RegExp(`\\b${escapeRegex(word)}\\b`, "i").test(text);
}

const NOISE_PENALTY_RE =
  /\b(cover|karaoke|8-bit|lullaby|piano|tribute|synthesia|theishter|music box|remix|lofi|lo-fi|disney junior|preschool)\b/i;
const OST_HINT_RE =
  /\b(soundtrack|ost|original game|video game|original score|score|theme|mixtape|ep)\b/i;

export function normalizeThemeTracks(results = [], cleanedTitle = "") {
  const list = (Array.isArray(results) ? results : []).filter((item) => item?.previewUrl);
  if (!list.length) return [];

  const normalizedTitle = cleanedTitle.toLowerCase().trim();
  const words = normalizedTitle
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const scored = [];

  for (const item of list) {
    const album = String(item.collectionName || "").toLowerCase();
    const track = String(item.trackName || "").toLowerCase();
    const artist = String(item.artistName || "").toLowerCase();
    const hay = `${album} ${track} ${artist}`;

    if (NOISE_PENALTY_RE.test(hay)) continue;

    let score = 0;
    let albumWordsMatched = 0;
    let artistWordsMatched = 0;
    let titleWordsMatched = 0;

    const albumStartsWithTitle =
      Boolean(normalizedTitle) &&
      new RegExp(`^${escapeRegex(normalizedTitle)}(?:\\s*[:(\\-]|$)`, "i").test(album);
    const albumHasFullTitle = Boolean(normalizedTitle) && hasWord(album, normalizedTitle);
    const artistHasFullTitle = Boolean(normalizedTitle) && hasWord(artist, normalizedTitle);

    if (albumStartsWithTitle) score += 24;
    else if (albumHasFullTitle) score += 14;
    if (artistHasFullTitle) score += 18;

    for (const w of words) {
      const inAlbum = hasWord(album, w);
      const inTrack = hasWord(track, w);
      const inArtist = hasWord(artist, w);
      if (inAlbum) {
        score += 6;
        albumWordsMatched += 1;
      }
      if (inArtist) {
        score += 4;
        artistWordsMatched += 1;
      }
      if (inAlbum || inTrack || inArtist) {
        titleWordsMatched += 1;
      }
      if (inTrack) score += 2;
    }

    // Strict accuracy guard: never return a weak/partial match that plays the wrong game's OST.
    if (words.length === 1) {
      if (!albumStartsWithTitle || !OST_HINT_RE.test(album)) continue;
    } else if (words.length === 2) {
      if (titleWordsMatched < 2 || (albumWordsMatched === 0 && artistWordsMatched < 2)) continue;
    } else if (words.length >= 3) {
      const minRequired = Math.ceil(words.length * 0.8);
      if (
        titleWordsMatched < minRequired ||
        (albumWordsMatched < Math.min(2, words.length) && artistWordsMatched < Math.min(2, words.length))
      ) {
        continue;
      }
    }

    const isOfficialGameArtistOrSingle =
      words.length >= 2 && (artistHasFullTitle || (albumWordsMatched >= 2 && hasWord(track, words[0])));

    if (OST_HINT_RE.test(album)) score += 8;
    else if (OST_HINT_RE.test(hay)) score += 3;
    else if (isOfficialGameArtistOrSingle) score += 4;
    else continue;

    scored.push({
      score,
      previewUrl: item.previewUrl,
      trackName: item.trackName || null,
      artistName: item.artistName || null,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  const seen = new Set();
  const tracks = [];
  for (const entry of scored) {
    const key = `${(entry.trackName || "").toLowerCase()}|${entry.previewUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tracks.push({
      previewUrl: entry.previewUrl,
      trackName: entry.trackName,
      artistName: entry.artistName,
    });
    if (tracks.length >= 16) break;
  }
  return tracks;
}

export function normalizeThemeTrack(results = [], cleanedTitle = "") {
  const tracks = normalizeThemeTracks(results, cleanedTitle);
  return tracks[0] || { previewUrl: null, trackName: null, artistName: null };
}

function packThemeResult(tracks, source = null) {
  if (!tracks?.length) {
    return { previewUrl: null, trackName: null, artistName: null, tracks: [], source: null };
  }
  return {
    previewUrl: tracks[0].previewUrl,
    trackName: tracks[0].trackName,
    artistName: tracks[0].artistName,
    tracks,
    source,
  };
}

async function fetchSpotifyEmbedPreview(trackId) {
  if (!trackId) return null;
  try {
    const res = await fetch(`https://open.spotify.com/embed/track/${encodeURIComponent(trackId)}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/"audioPreview"\s*:\s*\{\s*"url"\s*:\s*"(https:[^"]+)"/);
    return match ? match[1].replace(/\\u002F/g, "/") : null;
  } catch {
    return null;
  }
}

async function searchSpotifyTheme(query, matchTitle) {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  try {
    const tokenRes = await fetch(SPOTIFY_TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
      body: "grant_type=client_credentials",
      signal: AbortSignal.timeout(5000),
    });
    if (!tokenRes.ok) return null;
    const { access_token: token } = await tokenRes.json();
    if (!token) return null;

    const searchRes = await fetch(
      `${SPOTIFY_SEARCH_URL}?q=${encodeURIComponent(query)}&type=track&limit=20`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!searchRes.ok) return null;
    const json = await searchRes.json();
    const mapped = (json?.tracks?.items || []).map((t) => ({
      previewUrl: t.preview_url || (t.id ? `spotify-track:${t.id}` : null),
      trackName: t.name,
      artistName: t.artists?.map((a) => a.name).join(", "),
      collectionName: t.album?.name,
    }));
    const candidates = normalizeThemeTracks(mapped, matchTitle);
    if (!candidates.length) return null;

    const resolved = await Promise.all(
      candidates.slice(0, 5).map(async (entry) => {
        if (!entry.previewUrl?.startsWith("spotify-track:")) return entry;
        const trackId = entry.previewUrl.slice("spotify-track:".length);
        const url = await fetchSpotifyEmbedPreview(trackId);
        return url ? { ...entry, previewUrl: url } : null;
      }),
    );
    const tracks = resolved.filter((t) => t?.previewUrl);
    return tracks.length ? packThemeResult(tracks, "spotify") : null;
  } catch {
    return null;
  }
}

async function searchDeezerTheme(query, matchTitle) {
  try {
    const url = `${DEEZER_SEARCH_URL}?q=${encodeURIComponent(query)}&limit=20`;
    const upstream = await fetch(url, {
      headers: { "User-Agent": "GamePulse/1.0 (+https://game-deal-alerts.vercel.app)" },
      signal: AbortSignal.timeout(5000),
    });
    if (!upstream.ok) return null;
    const json = await upstream.json();
    const mapped = (json?.data || []).map((t) => ({
      previewUrl: t.preview,
      trackName: t.title,
      artistName: t.artist?.name,
      collectionName: t.album?.title,
    }));
    const tracks = normalizeThemeTracks(mapped, matchTitle);
    return tracks.length ? packThemeResult(tracks, "deezer") : null;
  } catch {
    return null;
  }
}

async function searchItunesTheme(query, matchTitle) {
  try {
    const url = `${ITUNES_SEARCH_URL}?term=${encodeURIComponent(query)}&media=music&entity=song&limit=20`;
    const upstream = await fetch(url, {
      headers: { "User-Agent": "GamePulse/1.0 (+https://game-deal-alerts.vercel.app)" },
      signal: AbortSignal.timeout(5000),
    });
    if (!upstream.ok) return null;
    const json = await upstream.json();
    const tracks = normalizeThemeTracks(json?.results, matchTitle);
    return tracks.length ? packThemeResult(tracks, "itunes") : null;
  } catch {
    return null;
  }
}

async function findVerifiedTheme(queries, matchTitle) {
  const combined = [];
  const seen = new Set();
  let primarySource = null;

  const mergeTracks = (result) => {
    if (!result?.tracks?.length) return;
    if (!primarySource) primarySource = result.source;
    for (const track of result.tracks) {
      const key = (track.trackName || "").toLowerCase().trim() || track.previewUrl;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(track);
      if (combined.length >= 12) break;
    }
  };

  for (const query of queries) {
    const spotify = await searchSpotifyTheme(query, matchTitle);
    mergeTracks(spotify);

    if (combined.length < 10) {
      const deezer = await searchDeezerTheme(query, matchTitle);
      mergeTracks(deezer);
    }

    if (combined.length < 10) {
      const itunes = await searchItunesTheme(query, matchTitle);
      mergeTracks(itunes);
    }

    if (combined.length >= 16) break;
  }
  return packThemeResult(combined, primarySource);
}

export default async function handler(req, res) {
  const rawTitle = String(req.query?.title || "").trim();
  const cleaned = cleanGameTitle(rawTitle);
  if (!cleaned || cleaned.length < 2) {
    return res.status(400).json({ error: "Valid game title is required." });
  }

  try {
    const words = cleaned.split(/\s+/).filter(Boolean);
    const queries = [
      `${cleaned} Original Game Soundtrack`,
      `${cleaned} video game soundtrack`,
      `${cleaned} original soundtrack`,
      ...(words.length >= 2 ? [`${cleaned} theme`, cleaned] : []),
    ];

    let theme = await findVerifiedTheme(queries, cleaned);

    // Franchise fallback for subtitled games (e.g. "STAR WARS: Galactic Racer" or "SWORD ART ONLINE Fractured Daydream")
    if (!theme.previewUrl) {
      const colonSplit = cleaned.split(/\s*[:\-–—]\s*/)[0]?.trim();
      const titleWords = cleaned.split(/\s+/).filter(Boolean);
      const baseTitle =
        colonSplit && colonSplit.length >= 4 && colonSplit !== cleaned
          ? colonSplit
          : titleWords.length >= 4
            ? titleWords.slice(0, 3).join(" ")
            : "";
      if (baseTitle) {
        theme = await findVerifiedTheme(
          [`${baseTitle} original soundtrack`, `${baseTitle} main theme`],
          baseTitle,
        );
      }
    }

    res.setHeader("Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    return res.status(200).json(theme);
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to fetch game theme." });
  }
}

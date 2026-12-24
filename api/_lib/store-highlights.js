const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
const XBOX_GAMEPASS_RSS_URL = "https://news.xbox.com/en-us/tag/xbox-game-pass/feed/";
const STEAM_FREE_SPECIALS_URL = "https://store.steampowered.com/search/results/?query&maxprice=free&specials=1&category1=998&json=1";

function decodeEntities(str) {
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

export async function fetchXboxGamePassMonthly() {
  const res = await fetch(XBOX_GAMEPASS_RSS_URL, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) {
    return { monthLabel: null, announcementTitle: null, announcementUrl: null, games: [] };
  }

  const xml = await res.text();
  const items = [
    ...xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?<\/item>/g),
  ];

  const waveItem = items.find((m) => /coming to\s+(?:xbox\s+)?game pass/i.test(m[1]));
  if (!waveItem) {
    return { monthLabel: null, announcementTitle: null, announcementUrl: null, games: [] };
  }

  const announcementTitle = decodeEntities(waveItem[1]);
  const announcementUrl = decodeEntities(waveItem[2]);
  const dateMatch = announcementUrl.match(/\/(\d{4})\/(\d{2})\//);
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const monthLabel = dateMatch
    ? `${monthNames[Number(dateMatch[2]) - 1] || ""} ${dateMatch[1]}`.trim()
    : "This Month";

  const listPart = announcementTitle.split(/:\s*/).slice(1).join(": ");
  const titles = listPart
    .split(/,\s*|\s+and\s+/i)
    .map((t) => decodeEntities(t).replace(/^(more|and more)\.?$/i, "").replace(/\.$/, "").trim())
    .filter((t) => t.length >= 2)
    .slice(0, 6);

  // Enrich each announced title with Xbox Display Catalog cover art & store URL when available.
  const games = await Promise.all(
    titles.map(async (title) => {
      let coverImageUrl = null;
      let storeUrl = announcementUrl;
      try {
        const sUrl = `https://displaycatalog.mp.microsoft.com/v7.0/productFamilies/autosuggest?market=US&languages=en-US&productFamilyNames=Games&query=${encodeURIComponent(title)}`;
        const sr = await fetch(sUrl, {
          headers: { "User-Agent": UA },
          signal: AbortSignal.timeout(4000),
        });
        if (sr.ok) {
          const sj = await sr.json();
          const pid = sj?.Results?.[0]?.Products?.[0]?.ProductId;
          if (pid) {
            storeUrl = `https://www.xbox.com/en-us/games/store/game/${encodeURIComponent(pid)}`;
            const cr = await fetch(
              `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${encodeURIComponent(pid)}&market=US&languages=en-US`,
              { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(4000) },
            );
            if (cr.ok) {
              const cj = await cr.json();
              const imgs = cj?.Products?.[0]?.LocalizedProperties?.[0]?.Images || [];
              const pick =
                imgs.find((img) => img?.ImagePurpose === "SuperHeroArt") ||
                imgs.find((img) => img?.ImagePurpose === "TitledHeroArt") ||
                imgs.find((img) => img?.ImagePurpose === "BrandedKeyArt") ||
                imgs[0];
              if (pick?.Uri) {
                coverImageUrl = pick.Uri.startsWith("//") ? `https:${pick.Uri}` : pick.Uri;
              }
            }
          }
        }
      } catch {
        // leave cover null and keep Xbox Wire link
      }
      return {
        id: `gp-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        title,
        coverImageUrl,
        storeUrl,
      };
    }),
  );

  return { monthLabel, announcementTitle, announcementUrl, games };
}

export async function fetchSteamFreeToKeep(regionCode = "IN") {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const res = await fetch(`${STEAM_FREE_SPECIALS_URL}&cc=${encodeURIComponent(cc)}`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) return [];

  const json = await res.json().catch(() => null);
  const items = Array.isArray(json?.items) ? json.items : [];
  const seen = new Set();
  const out = [];

  for (const item of items) {
    const title = String(item?.name || "").trim();
    const logo = String(item?.logo || "");
    const idMatch = logo.match(/\/apps\/(\d+)\//);
    const appId = idMatch?.[1] || null;
    if (!title || !appId || seen.has(appId)) continue;
    // Skip character/starter DLC clutter just in case.
    if (/\b(starter pack|character pack|soundtrack|artbook|train pack)\b/i.test(title)) continue;
    seen.add(appId);
    out.push({
      id: `steam-free-${appId}`,
      appId,
      title,
      coverImageUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
      storeUrl: `https://store.steampowered.com/app/${appId}/`,
    });
    if (out.length >= 6) break;
  }
  return out;
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
const XBOX_GAMEPASS_RSS_URL = "https://news.xbox.com/en-us/tag/xbox-game-pass/feed/";
const STEAM_FREE_SPECIALS_URL = "https://store.steampowered.com/search/results/?query&maxprice=free&specials=1&category1=998&json=1";

interface ParsedGameHeading {
  title: string;
  platforms: string | null;
  dateLabel: string | null;
}

interface GamePassEntry {
  id: string;
  title: string;
  platforms: string | null;
  dateLabel?: string;
  leaveDate?: string;
  storeUrl: string;
  coverImageUrl?: string | null;
}

export interface XboxGamePassMonthlyResult {
  monthLabel: string | null;
  announcementTitle: string | null;
  announcementUrl: string | null;
  games: GamePassEntry[];
  leaving: GamePassEntry[];
}

export interface SteamFreeGame {
  id: string;
  appId: string;
  title: string;
  coverImageUrl: string;
  storeUrl: string;
}

function decodeEntities(str: string | null | undefined): string {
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

function normalizeCoverTitle(value: string | null | undefined): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[’'"`™®©:–—-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function lookupSteamCover(title: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(title)}&l=english&cc=US`,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(3000) },
    );
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as { items?: Array<{ id?: number; name?: string }> } | null;
    const items = Array.isArray(json?.items) ? json.items : [];
    const target = normalizeCoverTitle(title);
    const hit =
      items.find((it) => normalizeCoverTitle(it?.name) === target) ||
      items.find((it) => normalizeCoverTitle(it?.name).startsWith(`${target} `)) ||
      items[0];
    if (!hit?.id) return null;
    return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${hit.id}/header.jpg`;
  } catch {
    return null;
  }
}

async function lookupXboxCover(title: string): Promise<{ coverImageUrl: string | null; storeUrl: string | null }> {
  try {
    const sUrl = `https://displaycatalog.mp.microsoft.com/v7.0/productFamilies/autosuggest?market=US&languages=en-US&productFamilyNames=Games&query=${encodeURIComponent(title)}`;
    const sr = await fetch(sUrl, {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(3000),
    });
    if (!sr.ok) return { coverImageUrl: null, storeUrl: null };
    const sj = (await sr.json()) as {
      Results?: Array<{ Products?: Array<{ ProductId?: string }> }>;
    };
    const pid = sj?.Results?.[0]?.Products?.[0]?.ProductId;
    if (!pid) return { coverImageUrl: null, storeUrl: null };
    const storeUrl = `https://www.xbox.com/en-us/games/store/game/${encodeURIComponent(pid)}`;
    const cr = await fetch(
      `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${encodeURIComponent(pid)}&market=US&languages=en-US`,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(3000) },
    );
    if (!cr.ok) return { coverImageUrl: null, storeUrl };
    const cj = (await cr.json()) as {
      Products?: Array<{
        LocalizedProperties?: Array<{
          Images?: Array<{ ImagePurpose?: string; Uri?: string }>;
        }>;
      }>;
    };
    const imgs = cj?.Products?.[0]?.LocalizedProperties?.[0]?.Images || [];
    const pick =
      imgs.find((img) => img?.ImagePurpose === "SuperHeroArt") ||
      imgs.find((img) => img?.ImagePurpose === "TitledHeroArt") ||
      imgs.find((img) => img?.ImagePurpose === "BrandedKeyArt") ||
      imgs[0];
    const coverImageUrl = pick?.Uri
      ? pick.Uri.startsWith("//")
        ? `https:${pick.Uri}`
        : pick.Uri
      : null;
    return { coverImageUrl, storeUrl };
  } catch {
    return { coverImageUrl: null, storeUrl: null };
  }
}

function parseGameHeading(rawHeading: string): ParsedGameHeading {
  const text = decodeEntities(String(rawHeading || "").replace(/<[^>]+>/g, ""));
  // Format: "Title (Platforms) – December 2" or "Title (Platforms)"
  const dateSplit = text.match(/^(.*?)\s*[–—-]\s*([A-Z][a-z]+\s+\d{1,2})\s*$/);
  const withoutDate = dateSplit ? dateSplit[1].trim() : text;
  const dateLabel = dateSplit ? dateSplit[2].trim() : null;
  const platMatch = withoutDate.match(/^(.*?)\s*\(([^)]*(?:Cloud|Console|PC|Xbox|Handheld)[^)]*)\)\s*$/i);
  const title = (platMatch ? platMatch[1] : withoutDate)
    .replace(/\s*\(Game Preview\)\s*/gi, "")
    .trim();
  const platforms = platMatch ? platMatch[2].trim() : null;
  return { title, platforms, dateLabel };
}

function parseXboxWaveContent(body: string, announcementUrl: string): { added: GamePassEntry[]; leaving: GamePassEntry[] } {
  const added: GamePassEntry[] = [];
  const leaving: GamePassEntry[] = [];
  const seenAdded = new Set<string>();
  const seenLeaving = new Set<string>();

  // Extract Available Today & Coming Soon entries from <strong> tags before the "Game Updates" / "Leaving <Month>" heading
  const cutoffIdx = body.search(/<h2[^>]*>\s*(?:<strong>)?\s*(?:Game Updates|Leaving\s+[A-Z]|DLC\s*\/\s*Game Updates)/i);
  const addedSection = cutoffIdx > 0 ? body.slice(0, cutoffIdx) : body;
  const strongs = [...addedSection.matchAll(/<strong>([\s\S]*?)<\/strong>/gi)].map((m) => m[1]);
  for (const raw of strongs) {
    const clean = decodeEntities(raw.replace(/<[^>]+>/g, ""));
    if (!clean || /^(available today|coming soon|available on day one)/i.test(clean)) continue;
    if (!/\((?:[^)]*(?:Cloud|Console|PC|Xbox|Handheld)[^)]*)\)/i.test(clean)) continue;
    const parsed = parseGameHeading(clean);
    const key = parsed.title.toLowerCase();
    if (!parsed.title || seenAdded.has(key)) continue;
    seenAdded.add(key);
    added.push({
      id: `gp-${key.replace(/[^a-z0-9]+/g, "-")}`,
      title: parsed.title,
      platforms: parsed.platforms,
      dateLabel: parsed.dateLabel || "Available Now",
      storeUrl: announcementUrl,
    });
  }

  // Extract all "Leaving <Date>" blocks and their <ul><li> items
  const leavingRe = /<h2[^>]*>\s*(?:<strong>)?\s*Leaving\s+([A-Z][a-z]+\s+\d{1,2})\s*(?:<\/strong>)?\s*<\/h2>\s*<ul[^>]*>([\s\S]*?)<\/ul>/gi;
  let match: RegExpExecArray | null;
  while ((match = leavingRe.exec(body)) !== null) {
    const leaveDate = decodeEntities(match[1]);
    const listHtml = match[2];
    const items = [...listHtml.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
    for (const li of items) {
      const parsed = parseGameHeading(li[1]);
      const key = parsed.title.toLowerCase();
      if (!parsed.title || seenLeaving.has(key)) continue;
      seenLeaving.add(key);
      leaving.push({
        id: `gp-leave-${key.replace(/[^a-z0-9]+/g, "-")}`,
        title: parsed.title,
        platforms: parsed.platforms,
        leaveDate,
        storeUrl: announcementUrl,
      });
    }
  }

  return { added, leaving };
}

export async function fetchXboxGamePassMonthly(): Promise<XboxGamePassMonthlyResult> {
  const res = await fetch(XBOX_GAMEPASS_RSS_URL, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) {
    return { monthLabel: null, announcementTitle: null, announcementUrl: null, games: [], leaving: [] };
  }

  const xml = await res.text();
  const itemBlocks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);
  const waveBlock = itemBlocks.find((block) => /<title>[^<]*coming to\s+(?:xbox\s+)?game pass/i.test(block));
  if (!waveBlock) {
    return { monthLabel: null, announcementTitle: null, announcementUrl: null, games: [], leaving: [] };
  }

  const titleMatch = waveBlock.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/);
  const linkMatch = waveBlock.match(/<link>([\s\S]*?)<\/link>/);
  const contentMatch = waveBlock.match(/<content:encoded><!\[CDATA\[([\s\S]*?)\]\]><\/content:encoded>/);

  const announcementTitle = decodeEntities(titleMatch?.[1] || "");
  const announcementUrl = decodeEntities(linkMatch?.[1] || "");
  const dateMatch = announcementUrl.match(/\/(\d{4})\/(\d{2})\//);
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const monthLabel = dateMatch
    ? `${monthNames[Number(dateMatch[2]) - 1] || ""} ${dateMatch[1]}`.trim()
    : "This Month";

  const body = contentMatch?.[1] || "";
  const { added, leaving } = body ? parseXboxWaveContent(body, announcementUrl) : { added: [], leaving: [] };

  // Enrich ALL titles with Xbox Display Catalog cover art, falling back to Steam HD header.jpg.
  const enrich = async (list: GamePassEntry[]): Promise<GamePassEntry[]> =>
    Promise.all(
      list.map(async (item) => {
        const meta = await lookupXboxCover(item.title);
        const coverImageUrl = meta.coverImageUrl || (await lookupSteamCover(item.title));
        return {
          ...item,
          coverImageUrl,
          storeUrl: meta.storeUrl || item.storeUrl,
        };
      }),
    );

  const [games, leavingGames] = await Promise.all([enrich(added), enrich(leaving)]);
  return { monthLabel, announcementTitle, announcementUrl, games, leaving: leavingGames };
}

export async function fetchSteamFreeToKeep(regionCode = "IN"): Promise<SteamFreeGame[]> {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const res = await fetch(`${STEAM_FREE_SPECIALS_URL}&cc=${encodeURIComponent(cc)}`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res?.ok) return [];

  const json = (await res.json().catch(() => null)) as {
    items?: Array<{ name?: string; logo?: string }>;
  } | null;
  const items = Array.isArray(json?.items) ? json.items : [];
  const seen = new Set<string>();
  const out: SteamFreeGame[] = [];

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

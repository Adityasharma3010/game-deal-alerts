const EPIC_GRAPHQL_URL = "https://store-site-backend-static-ipv4.ak.epicgames.com/graphql";
const CHEAPSHARK_EPIC_URL = "https://www.cheapshark.com/api/1.0/deals";

const SEARCH_STORE_QUERY = `
  query searchStoreQuery($country: String!, $keywords: String!, $locale: String!, $count: Int!) {
    Catalog {
      searchStore(
        country: $country
        keywords: $keywords
        locale: $locale
        count: $count
        category: "games/edition/base|bundles/games|games/edition"
      ) {
        elements {
          id
          title
          productSlug
          urlSlug
          catalogNs {
            mappings(pageType: "productHome") {
              pageSlug
            }
          }
          keyImages {
            type
            url
          }
          price(country: $country) {
            totalPrice {
              discountPrice
              originalPrice
              currencyCode
              currencyInfo {
                decimals
              }
            }
          }
        }
      }
    }
  }
`;

function extractEpicUrl(item) {
  const mapped = item?.catalogNs?.mappings?.find((m) => m?.pageSlug)?.pageSlug;
  const rawSlug = mapped || item?.productSlug || item?.urlSlug || "";
  const cleanSlug = rawSlug.replace(/\/home$/, "");
  if (cleanSlug && /^[a-z0-9][a-z0-9-_]*$/i.test(cleanSlug)) {
    return `https://store.epicgames.com/en-US/p/${cleanSlug}`;
  }
  return `https://store.epicgames.com/en-US/browse?q=${encodeURIComponent(item?.title || "")}`;
}

function extractCoverImage(item) {
  const images = Array.isArray(item?.keyImages) ? item.keyImages : [];
  const preferred =
    images.find((img) => img.type === "OfferImageWide") ||
    images.find((img) => img.type === "DieselStoreFrontWide") ||
    images.find((img) => img.type === "Thumbnail") ||
    images[0];
  return preferred?.url || null;
}

export function normalizeEpicSearchResults(payload) {
  const elements = payload?.data?.Catalog?.searchStore?.elements;
  if (!Array.isArray(elements)) return [];

  return elements
    .map((item) => {
      const totalPrice = item?.price?.totalPrice;
      const decimals = Number(totalPrice?.currencyInfo?.decimals ?? 2);
      const divisor = Math.pow(10, Number.isFinite(decimals) ? decimals : 2);
      const rawCurrent = Number(totalPrice?.discountPrice);
      const rawOriginal = Number(totalPrice?.originalPrice);
      const currentPrice = Number.isFinite(rawCurrent) ? Math.round((rawCurrent / divisor) * 100) / 100 : null;
      const originalPrice = Number.isFinite(rawOriginal) && rawOriginal > rawCurrent
        ? Math.round((rawOriginal / divisor) * 100) / 100
        : null;
      const discountPercent =
        originalPrice && originalPrice > 0 && currentPrice !== null
          ? Math.max(0, Math.min(100, Math.round((1 - currentPrice / originalPrice) * 100)))
          : 0;

      return {
        id: item.id,
        store: "epic",
        title: item.title || "Unknown game",
        coverImageUrl: extractCoverImage(item),
        currentPrice,
        originalPrice,
        discountPercent,
        currency: totalPrice?.currencyCode || null,
        storeUrl: extractEpicUrl(item),
      };
    })
    .filter((item) => item.title && item.currentPrice !== null);
}

export default async function handler(req, res) {
  const q = String(req.query?.q || "").trim();
  const cc = String(req.query?.cc || "IN").trim().toUpperCase();

  if (q.length < 2) {
    return res.status(400).json({ error: "Search query must be at least 2 characters." });
  }
  if (!/^[A-Z]{2}$/.test(cc)) {
    return res.status(400).json({ error: "Valid two-letter country code is required." });
  }

  try {
    let upstreamStatus = 0;
    try {
      const upstream = await fetch(EPIC_GRAPHQL_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "GamePulse/1.0 (+https://gamepulse.adityasharma.site)",
        },
        body: JSON.stringify({
          query: SEARCH_STORE_QUERY,
          variables: {
            country: cc,
            keywords: q,
            locale: "en-US",
            count: 8,
          },
        }),
        signal: AbortSignal.timeout(2500),
      });
      upstreamStatus = upstream.status;

      if (upstream.ok) {
        const json = await upstream.json();
        const games = normalizeEpicSearchResults(json);
        if (games.length > 0) {
          res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=3600");
          return res.status(200).json({ regionCode: cc, source: "epic-graphql", games });
        }
      }
    } catch {
      // Timeout or network error from Epic GraphQL — fall through cleanly to CheapShark + Content API.
    }

    // Fallback to CheapShark's public Epic Games Store (storeID=25, USD) feed + Epic Store Content API slug probe
    // because Epic's GraphQL endpoint returns 403/404 to unauthenticated server requests.
    const slugify = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/['’™®©:]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    const baseSlug = slugify(q);
    const contentSlugs = [...new Set([baseSlug, `${baseSlug}-directors-cut`].filter((s) => s.length >= 2))];

    const csUrl = `${CHEAPSHARK_EPIC_URL}?storeID=25&title=${encodeURIComponent(q)}&pageSize=25`;
    const [csRes, contentMatches] = await Promise.all([
      fetch(csUrl, {
        headers: { "User-Agent": "GamePulse/1.0 (+https://gamepulse.adityasharma.site)" },
        signal: AbortSignal.timeout(8000),
      }).catch(() => null),
      Promise.all(
        contentSlugs.map((slug) =>
          fetch(`https://store-content-ipv4.ak.epicgames.com/api/en-US/content/products/${encodeURIComponent(slug)}`, {
            headers: { "User-Agent": "Mozilla/5.0" },
            signal: AbortSignal.timeout(3500),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => {
              const name = String(json?.productName || json?._title || "").trim();
              if (!name) return null;
              const pages = Array.isArray(json?.pages) ? json.pages : [];
              let coverImageUrl = null;
              for (const page of pages) {
                const d = page?.data;
                if (!d) continue;
                coverImageUrl =
                  d?.hero?.backgroundImageUrl ||
                  d?.carousel?.items?.find((it) => it?.image?.src)?.image?.src ||
                  d?.about?.image?.src ||
                  d?.hero?.portraitBackgroundImageUrl ||
                  null;
                if (coverImageUrl) break;
              }
              return {
                id: `epic-slug-${slug}`,
                store: "epic",
                title: name,
                coverImageUrl,
                currentPrice: null,
                originalPrice: null,
                discountPercent: 0,
                currency: "USD",
                storeUrl: `https://store.epicgames.com/en-US/p/${slug}`,
              };
            })
            .catch(() => null),
        ),
      ),
    ]);

    if (!csRes?.ok && !contentMatches.some(Boolean)) {
      return res.status(502).json({ error: `Epic search unavailable (upstream ${upstreamStatus || "timeout"}).` });
    }
    const csJson = csRes?.ok ? await csRes.json() : [];
    const qLower = q.toLowerCase();
    const csGames = (Array.isArray(csJson) ? csJson : [])
      .filter((deal) => !/\b(upgrade|soundtrack|artbook|wallpaper)\b/i.test(deal?.title || ""))
      .map((deal) => {
        const currentPrice = Number(deal.salePrice);
        const normalPrice = Number(deal.normalPrice);
        const originalPrice = Number.isFinite(normalPrice) && normalPrice > currentPrice ? normalPrice : null;
        const discountPercent = Math.max(0, Math.min(100, Math.round(Number(deal.savings) || 0)));
        return {
          id: deal.gameID || deal.dealID,
          store: "epic",
          title: deal.title || "Unknown game",
          coverImageUrl: deal.thumb || null,
          currentPrice: Number.isFinite(currentPrice) ? currentPrice : null,
          originalPrice,
          discountPercent,
          currency: "USD",
          storeUrl: deal.dealID
            ? `https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(deal.dealID)}`
            : `https://store.epicgames.com/en-US/browse?q=${encodeURIComponent(deal.title || q)}`,
        };
      })
      .filter((g) => g.title && g.currentPrice !== null);

    const existingTitles = new Set(csGames.map((g) => g.title.toLowerCase()));
    const extraContentGames = contentMatches
      .filter(Boolean)
      .filter((g) => !existingTitles.has(g.title.toLowerCase()));

    const games = [...extraContentGames, ...csGames].sort((a, b) => {
      const aExact = a.title.toLowerCase() === qLower ? 0 : 1;
      const bExact = b.title.toLowerCase() === qLower ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return a.title.length - b.title.length;
    });

    res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=3600");
    return res.status(200).json({ regionCode: "US", source: "cheapshark-epic", games });
  } catch (error) {
    return res.status(500).json({ error: error?.message || "Failed to search Epic Games Store." });
  }
}

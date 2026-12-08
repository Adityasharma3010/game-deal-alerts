import { getRegionCurrencyCode } from "./_lib/region-currency.js";

function decodeHtml(value) {
  return String(value || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (match, code) => {
      const parsed = Number(code);
      return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : match;
    })
    .replace(/&#x([0-9a-f]+);/gi, (match, code) => {
      const parsed = Number.parseInt(code, 16);
      return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : match;
    });
}

function stripHtml(value) {
  return decodeHtml(
    String(value || "")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<\/(?:div|p|li)>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function parsePriceText(value) {
  const clean = stripHtml(value);
  // Match formatted numbers like 4,299 | 59.99 | 59,99 | 1 299,00 | 1.299,99
  const match = clean.match(/(\d+(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?)/);
  if (!match) return null;
  let token = match[1].replace(/\s+/g, "");
  if (/,\d{1,2}$/.test(token) && !/\.\d{1,2}$/.test(token)) {
    token = token.replace(/\./g, "").replace(",", ".");
  } else {
    token = token.replace(/,/g, "");
  }
  const amount = Number(token);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function parsePackageOption(optionText, currency = "INR") {
  const raw = typeof optionText === "string" ? optionText : "";
  const originalPriceMatch = raw.match(
    /<span\b[^>]*class\s*=\s*["'][^"']*\bdiscount_original_price\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i,
  );
  const originalPrice = originalPriceMatch
    ? parsePriceText(originalPriceMatch[1])
    : null;

  const withoutOriginalPrice = raw.replace(
    /<span\b[^>]*class\s*=\s*["'][^"']*\bdiscount_original_price\b[^"']*["'][^>]*>[\s\S]*?<\/span>/gi,
    " ",
  );

  const cleanText = stripHtml(withoutOriginalPrice);
  const trailingPriceMatch = cleanText.match(
    /\s*[-–—:|]\s*((?:[^\d\s]{1,5}\s*)?\d[\d.,\s]*[^\w\s]*)\s*$/u,
  );
  const priceSource = trailingPriceMatch ? trailingPriceMatch[1] : cleanText;
  const numericTokens = priceSource.match(/(\d+(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?)/g);
  const currentPrice = numericTokens?.length
    ? parsePriceText(numericTokens[numericTokens.length - 1])
    : null;
  // Strip trailing " - <currency/symbol><price>" or "<price><symbol>" from option_text
  const label = cleanText
    .replace(/\s*[-–—:|]\s*(?:[^\d\s]{1,5}\s*)?\d[\d.,\s]*[^\w\s]*\s*$/u, "")
    .replace(/\s*[-–—:|]\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    label: label || cleanText,
    currentPrice,
    originalPrice:
      originalPrice !== null &&
      currentPrice !== null &&
      originalPrice > currentPrice
        ? originalPrice
        : null,
    currency,
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const appId = Number(req.query?.appid);
  if (!Number.isSafeInteger(appId) || appId <= 0) {
    return res.status(400).json({ error: "A valid Steam app ID is required." });
  }

  const rawRegion = String(req.query?.cc || "IN").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(rawRegion)) {
    return res.status(400).json({ error: "A valid two-letter region code is required." });
  }
  const regionCurrency = getRegionCurrencyCode(rawRegion) || "INR";

  try {
    const url = new URL("https://store.steampowered.com/api/appdetails");
    url.searchParams.set("appids", String(appId));
    url.searchParams.set("cc", rawRegion.toLowerCase());
    url.searchParams.set("l", "english");

    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      throw new Error(`Steam returned HTTP ${response.status}`);
    }

    const payload = await response.json();
    const result = payload[String(appId)];

    if (!result?.success || !result.data) {
      return res.status(404).json({
        error: "Steam could not verify this item.",
      });
    }

    const data = result.data;
    const type = String(data.type || "").toLowerCase();

    if (type !== "game") {
      return res.status(422).json({
        error:
          type === "dlc"
            ? "This Steam listing is DLC, not a full game. Select the main game instead."
            : `This Steam listing is "${type || "an unknown type"}", not a verified full game.`,
      });
    }

    const detectedCurrency = String(data.price_overview?.currency || "").trim().toUpperCase();
    const effectiveCurrency = /^[A-Z]{3}$/.test(detectedCurrency) ? detectedCurrency : regionCurrency;

    const editions = [];
    const seenPackageIds = new Set();

    for (const group of data.package_groups || []) {
      for (const sub of group.subs || []) {
        const rawLabel =
          typeof sub.option_text === "string" ? sub.option_text : "";
        const cleanedText = stripHtml(rawLabel);

        // Do not list monthly payment-plan entries as separate editions.
        if (/\/\s*month/i.test(cleanedText)) {
          continue;
        }

        const packageId = Number(sub.packageid);
        const parsed = parsePackageOption(rawLabel, effectiveCurrency);

        if (
          !parsed.label ||
          !Number.isSafeInteger(packageId) ||
          packageId <= 0 ||
          seenPackageIds.has(packageId)
        ) {
          continue;
        }

        const apiPrice =
          Number.isFinite(sub.price_in_cents_with_discount) &&
          sub.price_in_cents_with_discount >= 0
            ? sub.price_in_cents_with_discount / 100
            : null;
        const currentPrice = apiPrice ?? parsed.currentPrice;

        seenPackageIds.add(packageId);
        editions.push({
          id: String(packageId),
          label: parsed.label,
          packageId,
          currentPrice,
          originalPrice: parsed.originalPrice,
          currency: parsed.currency,
        });
      }
    }

    if (editions.length === 0) {
      editions.push({
        id: `app-${appId}`,
        label: "Base game (Steam listing)",
        packageId: null,
        currentPrice: null,
        originalPrice: null,
        currency: effectiveCurrency,
      });
    }

    return res.status(200).json({
      regionCode: rawRegion,
      currency: effectiveCurrency,
      game: {
        steamAppId: appId,
        title: data.name,
        type,
        coverImageUrl:
          typeof data.header_image === "string" &&
          data.header_image.startsWith("https://")
            ? data.header_image
            : null,
      },
      editions,
    });
  } catch (error) {
    console.error("Steam details lookup failed:", error);

    return res.status(502).json({
      error: "Unable to verify this Steam item right now. Please try again.",
    });
  }
}

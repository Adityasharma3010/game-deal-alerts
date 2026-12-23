import { getRegionCurrencyCode } from "./_lib/region-currency.js";

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const rawCountry = String(req.headers["x-vercel-ip-country"] || "")
    .trim()
    .toUpperCase();
  const currency = /^[A-Z]{2}$/.test(rawCountry) ? getRegionCurrencyCode(rawCountry) : null;

  if (currency) {
    return res.status(200).json({ regionCode: rawCountry, currency, source: "vercel-ip" });
  }

  return res.status(200).json({
    regionCode: null,
    currency: null,
    detectedCountry: /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null,
    source: "fallback",
  });
}

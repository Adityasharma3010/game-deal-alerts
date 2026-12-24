import { getRegionCurrencyCode } from "./_lib/region-currency.ts";
import { isValidDiscordWebhookUrl, sendDiscordAlert, sendTelegramAlert } from "./_lib/alert-email.ts";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "POST" && req.query?.action === "test-webhook") {
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      const { discordWebhookUrl, telegramBotToken, telegramChatId } = body;
      const sampleEvent = {
        id: "test-webhook",
        user_id: "test",
        message: "Test notification from GamePulse! Your webhook alert channel is working.",
        price: 999,
        original_price: 2999,
        discount_percent: 67,
        currency: "INR",
        store_product: {
          store: "steam",
          product_title: "Cyberpunk 2077",
          edition: "Standard Edition",
          product_url: "https://gamepulse.adityasharma.site",
        },
      };

      const sent = [];
      const errors = [];

      if (discordWebhookUrl) {
        if (!isValidDiscordWebhookUrl(discordWebhookUrl)) {
          errors.push("Discord webhook URL must start with https://discord.com/api/webhooks/");
        } else {
          await sendDiscordAlert(discordWebhookUrl, sampleEvent)
            .then(() => sent.push("Discord"))
            .catch((err) => errors.push(`Discord: ${err?.message || "failed"}`));
        }
      }

      if (telegramBotToken || telegramChatId) {
        if (!telegramBotToken || !telegramChatId) {
          errors.push("Provide both Telegram bot token and chat ID.");
        } else {
          await sendTelegramAlert(telegramBotToken, telegramChatId, sampleEvent)
            .then(() => sent.push("Telegram"))
            .catch((err) => errors.push(`Telegram: ${err?.message || "failed"}`));
        }
      }

      if (!sent.length && !errors.length) {
        return res.status(400).json({ error: "Enter a Discord webhook URL or Telegram bot token & chat ID first." });
      }
      if (!sent.length) {
        return res.status(400).json({ error: errors.join(" · ") });
      }
      return res.status(200).json({ ok: true, sent, errors });
    } catch (err) {
      return res.status(400).json({ error: err?.message || "Unable to send test webhook." });
    }
  }

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, POST");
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

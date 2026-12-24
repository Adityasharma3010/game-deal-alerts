interface AlertEventRecord {
  id: string;
  user_id: string;
  message?: string | null;
  event_type?: string | null;
  price?: number | string | null;
  original_price?: number | string | null;
  discount_percent?: number | string | null;
  currency?: string | null;
  created_at?: string | null;
  tracked_game?: {
    edition?: string | null;
    game?: { title?: string | null } | null;
  } | null;
  store_product?: {
    store?: string | null;
    product_title?: string | null;
    product_url?: string | null;
    edition?: string | null;
  } | null;
}

export interface WebhookProfileSettings {
  discord_webhook_url?: string | null;
  telegram_bot_token?: string | null;
  telegram_chat_id?: string | null;
  webhook_alerts_enabled?: boolean | null;
}

interface SupabaseAdminLike {
  from(table: string): {
    select(columns: string): {
      is(col: string, val: null): {
        order(col: string, opts: { ascending: boolean }): {
          limit(n: number): Promise<{ data: AlertEventRecord[] | null; error: { message?: string } | null }>;
        };
      };
      eq?(col: string, val: unknown): {
        maybeSingle?(): Promise<{ data: WebhookProfileSettings | null; error: { message?: string } | null }>;
      };
    };
    update(values: Record<string, unknown>): {
      eq(col: string, val: unknown): Promise<{ error: { message?: string } | null }> & {
        is(col: string, val: null): Promise<{ error: { message?: string } | null }>;
      };
    };
  };
  auth: {
    admin: {
      getUserById(userId: string): Promise<{ data: { user?: { email?: string } | null } | null; error: Error | null }>;
    };
  };
}

export interface SendAlertEmailsResult {
  attempted: number;
  sent: number;
  failed: number;
  skipped: boolean;
  webhooksSent?: number;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const DISCORD_WEBHOOK_RE =
  /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+/i;

export function isValidDiscordWebhookUrl(url: string | null | undefined): boolean {
  return DISCORD_WEBHOOK_RE.test(String(url || "").trim());
}

function escapeHtml(value = ""): string {
  return String(value).replace(/[&<>"']/g, (character) => HTML_ESCAPES[character] || character);
}

function formatStoreLabel(store: string | null | undefined): string {
  const s = String(store || "").toLowerCase();
  if (s === "epic") return "Epic Games Store";
  if (s === "xbox") return "Xbox / Microsoft Store";
  if (s === "ps") return "PlayStation Store";
  if (s === "gmg") return "Green Man Gaming";
  return "Steam";
}

function formatPrice(value: number | string | null | undefined, currency = "INR"): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Price unavailable";
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

function buildAlertSummary(event: AlertEventRecord) {
  const game = event.tracked_game?.game?.title || event.store_product?.product_title || "Tracked game";
  const edition = event.tracked_game?.edition || event.store_product?.edition || "";
  const store = formatStoreLabel(event.store_product?.store);
  const url = event.store_product?.product_url || "https://gamepulse.adityasharma.site";
  const currency = event.currency || "INR";
  const price = formatPrice(event.price, currency);
  const original = event.original_price == null ? "" : formatPrice(event.original_price, currency);
  const discountNum = Number(event.discount_percent);
  const discount = Number.isFinite(discountNum) && discountNum > 0 ? `${discountNum}% off` : "";
  const message = event.message || "Your alert condition has been reached.";
  return { game, edition, store, url, currency, price, original, discount, message };
}

function emailContent(event: AlertEventRecord) {
  const { game, edition, store, url, price, original, discount, message } = buildAlertSummary(event);
  const subject = `GamePulse deal alert: ${game}${discount ? ` — ${discount}` : ""}`;
  const details = [edition, store, price, original ? `Was ${original}` : "", discount].filter(Boolean);
  const text = [
    `GamePulse deal alert`, "", `${game}${edition ? ` (${edition})` : ""}`,
    message, "",
    ...details, "", `View listing: ${url}`, "",
    "You received this because you enabled a price alert in GamePulse.",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#09090b;color:#f4f4f5;font-family:Arial,sans-serif;padding:32px"><div style="max-width:560px;margin:auto;border:1px solid #27272a;border-radius:18px;padding:28px;background:#111113"><p style="color:#a1a1aa;font-size:12px;letter-spacing:2px;text-transform:uppercase">GamePulse alert</p><h1 style="font-size:24px;margin:8px 0 16px">${escapeHtml(game)}</h1><p style="color:#d4d4d8;line-height:1.6">${escapeHtml(message)}</p><div style="background:#18181b;border-radius:12px;padding:16px;margin:22px 0"><p style="font-size:22px;font-weight:700;margin:0 0 8px">${escapeHtml(price)}</p><p style="margin:0;color:#a1a1aa">${escapeHtml([edition, store, original ? `Was ${original}` : "", discount].filter(Boolean).join(" · "))}</p></div><a href="${escapeHtml(url)}" style="display:inline-block;background:#d9f99d;color:#18181b;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:9px">View deal</a><p style="font-size:12px;line-height:1.5;color:#71717a;margin-top:28px">You received this because you enabled a price alert in GamePulse.</p></div></body></html>`;
  return { subject, text, html };
}

export async function sendDiscordAlert(
  webhookUrl: string,
  event: AlertEventRecord,
): Promise<void> {
  const cleanUrl = String(webhookUrl || "").trim();
  if (!isValidDiscordWebhookUrl(cleanUrl)) {
    throw new Error("Invalid Discord webhook URL.");
  }
  const { game, edition, store, url, price, original, discount, message } = buildAlertSummary(event);
  const fields = [
    { name: "Price", value: original ? `**${price}** ~~${original}~~` : `**${price}**`, inline: true },
    ...(discount ? [{ name: "Discount", value: `**-${discount.replace(" off", "")}**`, inline: true }] : []),
    { name: "Store", value: store, inline: true },
  ];
  const response = await fetch(cleanUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "GamePulse",
      embeds: [
        {
          title: `${game}${edition && edition !== game ? ` — ${edition}` : ""}`,
          url,
          description: message,
          color: 0x00f0ff,
          fields,
          footer: { text: "GamePulse · Multi-Store Deal Radar" },
          timestamp: new Date().toISOString(),
        },
      ],
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    throw new Error(`Discord webhook returned HTTP ${response.status}.`);
  }
}

export async function sendTelegramAlert(
  botToken: string,
  chatId: string,
  event: AlertEventRecord,
): Promise<void> {
  const token = String(botToken || "").trim();
  const chat = String(chatId || "").trim();
  if (!token || !chat) {
    throw new Error("Telegram bot token and chat ID are required.");
  }
  const { game, edition, store, url, price, original, discount, message } = buildAlertSummary(event);
  const text = [
    `<b>GamePulse Deal Alert</b>`,
    `<b>${escapeHtml(game)}</b>${edition && edition !== game ? ` (${escapeHtml(edition)})` : ""}`,
    escapeHtml(message),
    ``,
    `Store: ${escapeHtml(store)}`,
    `Price: <b>${escapeHtml(price)}</b>${original ? ` (was ${escapeHtml(original)})` : ""}${discount ? ` · <b>${escapeHtml(discount)}</b>` : ""}`,
    `<a href="${escapeHtml(url)}">Open Deal ↗</a>`,
  ].join("\n");

  const response = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chat,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: false,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { description?: string };
    throw new Error(body.description || `Telegram API returned HTTP ${response.status}.`);
  }
}

async function dispatchWebhooksForEvent(
  supabase: SupabaseAdminLike,
  event: AlertEventRecord,
): Promise<number> {
  try {
    const table = supabase.from("profiles");
    const selectRes = table.select("discord_webhook_url,telegram_bot_token,telegram_chat_id,webhook_alerts_enabled");
    if (typeof selectRes.eq !== "function") return 0;
    const eqRes = selectRes.eq("id", event.user_id);
    if (typeof eqRes.maybeSingle !== "function") return 0;
    const { data: profile } = await eqRes.maybeSingle();
    if (!profile?.webhook_alerts_enabled) return 0;

    let sent = 0;
    if (profile.discord_webhook_url) {
      await sendDiscordAlert(profile.discord_webhook_url, event).then(() => { sent += 1; }).catch((err) => {
        console.error(`Discord webhook failed for event ${event.id}:`, err instanceof Error ? err.message : err);
      });
    }
    if (profile.telegram_bot_token && profile.telegram_chat_id) {
      await sendTelegramAlert(profile.telegram_bot_token, profile.telegram_chat_id, event).then(() => { sent += 1; }).catch((err) => {
        console.error(`Telegram webhook failed for event ${event.id}:`, err instanceof Error ? err.message : err);
      });
    }
    return sent;
  } catch {
    return 0;
  }
}

export async function sendPendingAlertEmails(
  supabase: SupabaseAdminLike,
  { limit = 50 }: { limit?: number } = {},
): Promise<SendAlertEmailsResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("RESEND_API_KEY is not configured; alert email delivery skipped.");
    return { attempted: 0, sent: 0, failed: 0, skipped: true };
  }

  const { data: events, error } = await supabase
    .from("alert_events")
    .select(`id,user_id,message,event_type,price,original_price,discount_percent,currency,created_at,
      tracked_game:tracked_games ( edition, game:game_catalog ( title ) ),
      store_product:store_products ( store,product_title,product_url,edition )`)
    .is("email_sent_at", null)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;

  let sent = 0;
  let failed = 0;
  let webhooksSent = 0;
  for (const event of events || []) {
    try {
      const { data: userResult, error: userError } = await supabase.auth.admin.getUserById(event.user_id);
      if (userError) throw userError;
      const email = userResult?.user?.email;
      if (!email) throw new Error("The account has no email address.");

      const content = emailContent(event);
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || "GamePulse <alerts@send.adityasharma.site>",
          to: [email],
          subject: content.subject,
          text: content.text,
          html: content.html,
          tags: [{ name: "category", value: "game-deal-alert" }, { name: "event_id", value: event.id }],
        }),
        signal: AbortSignal.timeout(15000),
      });
      const responseBody = (await response.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!response.ok) {
        throw new Error(responseBody.message || responseBody.error || `Resend returned HTTP ${response.status}.`);
      }

      const { error: updateError } = await supabase
        .from("alert_events")
        .update({ email_sent_at: new Date().toISOString(), email_error: null })
        .eq("id", event.id)
        .is("email_sent_at", null);
      if (updateError) throw updateError;
      sent += 1;

      webhooksSent += await dispatchWebhooksForEvent(supabase, event);
    } catch (sendError) {
      failed += 1;
      const message = String(sendError instanceof Error ? sendError.message : "Email delivery failed.").slice(0, 1000);
      console.error(`Alert email failed for event ${event.id}:`, message);
      await supabase.from("alert_events").update({ email_error: message }).eq("id", event.id);
    }
  }

  return { attempted: (events || []).length, sent, failed, skipped: false, webhooksSent };
}

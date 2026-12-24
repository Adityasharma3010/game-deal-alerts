interface DigestProfileRow {
  id: string;
  display_name?: string | null;
  weekly_digest_enabled?: boolean | null;
  last_digest_sent_at?: string | null;
}

interface DigestEventRow {
  id: string;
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

interface DigestSupabaseLike {
  from(table: string): {
    select(columns: string): {
      eq(col: string, val: unknown): {
        gte?(col: string, val: string): {
          order(col: string, opts: { ascending: boolean }): {
            limit(n: number): Promise<{ data: DigestEventRow[] | null; error: { message?: string } | null }>;
          };
        };
        limit?(n: number): Promise<{ data: DigestProfileRow[] | null; error: { message?: string } | null }>;
      };
    };
    update(values: Record<string, unknown>): {
      eq(col: string, val: unknown): Promise<{ error: { message?: string } | null }>;
    };
  };
  auth: {
    admin: {
      getUserById(userId: string): Promise<{ data: { user?: { email?: string } | null } | null; error: Error | null }>;
    };
  };
}

export interface WeeklyDigestResult {
  attempted: number;
  sent: number;
  skipped: number;
  failed: number;
  reason?: string;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value = ""): string {
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] || ch);
}

function formatMoney(value: number | string | null | undefined, currency = "INR"): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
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

function formatStoreLabel(store: string | null | undefined): string {
  const s = String(store || "").toLowerCase();
  if (s === "epic") return "Epic Games";
  if (s === "xbox") return "Xbox Store";
  if (s === "ps") return "PlayStation Store";
  if (s === "gmg") return "Green Man Gaming";
  return "Steam";
}

function buildDigestEmail(displayName: string, events: DigestEventRow[]) {
  const greeting = displayName ? `Hi ${displayName},` : "Hi,";
  const rowsHtml = events
    .map((ev) => {
      const title = ev.tracked_game?.game?.title || ev.store_product?.product_title || "Tracked game";
      const store = formatStoreLabel(ev.store_product?.store);
      const url = ev.store_product?.product_url || "https://gamepulse.adityasharma.site";
      const cur = ev.currency || "INR";
      const price = formatMoney(ev.price, cur);
      const disc = Number(ev.discount_percent) > 0 ? `-${Number(ev.discount_percent)}%` : "";
      return `<tr>
        <td style="padding:10px 8px;border-bottom:1px solid #27272a;color:#f4f4f5;font-weight:600">${escapeHtml(title)}<div style="font-size:12px;font-weight:400;color:#a1a1aa">${escapeHtml(store)}</div></td>
        <td style="padding:10px 8px;border-bottom:1px solid #27272a;text-align:right;white-space:nowrap;color:#00f0ff;font-weight:700">${escapeHtml(price)}${disc ? ` <span style="color:#4ade80;font-size:12px">(${escapeHtml(disc)})</span>` : ""}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #27272a;text-align:right"><a href="${escapeHtml(url)}" style="color:#a5f3fc;text-decoration:none;font-size:12px">View ↗</a></td>
      </tr>`;
    })
    .join("");

  const textLines = [
    greeting,
    "",
    `Here are your top ${events.length} game deal alert(s) from the past 7 days on GamePulse:`,
    "",
    ...events.map((ev) => {
      const title = ev.tracked_game?.game?.title || ev.store_product?.product_title || "Tracked game";
      const store = formatStoreLabel(ev.store_product?.store);
      const price = formatMoney(ev.price, ev.currency || "INR");
      const disc = Number(ev.discount_percent) > 0 ? ` (-${Number(ev.discount_percent)}%)` : "";
      const url = ev.store_product?.product_url || "https://gamepulse.adityasharma.site";
      return `• ${title} [${store}] — ${price}${disc} · ${url}`;
    }),
    "",
    "Manage your digest preference in Settings: https://gamepulse.adityasharma.site/settings",
  ];

  const html = `<!doctype html><html><body style="margin:0;background:#09090b;color:#f4f4f5;font-family:Arial,sans-serif;padding:32px"><div style="max-width:600px;margin:auto;border:1px solid #27272a;border-radius:18px;padding:28px;background:#111113"><p style="color:#00f0ff;font-size:11px;letter-spacing:2px;text-transform:uppercase;margin:0">GamePulse // Weekly Digest</p><h1 style="font-size:22px;margin:10px 0 12px">Your Top Drops This Week</h1><p style="color:#d4d4d8;font-size:14px;line-height:1.5">${escapeHtml(greeting)} Here are your best ${events.length} triggered deal(s) from the past 7 days.</p><table style="width:100%;border-collapse:collapse;margin:18px 0">${rowsHtml}</table><a href="https://gamepulse.adityasharma.site/alert-activity" style="display:inline-block;background:#00f0ff;color:#041019;text-decoration:none;font-weight:700;padding:11px 16px;border-radius:9px;font-size:13px">Open Alert Activity</a><p style="font-size:11px;color:#71717a;margin-top:24px">Turn off weekly digests anytime in Settings.</p></div></body></html>`;

  return {
    subject: `GamePulse Weekly Digest: ${events.length} deal${events.length === 1 ? "" : "s"} this week`,
    text: textLines.join("\n"),
    html,
  };
}

export async function sendWeeklyDealDigests(
  supabase: DigestSupabaseLike,
  { force = false }: { force?: boolean } = {},
): Promise<WeeklyDigestResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { attempted: 0, sent: 0, skipped: 0, failed: 0, reason: "RESEND_API_KEY not configured" };
  }

  const profileQuery = supabase
    .from("profiles")
    .select("id,display_name,weekly_digest_enabled,last_digest_sent_at")
    .eq("weekly_digest_enabled", true);
  if (typeof profileQuery.limit !== "function") {
    return { attempted: 0, sent: 0, skipped: 0, failed: 0 };
  }

  const { data: profiles, error: profError } = await profileQuery.limit(100);
  if (profError) throw profError;

  const now = Date.now();
  const minIntervalMs = 6.5 * 24 * 60 * 60 * 1000;
  const weekAgoIso = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();

  let attempted = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const profile of profiles || []) {
    if (!force && profile.last_digest_sent_at) {
      const lastMs = new Date(profile.last_digest_sent_at).getTime();
      if (Number.isFinite(lastMs) && now - lastMs < minIntervalMs) {
        skipped += 1;
        continue;
      }
    }

    const evQuery = supabase
      .from("alert_events")
      .select(`id,price,original_price,discount_percent,currency,created_at,
        tracked_game:tracked_games ( edition, game:game_catalog ( title ) ),
        store_product:store_products ( store,product_title,product_url,edition )`)
      .eq("user_id", profile.id);
    if (typeof evQuery.gte !== "function") {
      skipped += 1;
      continue;
    }

    const { data: events, error: evError } = await evQuery
      .gte("created_at", weekAgoIso)
      .order("discount_percent", { ascending: false })
      .limit(15);
    if (evError || !events?.length) {
      skipped += 1;
      continue;
    }

    attempted += 1;
    try {
      const { data: userResult, error: userError } = await supabase.auth.admin.getUserById(profile.id);
      if (userError) throw userError;
      const email = userResult?.user?.email;
      if (!email) throw new Error("No account email found.");

      const content = buildDigestEmail(profile.display_name || "", events);
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || "GamePulse <alerts@send.adityasharma.site>",
          to: [email],
          subject: content.subject,
          text: content.text,
          html: content.html,
          tags: [{ name: "category", value: "weekly-deal-digest" }],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message || `Resend returned HTTP ${res.status}.`);
      }

      await supabase
        .from("profiles")
        .update({ last_digest_sent_at: new Date().toISOString() })
        .eq("id", profile.id);
      sent += 1;
    } catch (err) {
      failed += 1;
      console.error(`Weekly digest failed for user ${profile.id}:`, err instanceof Error ? err.message : err);
    }
  }

  return { attempted, sent, skipped, failed };
}

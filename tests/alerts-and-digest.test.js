/* global process */
import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidDiscordWebhookUrl,
  sendDiscordAlert,
  sendTelegramAlert,
} from "../api/_lib/alert-email.js";
import { sendWeeklyDealDigests } from "../api/_lib/weekly-digest.js";

test("isValidDiscordWebhookUrl accepts Discord webhook URLs and rejects invalid ones", () => {
  assert.equal(
    isValidDiscordWebhookUrl("https://discord.com/api/webhooks/123456789/abcdef-token"),
    true,
  );
  assert.equal(
    isValidDiscordWebhookUrl("https://ptb.discord.com/api/webhooks/987/xyz"),
    true,
  );
  assert.equal(
    isValidDiscordWebhookUrl("https://discordapp.com/api/webhooks/111/tok"),
    true,
  );
  assert.equal(
    isValidDiscordWebhookUrl("http://discord.com/api/webhooks/123/abc"),
    false,
  );
  assert.equal(
    isValidDiscordWebhookUrl("https://example.com/api/webhooks/123/abc"),
    false,
  );
  assert.equal(isValidDiscordWebhookUrl(""), false);
  assert.equal(isValidDiscordWebhookUrl("not-a-url"), false);
});

test("sendDiscordAlert posts formatted embed with store label and price", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedBody = null;

  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(String(init?.body || "{}"));
    return new Response(null, { status: 204 });
  };

  try {
    await sendDiscordAlert(
      "https://discord.com/api/webhooks/123/secret",
      {
        id: "evt-1",
        user_id: "u1",
        message: "Target price hit!",
        price: 1499,
        original_price: 2999,
        discount_percent: 50,
        currency: "INR",
        store_product: {
          store: "ps",
          product_title: "Marvel's Spider-Man 2",
          edition: "Standard Edition",
          product_url: "https://store.playstation.com/en-in/example",
        },
      },
    );

    assert.equal(capturedUrl, "https://discord.com/api/webhooks/123/secret");
    assert.equal(Array.isArray(capturedBody.embeds), true);
    assert.match(capturedBody.embeds[0].title, /Spider-Man 2/);
    assert.match(
      JSON.stringify(capturedBody.embeds[0]),
      /PlayStation/i,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("sendTelegramAlert posts HTML message to Telegram Bot API", async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedBody = null;

  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = JSON.parse(String(init?.body || "{}"));
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    await sendTelegramAlert("123456:ABC-DEF", "-100999888", {
      id: "evt-2",
      user_id: "u1",
      message: "Discount alert triggered",
      price: 599,
      original_price: 1999,
      discount_percent: 70,
      currency: "INR",
      store_product: {
        store: "epic",
        product_title: "Death Stranding Director's Cut",
        edition: "Director's Cut",
        product_url: "https://store.epicgames.com/en-US/p/death-stranding-directors-cut",
      },
    });

    assert.equal(capturedUrl, "https://api.telegram.org/bot123456%3AABC-DEF/sendMessage");
    assert.equal(capturedBody.chat_id, "-100999888");
    assert.equal(capturedBody.parse_mode, "HTML");
    assert.match(capturedBody.text, /Death Stranding/);
    assert.match(capturedBody.text, /Epic/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("sendWeeklyDealDigests skips gracefully when RESEND_API_KEY is unset", async () => {
  const originalKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const result = await sendWeeklyDealDigests({}, { force: false });
    assert.equal(result.sent, 0);
    assert.equal(result.reason, "RESEND_API_KEY not configured");
  } finally {
    if (originalKey !== undefined) process.env.RESEND_API_KEY = originalKey;
  }
});

test("sendWeeklyDealDigests enforces 6.5-day cooldown unless force=true", async () => {
  const originalKey = process.env.RESEND_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.RESEND_API_KEY = "re_test_key";

  const sentEmails = [];
  const updatedProfiles = [];
  globalThis.fetch = async (_url, init) => {
    sentEmails.push(JSON.parse(String(init?.body || "{}")));
    return new Response(JSON.stringify({ id: "email-1" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const recentDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const mockSupabase = {
    from(table) {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              limit: async () => ({
                data: [
                  {
                    id: "user-1",
                    display_name: "Aditya",
                    weekly_digest_enabled: true,
                    last_digest_sent_at: recentDate,
                  },
                ],
                error: null,
              }),
            }),
          }),
          update(payload) {
            return {
              eq: async (_col, val) => {
                updatedProfiles.push({ val, payload });
                return { error: null };
              },
            };
          },
        };
      }
      if (table === "alert_events") {
        return {
          select: () => ({
            eq: () => ({
              gte: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: "evt-10",
                        message: "All-time low!",
                        price: 999,
                        original_price: 2999,
                        discount_percent: 67,
                        currency: "INR",
                        created_at: new Date().toISOString(),
                        store_product: {
                          store: "xbox",
                          product_title: "Cyberpunk 2077",
                          edition: "Ultimate Edition",
                          product_url: "https://www.xbox.com/example",
                        },
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
    auth: {
      admin: {
        async getUserById() {
          return { data: { user: { email: "test@example.com" } }, error: null };
        },
      },
    },
  };

  try {
    const skippedRun = await sendWeeklyDealDigests(mockSupabase, { force: false });
    assert.equal(skippedRun.sent, 0);
    assert.equal(sentEmails.length, 0);

    const forcedRun = await sendWeeklyDealDigests(mockSupabase, { force: true });
    assert.equal(forcedRun.sent, 1);
    assert.equal(sentEmails.length, 1);
    assert.deepEqual(sentEmails[0].to, ["test@example.com"]);
    assert.match(sentEmails[0].html, /Cyberpunk 2077/);
    assert.equal(updatedProfiles.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalKey;
  }
});

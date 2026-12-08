import test from "node:test";
import assert from "node:assert/strict";
import { runSteamMonitor, fetchPackage } from "../api/monitor-steam.js";
import { runGmgMonitor, parsePriceFromHtml, detectAntiBotChallenge } from "../api/monitor-gmg.js";
import { getExpectedRegionCurrency, assertRegionCurrency } from "../api/_lib/region-currency.js";

function createMockSupabase({ trackedGames = [], storeProducts = [], rpcCurrencyMissing = false } = {}) {
  const state = {
    updatedProducts: [],
    insertedProducts: [],
    rpcCalls: [],
  };

  const makeFilterChain = (rows) => {
    let filtered = [...rows];
    const chain = {
      eq(col, val) {
        filtered = filtered.filter((r) => r[col] === val);
        return chain;
      },
      in(col, vals) {
        filtered = filtered.filter((r) => vals.includes(r[col]));
        return chain;
      },
      not(col, op, val) {
        if (op === "is" && val === null) {
          filtered = filtered.filter((r) => r[col] != null);
        }
        return chain;
      },
      is(col, val) {
        filtered = filtered.filter((r) => r[col] === val);
        return chain;
      },
      order() { return chain; },
      limit() { return chain; },
      async maybeSingle() {
        return { data: filtered[0] ?? null, error: null };
      },
      async single() {
        return { data: filtered[0] ?? null, error: null };
      },
      then(resolve) {
        return resolve({ data: filtered, error: null });
      },
    };
    return chain;
  };

  const client = {
    state,
    from(table) {
      if (table === "tracked_games") {
        return { select: () => makeFilterChain(trackedGames) };
      }
      if (table === "store_products") {
        return {
          select: () => makeFilterChain(storeProducts),
          update(payload) {
            return {
              eq(col, val) {
                state.updatedProducts.push({ col, val, payload });
                return {
                  select: () => ({
                    single: async () => ({ data: { id: val }, error: null }),
                  }),
                };
              },
            };
          },
          insert(payload) {
            const id = `new-${state.insertedProducts.length + 1}`;
            state.insertedProducts.push({ id, payload });
            return {
              select: () => ({
                single: async () => ({ data: { id }, error: null }),
              }),
            };
          },
        };
      }
      if (table === "alert_events") {
        return { select: () => makeFilterChain([]) };
      }
      throw new Error(`Unexpected table ${table}`);
    },
    async rpc(fn, args) {
      state.rpcCalls.push({ fn, args });
      if (fn === "gamepulse_currency_for_region") {
        if (rpcCurrencyMissing) {
          return { data: null, error: { code: "PGRST202", message: "Could not find the function public.gamepulse_currency_for_region" } };
        }
        const map = { IN: "INR", US: "USD", GB: "GBP", DE: "EUR" };
        return { data: map[args.p_region] || null, error: null };
      }
      if (fn === "process_steam_price_snapshot" || fn === "process_store_price_snapshot") {
        return { data: { priceRecorded: true, eventsCreated: 0 }, error: null };
      }
      throw new Error(`Unexpected RPC ${fn}`);
    },
  };

  return client;
}

test("getExpectedRegionCurrency falls back when RPC is missing (PGRST202)", async () => {
  const supabase = createMockSupabase({ rpcCurrencyMissing: true });
  assert.equal(await getExpectedRegionCurrency(supabase, "in"), "INR");
  assert.equal(await getExpectedRegionCurrency(supabase, "US"), "USD");
  await assert.rejects(() => getExpectedRegionCurrency(supabase, "ZZ"), /currency mapping/);
});

test("assertRegionCurrency rejects mismatched currency without recording", () => {
  assert.throws(
    () => assertRegionCurrency("IN", "USD", "INR", "Steam"),
    /Steam returned USD for region IN; GamePulse expects INR/,
  );
});

test("fetchPackage retries transient 503 and parses valid Steam package", async () => {
  let attempts = 0;
  const fetchImpl = async () => {
    attempts += 1;
    if (attempts === 1) return new Response("unavailable", { status: 503 });
    return new Response(JSON.stringify({
      "1516838": {
        success: true,
        data: {
          name: "STAR WARS: Galactic Racer Deluxe Edition",
          price: { currency: "INR", initial: 399900, final: 159960, discount_percent: 60 },
        },
      },
    }), { status: 200 });
  };

  const result = await fetchPackage(1516838, "IN", { fetchImpl });
  assert.equal(attempts, 2);
  assert.equal(result.currency, "INR");
  assert.equal(result.currentPrice, 1599.6);
  assert.equal(result.originalPrice, 3999);
  assert.equal(result.discountPercent, 60);
});

test("runSteamMonitor persists successful packages and preserves failed package on partial failure", async () => {
  const supabase = createMockSupabase({
    trackedGames: [
      {
        id: "tg-1", user_id: "u-1", game_id: "g-1", edition: "Deluxe", steam_package_id: 1516838, gmg_region_code: "IN",
        game: { id: "g-1", title: "Galactic Racer", steam_app_id: 4078430 },
        alert_rules: [{ id: "r-1", store: "steam", alert_type: "target_price", is_enabled: true }],
      },
      {
        id: "tg-2", user_id: "u-1", game_id: "g-2", edition: "Standard", steam_package_id: 1756457, gmg_region_code: "IN",
        game: { id: "g-2", title: "Phantom Blade Zero", steam_app_id: 4115450 },
        alert_rules: [{ id: "r-2", store: "steam", alert_type: "target_price", is_enabled: true }],
      },
    ],
    storeProducts: [
      { id: "sp-1", store: "steam", game_id: "g-1", steam_package_id: 1516838, region_code: "IN", is_verified: true },
      { id: "sp-2", store: "steam", game_id: "g-2", steam_package_id: 1756457, region_code: "IN", is_verified: true },
    ],
  });

  const fetchImpl = async (url) => {
    const pkg = new URL(url).searchParams.get("packageids");
    if (pkg === "1516838") {
      return new Response(JSON.stringify({
        "1516838": { success: true, data: { name: "Galactic Racer", price: { currency: "INR", initial: 399900, final: 199950, discount_percent: 50 } } },
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ "1756457": { success: false } }), { status: 200 });
  };

  const { status, body } = await runSteamMonitor(supabase, { fetchImpl });
  assert.equal(status, 502);
  assert.equal(body.packagesChecked, 1);
  assert.equal(body.packagesFailed, 1);
  assert.equal(body.failures[0].packageId, 1756457);
  assert.equal(body.failures[0].game, "Phantom Blade Zero");
  assert.equal(supabase.state.updatedProducts.length, 1);
  assert.equal(supabase.state.updatedProducts[0].val, "sp-1");
  const snapshotCalls = supabase.state.rpcCalls.filter((c) => c.fn === "process_steam_price_snapshot");
  assert.equal(snapshotCalls.length, 1);
  assert.equal(snapshotCalls[0].args.p_store_product_id, "sp-1");
});

test("detectAntiBotChallenge identifies Client Challenge interstitial", () => {
  const html = `<!doctype html><html><head><title>Client Challenge</title><link href="/_fs-ch-1T1wmsGaOgGaSxcX/assets/styles.css" rel="stylesheet" /></head></html>`;
  assert.match(detectAntiBotChallenge(html), /Client Challenge/);
  assert.throws(() => parsePriceFromHtml(html, "INR"), /anti-bot "Client Challenge"/);
});

test("parsePriceFromHtml selects matching expectedCurrency from JSON-LD offers", () => {
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    "@type": "Product",
    name: "Control Ultimate Edition",
    offers: [
      { "@type": "Offer", price: "39.99", priceCurrency: "USD" },
      { "@type": "Offer", price: "749.00", priceCurrency: "INR" },
    ],
  })}</script></head></html>`;
  const parsed = parsePriceFromHtml(html, "INR");
  assert.equal(parsed.currency, "INR");
  assert.equal(parsed.currentPrice, 749);
});

test("runGmgMonitor preserves last valid snapshot when GMG returns Client Challenge", async () => {
  const supabase = createMockSupabase({
    trackedGames: [
      {
        id: "tg-gmg-1", user_id: "u-1", game_id: "g-1", edition: "Control Ultimate Edition", gmg_region_code: "IN",
        game: { id: "g-1", title: "CONTROL Ultimate Edition" },
        alert_rules: [{ id: "r-1", store: "gmg", alert_type: "target_price", is_enabled: true }],
      },
    ],
    storeProducts: [
      {
        id: "sp-gmg-1", store: "gmg", game_id: "g-1", region_code: "IN",
        edition: "Control Ultimate Edition", product_title: "CONTROL Ultimate Edition",
        product_url: "https://www.greenmangaming.com/games/control-ultimate-edition-pc/",
        is_verified: false,
      },
    ],
  });

  const fetchImpl = async () => new Response(
    `<!doctype html><html><head><title>Client Challenge</title></head></html>`,
    { status: 200 },
  );

  const { status, body } = await runGmgMonitor(supabase, { fetchImpl });
  assert.equal(status, 502);
  assert.equal(body.packagesChecked, 0);
  assert.equal(body.packagesFailed, 1);
  assert.match(body.failures[0].message, /Client Challenge/);
  assert.equal(supabase.state.updatedProducts.length, 0);
  assert.equal(supabase.state.rpcCalls.filter((c) => c.fn === "process_store_price_snapshot").length, 0);
});

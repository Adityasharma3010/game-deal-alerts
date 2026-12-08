import test from "node:test";
import assert from "node:assert/strict";
import { runSteamMonitor, fetchPackage } from "../api/monitor-steam.js";
import { parsePackageOption, parsePriceText } from "../api/steam-details.js";
import { normalizeSteamFeatured } from "../api/top-deals.js";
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
      if (fn === "process_steam_price_snapshot") {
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

test("parsePriceText and parsePackageOption support INR, USD, EUR, and GBP formats", () => {
  assert.equal(parsePriceText("₹ 4,299"), 4299);
  assert.equal(parsePriceText("$59.99"), 59.99);
  assert.equal(parsePriceText("59,99€"), 59.99);

  const usd = parsePackageOption("Control Ultimate Edition - $39.99", "USD");
  assert.equal(usd.label, "Control Ultimate Edition");
  assert.equal(usd.currentPrice, 39.99);
  assert.equal(usd.currency, "USD");

  const discounted = parsePackageOption(
    'Deluxe Edition - <span class="discount_original_price">€69,99</span> €34,99',
    "EUR",
  );
  assert.equal(discounted.label, "Deluxe Edition");
  assert.equal(discounted.originalPrice, 69.99);
  assert.equal(discounted.currentPrice, 34.99);
  assert.equal(discounted.currency, "EUR");
});

test("normalizeSteamFeatured extracts top regional deals cleanly", () => {
  const deals = normalizeSteamFeatured({
    specials: {
      items: [
        { id: 10, name: "Elden Ring", final_price: 299900, original_price: 399900, discount_percent: 25, currency: "INR" },
        { id: 20, name: "Free Game", final_price: 0, original_price: 0, discount_percent: 0, currency: "INR" },
      ],
    },
    top_sellers: {
      items: [
        { id: 30, name: "Cyberpunk 2077", final_price: 179900, original_price: 359900, discount_percent: 50, currency: "INR" },
      ],
    },
  }, "IN");

  assert.equal(deals.length, 2);
  assert.equal(deals[0].title, "Elden Ring");
  assert.equal(deals[0].price, 2999);
  assert.equal(deals[0].discountPercent, 25);
  assert.equal(deals[1].title, "Cyberpunk 2077");
});

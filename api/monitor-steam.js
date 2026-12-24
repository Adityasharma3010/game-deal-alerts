import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { sendPendingAlertEmails } from "./_lib/alert-email.ts";
import { sendWeeklyDealDigests } from "./_lib/weekly-digest.ts";
import { getExpectedRegionCurrency, assertRegionCurrency } from "./_lib/region-currency.ts";
import { normalizeXboxProducts } from "./xbox-search.js";
import { searchPlayStationGames } from "./_lib/ps-store.ts";

const jsonHeaders = { "Cache-Control": "no-store" };
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function isAuthorized(req, secret) {
  const authorization = req.headers.authorization || "";
  const provided = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";
  if (!secret || !provided) return false;
  const expectedBuffer = Buffer.from(secret);
  const providedBuffer = Buffer.from(provided);
  return (
    expectedBuffer.length === providedBuffer.length &&
    timingSafeEqual(expectedBuffer, providedBuffer)
  );
}

async function fetchWithRetry(url, options, { maxAttempts = 3, baseDelayMs = 400, fetchImpl = fetch } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchImpl(url, options);
      if (response.ok || !RETRYABLE_STATUSES.has(response.status) || attempt === maxAttempts) {
        return response;
      }
      lastError = new Error(`Steam returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts) throw error;
    }
    const delay = baseDelayMs * Math.pow(2, attempt - 1);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw lastError;
}

export async function fetchPackage(packageId, regionCode, { fetchImpl = fetch } = {}) {
  const url = new URL("https://store.steampowered.com/api/packagedetails");
  url.searchParams.set("packageids", String(packageId));
  url.searchParams.set("cc", String(regionCode || "IN").toLowerCase());
  url.searchParams.set("l", "english");

  const response = await fetchWithRetry(
    url,
    {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    },
    { fetchImpl },
  );
  if (!response.ok) throw new Error(`Steam returned HTTP ${response.status}`);

  const payload = await response.json();
  const result = payload?.[String(packageId)];
  if (!result?.success || !result.data) {
    throw new Error(
      `Steam could not verify package ${packageId} (Steam returned success=false; the package may have been retired or replaced).`,
    );
  }

  const data = result.data;
  const price = data.price || data.price_overview || null;
  if (!price) throw new Error(`Steam has no public price for package ${packageId}.`);

  const currency = String(price.currency || "").toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error(`Steam returned an unrecognized currency for package ${packageId}; monitoring skipped it.`);
  }

  const finalMinor = Number(price.final);
  const initialMinor = Number(price.initial);
  if (!Number.isFinite(finalMinor) || finalMinor < 0) {
    throw new Error(`Steam returned an invalid current price for package ${packageId}.`);
  }

  const currentPrice = Math.round((finalMinor / 100) * 100) / 100;
  const initialPrice = Number.isFinite(initialMinor) && initialMinor >= finalMinor
    ? Math.round((initialMinor / 100) * 100) / 100
    : null;
  const discount = Number(price.discount_percent);
  const discountPercent = Number.isFinite(discount)
    ? Math.max(0, Math.min(100, Math.trunc(discount)))
    : initialPrice && initialPrice > currentPrice
      ? Math.round((1 - currentPrice / initialPrice) * 100)
      : 0;

  return {
    currentPrice,
    originalPrice: initialPrice && initialPrice > currentPrice ? initialPrice : null,
    discountPercent,
    currency,
    name: typeof data.name === "string" ? data.name : null,
  };
}

async function mapWithConcurrency(items, limit, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      try {
        results[index] = { item: items[index], ok: true, value: await callback(items[index]) };
      } catch (error) {
        results[index] = { item: items[index], ok: false, error };
      }
    }
  });
  await Promise.all(workers);
  return results;
}

async function resolveFirstPackageForApp(appId, regionCode, { fetchImpl = fetch } = {}) {
  const url = new URL("https://store.steampowered.com/api/appdetails");
  url.searchParams.set("appids", String(appId));
  url.searchParams.set("cc", String(regionCode || "IN").toLowerCase());
  url.searchParams.set("l", "english");
  const response = await fetchWithRetry(
    url,
    { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) },
    { fetchImpl },
  );
  if (!response.ok) return null;
  const payload = await response.json();
  const data = payload?.[String(appId)]?.data;
  if (!data) return null;
  for (const group of data.package_groups || []) {
    for (const sub of group.subs || []) {
      const pkgId = Number(sub.packageid);
      if (Number.isSafeInteger(pkgId) && pkgId > 0) {
        return pkgId;
      }
    }
  }
  return null;
}

export async function runSteamMonitor(supabase, { fetchImpl = fetch } = {}) {
  const { data: trackedGames, error: queryError } = await supabase
    .from("tracked_games")
    .select(`
      id, user_id, game_id, edition, steam_package_id, gmg_region_code,
      game:game_catalog ( id, title, steam_app_id ),
      alert_rules ( id, store, alert_type, is_enabled )
    `);

  if (queryError) throw queryError;

  const eligibleGames = (trackedGames || []).filter((game) =>
    (game.alert_rules || []).some(
      (rule) => rule.is_enabled && ["steam", "both"].includes(rule.store),
    ),
  );

  // Discover newly published Steam packages for upcoming/unlisted tracked games.
  for (const game of eligibleGames) {
    if (game.steam_package_id || !game.game?.steam_app_id) continue;
    const regionCode = String(game.gmg_region_code || "IN").toUpperCase();
    try {
      const discoveredPackageId = await resolveFirstPackageForApp(
        game.game.steam_app_id,
        regionCode,
        { fetchImpl },
      );
      if (discoveredPackageId) {
        await supabase
          .from("tracked_games")
          .update({ steam_package_id: discoveredPackageId })
          .eq("id", game.id);
        game.steam_package_id = discoveredPackageId;
      }
    } catch { /* retry on next scheduled check */ }
  }
  const packageMap = new Map();
  for (const game of eligibleGames) {
    const packageId = Number(game.steam_package_id);
    if (!Number.isSafeInteger(packageId) || packageId <= 0 || !game.game?.id) continue;
    const regionCode = String(game.gmg_region_code || "IN").toUpperCase();
    const key = `${game.game.id}:${packageId}:${regionCode}`;
    if (!packageMap.has(key)) packageMap.set(key, {
      key,
      gameId: game.game.id,
      gameTitle: game.game.title,
      steamAppId: game.game.steam_app_id,
      packageId,
      regionCode,
      edition: game.edition,
    });
  }

  const packages = [...packageMap.values()];
  const results = await mapWithConcurrency(packages, 4, async (item) => {
    const [price, expectedCurrency] = await Promise.all([
      fetchPackage(item.packageId, item.regionCode, { fetchImpl }),
      getExpectedRegionCurrency(supabase, item.regionCode),
    ]);
    assertRegionCurrency(item.regionCode, price.currency, expectedCurrency, "Steam");
    const productUrl = `https://store.steampowered.com/app/${item.steamAppId}/?packageid=${item.packageId}`;

    const { data: existing, error: existingError } = await supabase
      .from("store_products")
      .select("id,is_verified")
      .eq("store", "steam")
      .eq("game_id", item.gameId)
      .eq("steam_package_id", item.packageId)
      .eq("region_code", item.regionCode)
      .maybeSingle();
    if (existingError) throw existingError;
    const isFirstListing = !existing?.is_verified;

    const productPayload = {
      game_id: item.gameId,
      store: "steam",
      product_url: productUrl,
      product_title: price.name || item.gameTitle,
      edition: item.edition,
      steam_package_id: item.packageId,
      region_code: item.regionCode,
      currency: price.currency,
      is_verified: true,
      last_checked_at: new Date().toISOString(),
    };

    const { data: product, error: persistError } = existing?.id
      ? await supabase
          .from("store_products")
          .update(productPayload)
          .eq("id", existing.id)
          .select("id")
          .single()
      : await supabase
          .from("store_products")
          .insert(productPayload)
          .select("id")
          .single();
    if (persistError) throw persistError;

    const { data: recorded, error: recordError } = await supabase.rpc(
      "process_steam_price_snapshot",
      {
        p_store_product_id: product.id,
        p_price: price.currentPrice,
        p_original_price: price.originalPrice,
        p_discount_percent: price.discountPercent,
        p_is_first_listing: isFirstListing,
      },
    );
    if (recordError) throw recordError;

    return {
      packageId: item.packageId,
      game: item.gameTitle,
      edition: item.edition,
      region: item.regionCode,
      currency: price.currency,
      price: price.currentPrice,
      discountPercent: price.discountPercent,
      eventsCreated: Number(recorded?.eventsCreated || 0),
    };
  });

  // Monitor any active Epic Games Store tracked titles via CheapShark's Epic feed (storeID=25, USD).
  const epicEligible = (trackedGames || []).filter((game) =>
    (game.alert_rules || []).some((rule) => rule.is_enabled && rule.store === "epic") &&
    game.game?.id,
  );
  let epicEventsCreated = 0;
  for (const epicGame of epicEligible) {
    try {
      const regionCode = String(epicGame.gmg_region_code || "US").toUpperCase();
      const { data: epicProduct } = await supabase
        .from("store_products")
        .select("id, currency, is_verified, last_checked_at")
        .eq("store", "epic")
        .eq("game_id", epicGame.game.id)
        .eq("region_code", regionCode)
        .maybeSingle();
      if (!epicProduct?.id) continue;

      const csUrl = `https://www.cheapshark.com/api/1.0/deals?storeID=25&title=${encodeURIComponent(epicGame.edition || epicGame.game.title)}&pageSize=5`;
      const csRes = await fetchWithRetry(
        csUrl,
        { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) },
        { fetchImpl },
      );
      if (!csRes.ok) continue;
      const deals = await csRes.json();
      const match = (Array.isArray(deals) ? deals : []).find(
        (d) =>
          d?.title?.toLowerCase() === (epicGame.edition || "").toLowerCase() ||
          d?.title?.toLowerCase().includes((epicGame.game.title || "").toLowerCase()),
      ) || deals?.[0];
      if (!match) continue;

      const currentPrice = Number(match.salePrice);
      const normalPrice = Number(match.normalPrice);
      if (!Number.isFinite(currentPrice) || currentPrice < 0) continue;
      if (String(epicProduct.currency || "").toUpperCase() !== "USD") continue;

      const originalPrice = Number.isFinite(normalPrice) && normalPrice > currentPrice ? normalPrice : null;
      const discountPercent = Math.max(0, Math.min(100, Math.round(Number(match.savings) || 0)));

      await supabase
        .from("store_products")
        .update({ last_checked_at: new Date().toISOString(), is_verified: true })
        .eq("id", epicProduct.id);

      const { data: epicRecorded } = await supabase.rpc("process_epic_price_snapshot", {
        p_store_product_id: epicProduct.id,
        p_price: currentPrice,
        p_original_price: originalPrice,
        p_discount_percent: discountPercent,
        p_is_first_listing: !epicProduct.is_verified,
      });
      epicEventsCreated += Number(epicRecorded?.eventsCreated || 0);
    } catch { /* preserve other products if one Epic check fails */ }
  }

  // Monitor any active Xbox / Microsoft Store tracked titles via Microsoft Display Catalog (native regional currencies).
  const xboxEligible = (trackedGames || []).filter((game) =>
    (game.alert_rules || []).some((rule) => rule.is_enabled && rule.store === "xbox") &&
    game.game?.title,
  );
  let xboxEventsCreated = 0;
  for (const xboxGame of xboxEligible) {
    try {
      const regionCode = String(xboxGame.gmg_region_code || "IN").toUpperCase();
      const { data: xboxProduct } = await supabase
        .from("store_products")
        .select("id, currency, is_verified, product_url")
        .eq("store", "xbox")
        .eq("game_id", xboxGame.game.id)
        .eq("region_code", regionCode)
        .limit(1)
        .maybeSingle();
      if (!xboxProduct?.id) continue;

      const productIdMatch = String(xboxProduct.product_url || "").match(/\/([A-Z0-9]{12})(?:[/?#]|$)/i);
      const bigId = productIdMatch?.[1];
      if (!bigId) continue;

      const catalogUrl = `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${encodeURIComponent(bigId)}&market=${encodeURIComponent(regionCode)}&languages=en-${encodeURIComponent(regionCode)},en-US`;
      const xboxRes = await fetchImpl(catalogUrl, {
        headers: { "User-Agent": "GamePulse/1.0 (+https://gamepulse.adityasharma.site)" },
        signal: AbortSignal.timeout(8000),
      });
      if (!xboxRes.ok) continue;
      const xboxJson = await xboxRes.json().catch(() => null);
      const normalized = normalizeXboxProducts(xboxJson?.Products, regionCode)[0];
      if (!normalized || normalized.currentPrice === null) continue;
      if (String(xboxProduct.currency || "").toUpperCase() !== String(normalized.currency || "").toUpperCase()) {
        continue;
      }

      await supabase
        .from("store_products")
        .update({ last_checked_at: new Date().toISOString(), is_verified: true })
        .eq("id", xboxProduct.id);

      const { data: xboxRecorded } = await supabase.rpc("process_xbox_price_snapshot", {
        p_store_product_id: xboxProduct.id,
        p_price: normalized.currentPrice,
        p_original_price: normalized.originalPrice,
        p_discount_percent: normalized.discountPercent,
        p_is_first_listing: !xboxProduct.is_verified,
      });
      xboxEventsCreated += Number(xboxRecorded?.eventsCreated || 0);
    } catch { /* preserve other products if one Xbox check fails */ }
  }

  // Monitor any active PlayStation Store tracked titles via Chihiro search API (native regional currencies).
  const psEligible = (trackedGames || []).filter((game) =>
    (game.alert_rules || []).some((rule) => rule.is_enabled && rule.store === "ps") &&
    game.game?.title,
  );
  let psEventsCreated = 0;
  for (const psGame of psEligible) {
    try {
      const regionCode = String(psGame.gmg_region_code || "IN").toUpperCase();
      const { data: psProduct } = await supabase
        .from("store_products")
        .select("id, currency, is_verified, product_url")
        .eq("store", "ps")
        .eq("game_id", psGame.game.id)
        .eq("region_code", regionCode)
        .limit(1)
        .maybeSingle();
      if (!psProduct?.id) continue;

      const productIdMatch = String(psProduct.product_url || "").match(/\/product\/([A-Z0-9_-]+)/i);
      const targetId = productIdMatch?.[1] || "";
      const candidates = await searchPlayStationGames(psGame.game.title, regionCode);
      const normalized = (targetId && candidates.find((c) => c.id === targetId)) || candidates[0];
      if (!normalized || normalized.currentPrice === null) continue;
      if (String(psProduct.currency || "").toUpperCase() !== String(normalized.currency || "").toUpperCase()) {
        continue;
      }

      await supabase
        .from("store_products")
        .update({ last_checked_at: new Date().toISOString(), is_verified: true })
        .eq("id", psProduct.id);

      const { data: psRecorded } = await supabase.rpc("process_ps_price_snapshot", {
        p_store_product_id: psProduct.id,
        p_price: normalized.currentPrice,
        p_original_price: normalized.originalPrice,
        p_discount_percent: normalized.discountPercent,
        p_is_first_listing: !psProduct.is_verified,
      });
      psEventsCreated += Number(psRecorded?.eventsCreated || 0);
    } catch { /* preserve other products if one PlayStation check fails */ }
  }

  const successful = results.filter((result) => result?.ok);
  const failed = results.filter((result) => result && !result.ok);
  const eventsCreated =
    successful.reduce((sum, result) => sum + result.value.eventsCreated, 0) +
    epicEventsCreated +
    xboxEventsCreated +
    psEventsCreated;
  let emailDelivery;
  try {
    emailDelivery = await sendPendingAlertEmails(supabase);
  } catch (emailError) {
    console.error("Pending alert email delivery failed:", emailError.message);
    emailDelivery = { attempted: 0, sent: 0, failed: 1, skipped: false };
  }

  if (failed.length) {
    console.error("Some Steam packages could not be checked:", failed.map((result) => result.error?.message));
  }

  return {
    status: failed.length ? 502 : 200,
    body: {
      success: failed.length === 0,
      checkedAt: new Date().toISOString(),
      eligibleTrackedEditions: eligibleGames.length,
      packagesChecked: successful.length,
      packagesFailed: failed.length,
      alertEventsCreated: eventsCreated,
      emailDelivery,
      skippedWithoutPackageId: (trackedGames || []).filter((game) => !game.steam_package_id).length,
      results: successful.map((result) => result.value),
      failures: failed.map((result) => ({
        packageId: result.item?.packageId ?? null,
        game: result.item?.gameTitle ?? null,
        edition: result.item?.edition ?? null,
        region: result.item?.regionCode ?? null,
        message: result.error?.message || "Unknown package error",
      })),
    },
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", jsonHeaders["Cache-Control"]);

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  if (!isAuthorized(req, process.env.GAMEPULSE_CRON_SECRET)) {
    return res.status(401).json({ error: "Unauthorized." });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Steam monitor is missing server-side Supabase environment variables.");
    return res.status(500).json({ error: "Monitoring is not configured on the server." });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    if (req.query?.digest === "1") {
      const digest = await sendWeeklyDealDigests(supabase, { force: true });
      return res.status(200).json({ ok: true, digest });
    }
    const { status, body } = await runSteamMonitor(supabase);
    let digest = null;
    if (new Date().getUTCDay() === 0) {
      digest = await sendWeeklyDealDigests(supabase).catch((err) => ({
        error: err instanceof Error ? err.message : "Weekly digest failed.",
      }));
    }
    return res.status(status).json(digest ? { ...body, digest } : body);
  } catch (error) {
    console.error("Steam monitor failed:", error);
    return res.status(500).json({ error: "Steam monitoring failed. Check server logs for details." });
  }
}

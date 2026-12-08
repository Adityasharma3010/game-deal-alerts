import { supabase } from "../lib/supabase";
import { getRegion } from "./regions";

export async function searchSteamGames(query) {
  const response = await fetch(
    `/api/steam-search?q=${encodeURIComponent(query.trim())}`,
  );

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Steam search failed.");
  }

  return payload.games ?? [];
}

export async function getSteamGameDetails(steamAppId) {
  const response = await fetch(
    `/api/steam-details?appid=${encodeURIComponent(steamAppId)}`,
  );

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Unable to verify this Steam game.");
  }

  return payload;
}

export async function saveTrackedGame({
  steamAppId, title, coverImageUrl, edition, steamPackageId, alerts,
  alertType, targetPrice, minimumDiscount, storeSelection = "steam",
  gmgProductUrl = "", regionCode = "IN",
}) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) throw new Error("Your session has expired. Please sign in again.");

  const normalizedAlerts = alerts?.length ? alerts : [{ type: alertType, targetPrice, minimumDiscount }];
  const wantsSteam = storeSelection === "steam" || storeSelection === "both";
  const wantsGmg = storeSelection === "gmg" || storeSelection === "both";
  if (wantsSteam && !(Number(steamPackageId) > 0)) {
    throw new Error("Steam has not provided a verified package for this edition. Choose GMG only or select another edition.");
  }
  if (wantsGmg) {
    let parsed;
    try { parsed = new URL(gmgProductUrl); } catch { throw new Error("Enter the exact Green Man Gaming product URL."); }
    if (parsed.protocol !== "https:" || !/(^|\.)greenmangaming\.com$/i.test(parsed.hostname)) {
      throw new Error("GMG URLs must use the official https://www.greenmangaming.com domain.");
    }
    if (!/^[A-Z]{2}$/.test(String(regionCode || "").toUpperCase())) {
      throw new Error("Choose a valid two-letter region code.");
    }
  }

  const { data, error } = await supabase.rpc("track_game_with_store_rules", {
    p_steam_app_id: steamAppId,
    p_title: title,
    p_cover_image_url: coverImageUrl,
    p_edition: edition,
    p_steam_package_id: Number(steamPackageId) > 0 ? Number(steamPackageId) : null,
    p_store_selection: storeSelection,
    p_gmg_product_url: wantsGmg ? gmgProductUrl.trim() : null,
    p_region_code: String(regionCode || "IN").toUpperCase(),
    p_alerts: normalizedAlerts.map((alert) => ({
      type: alert.type,
      target_price: alert.type === "target_price" ? Number(alert.targetPrice) : null,
      minimum_discount: alert.type === "minimum_discount" ? Number(alert.minimumDiscount) : null,
    })),
  });
  if (error) throw error;
  return data;
}

export async function updateTrackedGameRules(trackedGameId, rulesByStore) {
  const [{ data: existing, error: readError }, { data: trackedGame, error: gameReadError }] = await Promise.all([
    supabase.from("alert_rules").select("id, alert_type, store").eq("tracked_game_id", trackedGameId),
    supabase.from("tracked_games").select("gmg_region_code").eq("id", trackedGameId).single(),
  ]);
  if (readError) throw readError;
  if (gameReadError) throw gameReadError;

  const ruleCurrency = getRegion(trackedGame.gmg_region_code)?.currency;
  if (!ruleCurrency) throw new Error("This game's region has no configured currency. Update its region before editing price alerts.");

  const expandStore = (store) => store === "both" ? ["steam", "gmg"] : [store];
  const stores = [...new Set((existing ?? []).flatMap((rule) => expandStore(rule.store)).filter((store) => ["steam", "gmg"].includes(store)))];
  if (!stores.length) throw new Error("No monitored stores were found for this game.");

  for (const store of stores) {
    const desiredRules = Array.isArray(rulesByStore?.[store]) ? rulesByStore[store] : [];
    const existingForStore = (existing ?? []).filter((rule) => expandStore(rule.store).includes(store));
    const desiredTypes = new Set(desiredRules.map((rule) => rule.type));

    for (const current of existingForStore) {
      // A legacy "both" row is replaced with independent per-store rows.
      if (current.store === "both" || !desiredTypes.has(current.alert_type)) {
        const { error } = await supabase.from("alert_rules").delete().eq("id", current.id);
        if (error) throw error;
      }
    }

    for (const rule of desiredRules) {
      const payload = {
        tracked_game_id: trackedGameId,
        store,
        alert_type: rule.type,
        target_price: rule.type === "target_price" ? Number(rule.targetPrice) : null,
        minimum_discount: rule.type === "minimum_discount" ? Number(rule.minimumDiscount) : null,
        currency: ruleCurrency,
        is_enabled: true,
        notify_on_first_listing: rule.type === "first_listing",
      };
      const current = existingForStore.find((item) => item.store === store && item.alert_type === rule.type);
      const result = current
        ? await supabase.from("alert_rules").update(payload).eq("id", current.id)
        : await supabase.from("alert_rules").insert(payload);
      if (result.error) throw result.error;
    }
  }
}

export async function removeTrackedGame(trackedGameId) {
  const { error } = await supabase.from("tracked_games").delete().eq("id", trackedGameId);
  if (error) throw error;
}

export async function getMyTrackedGames() {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError) throw userError;

  if (!user) {
    throw new Error("You must be signed in to view tracked games.");
  }

  const { data, error } = await supabase
    .from("tracked_games")
    .select(
      `
      id,
      user_id,
      game_id,
      edition,
      steam_package_id,
      gmg_region_code,
      created_at,
      game:game_catalog (
        id,
        title,
        cover_image_url,
        steam_app_id
      ),
      alert_rules (
        id,
        store,
        alert_type,
        target_price,
        minimum_discount,
        currency,
        is_enabled,
        notify_on_first_listing
      )
    `,
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return (data ?? []).map((trackedGame) => ({
    id: trackedGame.id,
    gameId: trackedGame.game_id,
    title: trackedGame.game?.title ?? "Unknown game",
    edition: trackedGame.edition,
    steamPackageId: trackedGame.steam_package_id ?? null,
    gmgRegionCode: trackedGame.gmg_region_code ?? "IN",
    coverImageUrl: trackedGame.game?.cover_image_url ?? null,
    steamAppId: trackedGame.game?.steam_app_id ?? null,
    createdAt: trackedGame.created_at,
    rules: (trackedGame.alert_rules ?? []).map((rule) => ({
      id: rule.id,
      store: rule.store,
      type: rule.alert_type,
      targetPrice: rule.target_price,
      minimumDiscount: rule.minimum_discount,
      currency: rule.currency,
      enabled: rule.is_enabled,
      notifyOnFirstListing: rule.notify_on_first_listing,
    })),
  }));
}

export function formatStores(rules = []) {
  const stores = [
    ...new Set(
      rules
        .filter((rule) => rule.enabled)
        .flatMap((rule) => {
          if (rule.store === "both") return ["Steam", "GMG"];
          if (rule.store === "steam") return ["Steam"];
          if (rule.store === "gmg") return ["GMG"];
          return [];
        }),
    ),
  ];

  return stores.length ? stores.join(" + ") : "No active stores";
}

export function formatAlertThreshold(rules = []) {
  const activeRules = rules.filter((rule) => rule.enabled);

  if (!activeRules.length) return "No active alerts";

  return [
    ...new Set(
      activeRules.map((rule) => {
        if (rule.type === "target_price") {
          return `≤ ${new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: rule.currency || "INR",
            maximumFractionDigits: 2,
          }).format(Number(rule.targetPrice))}`;
        }

        if (rule.type === "minimum_discount") {
          return `≥ ${Number(rule.minimumDiscount)}% off`;
        }

        if (rule.type === "first_listing") return "First listing";

        return "Custom alert";
      }),
    ),
  ].join(", ");
}

export function formatAlertStatus(rules = []) {
  if (!rules.length) return "No alerts configured";

  const activeCount = rules.filter((rule) => rule.enabled).length;

  if (activeCount === 0) return "Paused";
  if (activeCount === rules.length) return "Active";

  return "Partially active";
}

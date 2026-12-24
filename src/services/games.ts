import { supabase } from "../lib/supabase";
import type {
  AlertRuleInput,
  AlertType,
  LegacyStoreId,
  RulesByStore,
  StoreId,
  TrackedAlertRule,
  TrackedGame,
} from "../types/domain";
import { getPsnRequestHeaders, getPsPlusPreference } from "./psnSession";
import { getRegion } from "./regions";

interface SaveStoreGameInput {
  title: string;
  coverImageUrl?: string | null;
  edition?: string;
  regionCode?: string;
  currency?: string;
  alerts: AlertRuleInput[];
}

interface RawStoreProduct {
  store: string;
  product_url: string | null;
  edition: string | null;
  region_code: string | null;
}

interface RawAlertRule {
  id: string;
  store: LegacyStoreId;
  alert_type: AlertType;
  target_price: number | null;
  minimum_discount: number | null;
  currency: string | null;
  is_enabled: boolean;
  notify_on_first_listing: boolean;
}

interface RawTrackedGame {
  id: string;
  user_id: string;
  game_id: string;
  edition: string;
  steam_package_id: number | null;
  gmg_region_code: string | null;
  wishlist_id: string | null;
  created_at: string;
  updated_at: string | null;
  game: {
    id: string;
    title: string | null;
    cover_image_url: string | null;
    steam_app_id: number | null;
    store_products?: RawStoreProduct[] | null;
  } | null;
  alert_rules?: RawAlertRule[] | null;
}

function mapAlertsForRpc(alerts: AlertRuleInput[]) {
  return alerts.map((alert) => ({
    type: alert.type,
    target_price: alert.type === "target_price" ? Number(alert.targetPrice) : null,
    minimum_discount:
      alert.type === "minimum_discount" || alert.type === "smaller_deal"
        ? Number(alert.minimumDiscount)
        : null,
  }));
}

export async function searchSteamGames(query: string) {
  const response = await fetch(
    `/api/steam-search?q=${encodeURIComponent(query.trim())}`,
  );

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Steam search failed.");
  }

  return payload.games ?? [];
}

export async function searchEpicGames(query: string, regionCode = "IN") {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const response = await fetch(
    `/api/epic-search?q=${encodeURIComponent(query.trim())}&cc=${encodeURIComponent(cc)}`,
  );

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Epic Games Store search failed.");
  }

  return {
    regionCode: payload.regionCode || "US",
    games: payload.games ?? [],
  };
}

export async function saveEpicTrackedGame({
  title,
  coverImageUrl,
  edition,
  epicProductUrl,
  regionCode = "US",
  currency = "USD",
  alerts,
}: SaveStoreGameInput & { epicProductUrl: string }) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) throw new Error("Your session has expired. Please sign in again.");

  const { data, error } = await supabase.rpc("track_epic_game_with_rules", {
    p_title: title,
    p_cover_image_url: coverImageUrl || null,
    p_edition: edition || title,
    p_epic_product_url: epicProductUrl,
    p_region_code: String(regionCode || "US").toUpperCase(),
    p_currency: String(currency || "USD").toUpperCase(),
    p_alerts: mapAlertsForRpc(alerts),
  });
  if (error) throw error;
  return data;
}

export async function searchXboxGames(query: string, regionCode = "IN") {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const response = await fetch(
    `/api/xbox-search?q=${encodeURIComponent(query.trim())}&cc=${encodeURIComponent(cc)}`,
  );

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Xbox Store search failed.");
  }

  return {
    regionCode: payload.regionCode || cc,
    games: payload.games ?? [],
  };
}

export async function saveXboxTrackedGame({
  title,
  coverImageUrl,
  edition,
  xboxProductUrl,
  regionCode = "IN",
  currency = "INR",
  alerts,
}: SaveStoreGameInput & { xboxProductUrl: string }) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) throw new Error("Your session has expired. Please sign in again.");

  const { data, error } = await supabase.rpc("track_xbox_game_with_rules", {
    p_title: title,
    p_cover_image_url: coverImageUrl || null,
    p_edition: edition || title,
    p_xbox_product_url: xboxProductUrl,
    p_region_code: String(regionCode || "IN").toUpperCase(),
    p_currency: String(currency || "INR").toUpperCase(),
    p_alerts: mapAlertsForRpc(alerts),
  });
  if (error) throw error;
  return data;
}

export async function searchPlayStationGames(query: string, regionCode = "IN") {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const psPlus = getPsPlusPreference() ? "&psPlus=1" : "";
  const response = await fetch(
    `/api/xbox-search?store=ps&q=${encodeURIComponent(query.trim())}&cc=${encodeURIComponent(cc)}${psPlus}`,
    { headers: getPsnRequestHeaders() },
  );

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "PlayStation Store search failed.");
  }

  return {
    regionCode: payload.regionCode || cc,
    personalized: Boolean(payload.personalized),
    games: payload.games ?? [],
  };
}

export async function savePlayStationTrackedGame({
  title,
  coverImageUrl,
  edition,
  psProductUrl,
  regionCode = "IN",
  currency = "INR",
  alerts,
}: SaveStoreGameInput & { psProductUrl: string }) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) throw new Error("Your session has expired. Please sign in again.");

  const { data, error } = await supabase.rpc("track_ps_game_with_rules", {
    p_title: title,
    p_cover_image_url: coverImageUrl || null,
    p_edition: edition || title,
    p_ps_product_url: psProductUrl,
    p_region_code: String(regionCode || "IN").toUpperCase(),
    p_currency: String(currency || "INR").toUpperCase(),
    p_alerts: mapAlertsForRpc(alerts),
  });
  if (error) throw error;
  return data;
}

export async function getSteamGameDetails(steamAppId: number | string, regionCode = "IN") {
  const cc = String(regionCode || "IN").trim().toUpperCase();
  const response = await fetch(
    `/api/steam-details?appid=${encodeURIComponent(steamAppId)}&cc=${encodeURIComponent(cc)}`,
  );

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Unable to verify this Steam game.");
  }

  return payload;
}

export async function saveTrackedGame({
  steamAppId,
  title,
  coverImageUrl,
  edition,
  steamPackageId,
  alerts,
  alertType,
  targetPrice,
  minimumDiscount,
  regionCode = "IN",
}: {
  steamAppId: number | string;
  title: string;
  coverImageUrl?: string | null;
  edition?: string;
  steamPackageId?: number | string | null;
  alerts?: AlertRuleInput[];
  alertType?: AlertType;
  targetPrice?: number | string | null;
  minimumDiscount?: number | string | null;
  regionCode?: string;
}) {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) throw new Error("Your session has expired. Please sign in again.");

  const normalizedAlerts: AlertRuleInput[] = alerts?.length
    ? alerts
    : alertType
      ? [{ type: alertType, targetPrice, minimumDiscount }]
      : [];
  const hasPackage = steamPackageId !== null && steamPackageId !== undefined && steamPackageId !== "";
  if (hasPackage && !(Number(steamPackageId) > 0)) {
    throw new Error("Steam has not provided a valid package ID for this edition.");
  }
  if (!/^[A-Z]{2}$/.test(String(regionCode || "").toUpperCase())) {
    throw new Error("Choose a valid two-letter region code.");
  }

  const { data, error } = await supabase.rpc("track_game_with_store_rules", {
    p_steam_app_id: steamAppId,
    p_title: title,
    p_cover_image_url: coverImageUrl,
    p_edition: edition,
    p_steam_package_id: hasPackage ? Number(steamPackageId) : null,
    p_store_selection: "steam",
    p_gmg_product_url: null,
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

export async function updateTrackedGameRules(
  trackedGameId: string,
  rulesByStore: RulesByStore,
  epicProductUrl: string | null = null,
): Promise<void> {
  const [{ data: existing, error: readError }, { data: trackedGame, error: gameReadError }] = await Promise.all([
    supabase.from("alert_rules").select("id, alert_type, store").eq("tracked_game_id", trackedGameId),
    supabase.from("tracked_games").select("gmg_region_code").eq("id", trackedGameId).single(),
  ]);
  if (readError) throw readError;
  if (gameReadError) throw gameReadError;

  const steamCurrency = getRegion(trackedGame.gmg_region_code)?.currency;
  if (!steamCurrency) throw new Error("This game's region has no configured currency. Update its region before editing price alerts.");

  const stores: StoreId[] = ["steam", "epic", "xbox", "ps"];

  if (Array.isArray(rulesByStore?.epic) && rulesByStore.epic.length > 0) {
    const { error: epicEnsureErr } = await supabase.rpc("ensure_epic_store_product", {
      p_tracked_game_id: trackedGameId,
      p_epic_product_url: epicProductUrl || null,
      p_currency: "USD",
    });
    if (epicEnsureErr) throw epicEnsureErr;
  }

  if (Array.isArray(rulesByStore?.xbox) && rulesByStore.xbox.length > 0) {
    const { error: xboxEnsureErr } = await supabase.rpc("ensure_xbox_store_product", {
      p_tracked_game_id: trackedGameId,
      p_xbox_product_url: null,
      p_region_code: trackedGame.gmg_region_code || "IN",
      p_currency: steamCurrency,
    });
    if (xboxEnsureErr) throw xboxEnsureErr;
  }

  if (Array.isArray(rulesByStore?.ps) && rulesByStore.ps.length > 0) {
    const { error: psEnsureErr } = await supabase.rpc("ensure_ps_store_product", {
      p_tracked_game_id: trackedGameId,
      p_ps_product_url: null,
      p_region_code: trackedGame.gmg_region_code || "IN",
      p_currency: steamCurrency,
    });
    if (psEnsureErr) throw psEnsureErr;
  }

  for (const store of stores) {
    const desiredRules = Array.isArray(rulesByStore?.[store]) ? rulesByStore[store]! : [];
    const existingForStore = (existing ?? []).filter((rule) => rule.store === store || rule.store === "both");
    const desiredTypes = new Set(desiredRules.map((rule) => rule.type));
    const storeCurrency = store === "epic" ? "USD" : steamCurrency;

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
        minimum_discount:
          rule.type === "minimum_discount" || rule.type === "smaller_deal"
            ? Number(rule.minimumDiscount)
            : null,
        currency: storeCurrency,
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

export async function removeTrackedGame(trackedGameId: string): Promise<void> {
  const { error } = await supabase.from("tracked_games").delete().eq("id", trackedGameId);
  if (error) throw error;
}

export async function setTrackedGamePaused(trackedGameId: string, paused: boolean): Promise<void> {
  const { error } = await supabase
    .from("alert_rules")
    .update({ is_enabled: !paused })
    .eq("tracked_game_id", trackedGameId);
  if (error) throw error;
}

export async function getMyTrackedGames(): Promise<TrackedGame[]> {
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
      wishlist_id,
      created_at,
      updated_at,
      game:game_catalog (
        id,
        title,
        cover_image_url,
        steam_app_id,
        store_products (
          store,
          product_url,
          edition,
          region_code
        )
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
    .order("updated_at", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw error;

  return ((data ?? []) as unknown as RawTrackedGame[]).map((trackedGame) => {
    const products = Array.isArray(trackedGame.game?.store_products)
      ? trackedGame.game.store_products
      : [];
    const region = String(trackedGame.gmg_region_code || "IN").toUpperCase();
    const editionLower = String(trackedGame.edition || "").toLowerCase();
    const findUrl = (store: StoreId): string => {
      const exact = products.find(
        (p) =>
          p.store === store &&
          String(p.region_code || "").toUpperCase() === region &&
          String(p.edition || "").toLowerCase() === editionLower &&
          p.product_url,
      );
      if (exact?.product_url) return exact.product_url;
      const sameRegion = products.find(
        (p) => p.store === store && String(p.region_code || "").toUpperCase() === region && p.product_url,
      );
      return sameRegion?.product_url || products.find((p) => p.store === store && p.product_url)?.product_url || "";
    };
    return {
      id: trackedGame.id,
      gameId: trackedGame.game_id,
      title: trackedGame.game?.title ?? "Unknown game",
      edition: trackedGame.edition,
      steamPackageId: trackedGame.steam_package_id ?? null,
      gmgRegionCode: trackedGame.gmg_region_code ?? "IN",
      wishlistId: trackedGame.wishlist_id ?? null,
      coverImageUrl: trackedGame.game?.cover_image_url ?? null,
      steamAppId: trackedGame.game?.steam_app_id ?? null,
      createdAt: trackedGame.created_at,
      updatedAt: trackedGame.updated_at || trackedGame.created_at,
      storeUrls: {
        steam: findUrl("steam"),
        epic: findUrl("epic"),
        xbox: findUrl("xbox"),
        ps: findUrl("ps"),
      },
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
    };
  });
}

export function formatStores(rules: TrackedAlertRule[] = []): string {
  const stores = [
    ...new Set(
      rules
        .filter((rule) => rule.enabled)
        .flatMap((rule) => {
          if (rule.store === "epic") return ["Epic Games"];
          if (rule.store === "xbox") return ["Xbox Store"];
          if (rule.store === "ps") return ["PlayStation Store"];
          if (rule.store === "both" || rule.store === "steam") return ["Steam"];
          return [];
        }),
    ),
  ];

  return stores.length ? stores.join(" + ") : "Steam";
}

export function formatAlertThreshold(rules: TrackedAlertRule[] = []): string {
  const byType = new Map<AlertType, TrackedAlertRule>();
  for (const rule of rules) {
    if (!rule.enabled) continue;
    const existing = byType.get(rule.type);
    if (!existing || (existing.store === "gmg" && rule.store !== "gmg")) {
      byType.set(rule.type, rule);
    }
  }
  const activeRules = [...byType.values()];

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

        if (rule.type === "smaller_deal") {
          return `Early ≥ ${Number(rule.minimumDiscount)}% off`;
        }

        if (rule.type === "first_listing") return "First listing";

        return "Custom alert";
      }),
    ),
  ].join(", ");
}

export function formatAlertStatus(rules: TrackedAlertRule[] = []): string {
  if (!rules.length) return "No alerts configured";

  const activeCount = rules.filter((rule) => rule.enabled).length;

  if (activeCount === 0) return "Paused";
  if (activeCount === rules.length) return "Active";

  return "Partially active";
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import {
  AnimatedPrice,
  BlindsButton,
  CountUpNumber,
  TiltCard,
  TypewriterText,
} from "../components/MotionPrimitives";
import GamePagination from "../components/GamePagination";
import GamePulseLogo from "../components/GamePulseLogo";
import HudSkeleton from "../components/HudSkeleton";
import { useLanguage } from "../context/LanguageContext";
import { localizeCurrency, localizeGameTitle } from "../i18n/translations";
import { getPsnRequestHeaders, getPsPlusPreference } from "../services/psnSession";
import {
  formatAlertStatus,
  formatAlertThreshold,
  getMyTrackedGames,
} from "../services/games";
import { formatMoney, formatShortDate, getMyPriceHistory } from "../services/stores";
import { getMyRegionalPreference } from "../services/regions";
import type { TrackedGame } from "../types/domain";

interface PriceHistoryRow {
  id: string;
  price: number;
  original_price: number | null;
  discount_percent: number | null;
  currency: string;
  recorded_at: string;
  store_product?: {
    id?: string;
    store?: string;
    region_code?: string | null;
    steam_package_id?: number | null;
    product_title?: string | null;
    edition?: string | null;
    game?: { id?: string; title?: string | null; cover_image_url?: string | null } | null;
  } | null;
}

interface EpicFreeItem {
  id: string;
  title: string;
  storeUrl?: string;
  coverImageUrl?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  originalPrice?: number | null;
  currency?: string;
}

interface CompareStoreOffer {
  id: string | number;
  title: string;
  storeUrl?: string;
  currentPrice?: number | null;
  discountPercent?: number | null;
  currency?: string;
}

interface CompareSteamEdition {
  id: string;
  label: string;
  currentPrice?: number | null;
  currency?: string;
}

interface CompareResult {
  query: string;
  steamError: string | null;
  epicError: string | null;
  xboxError: string | null;
  psError: string | null;
  steam: {
    title: string;
    coverImageUrl?: string | null;
    regionCode: string;
    currency: string;
    editions: CompareSteamEdition[];
    storeUrl?: string;
  } | null;
  epic: { regionCode: string; games: CompareStoreOffer[] };
  xbox: { regionCode: string; games: CompareStoreOffer[] };
  ps: { regionCode: string; personalized: boolean; games: CompareStoreOffer[] };
}

const OVERVIEW_PAGE_SIZE = 6;

export default function Overview() {
  const { t, lang } = useLanguage();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [trackedGames, setTrackedGames] = useState<TrackedGame[]>([]);
  const [history, setHistory] = useState<PriceHistoryRow[]>([]);
  const [epicDeals, setEpicDeals] = useState<{ currentFree: EpicFreeItem[]; upcomingFree: EpicFreeItem[] }>({
    currentFree: [],
    upcomingFree: [],
  });
  const [userRegion, setUserRegion] = useState("IN");
  const [compareQuery, setCompareQuery] = useState("");
  const [comparing, setComparing] = useState(false);
  const [compareResult, setCompareResult] = useState<CompareResult | null>(null);
  const [compareError, setCompareError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    Promise.all([
      getMyTrackedGames().catch(() => [] as TrackedGame[]),
      getMyPriceHistory(100).catch(() => [] as PriceHistoryRow[]),
      getMyRegionalPreference()
        .then((pref) => {
          const cc = pref?.regionCode || "IN";
          if (active) setUserRegion(cc);
          return fetch(`/api/epic-free-games?cc=${encodeURIComponent(cc)}`);
        })
        .then((res) => (res.ok ? res.json() : { currentFree: [], upcomingFree: [] }))
        .catch(() => ({ currentFree: [], upcomingFree: [] })),
    ])
      .then(([gamesRows, historyRows, epicPayload]) => {
        if (!active) return;
        setTrackedGames(gamesRows);
        setHistory(historyRows as unknown as PriceHistoryRow[]);
        setEpicDeals({
          currentFree: (epicPayload?.currentFree || []) as EpicFreeItem[],
          upcomingFree: (epicPayload?.upcomingFree || []) as EpicFreeItem[],
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function handleCompareStores(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = compareQuery.trim();
    if (q.length < 2) {
      setCompareError("Enter at least 2 characters to compare stores.");
      return;
    }
    setComparing(true);
    setCompareError("");
    try {
      const [steamRes, epicRes, xboxRes, psRes] = await Promise.all([
        fetch(`/api/steam-search?q=${encodeURIComponent(q)}`),
        fetch(`/api/epic-search?q=${encodeURIComponent(q)}&cc=${encodeURIComponent(userRegion)}`),
        fetch(`/api/xbox-search?q=${encodeURIComponent(q)}&cc=${encodeURIComponent(userRegion)}`),
        fetch(`/api/xbox-search?store=ps&q=${encodeURIComponent(q)}&cc=${encodeURIComponent(userRegion)}${getPsPlusPreference() ? "&psPlus=1" : ""}`, {
          headers: getPsnRequestHeaders(),
        }),
      ]);
      const steamSearchRes = await steamRes.json().catch(() => ({}));
      const epicSearchRes = await epicRes.json().catch(() => ({}));
      const xboxSearchRes = await xboxRes.json().catch(() => ({}));
      const psSearchRes = await psRes.json().catch(() => ({}));

      if (!steamRes.ok && !epicRes.ok && !xboxRes.ok && !psRes.ok) {
        throw new Error(steamSearchRes?.error || epicSearchRes?.error || xboxSearchRes?.error || psSearchRes?.error || "Storefront search timed out.");
      }

      const steamCandidates = (steamSearchRes?.games || []).slice(0, 3);
      let steamDetails: {
        game?: { title?: string; coverImageUrl?: string };
        regionCode?: string;
        currency?: string;
        editions?: CompareSteamEdition[];
      } | null = null;
      let matchedSteam: { steamAppId?: string | number; title?: string; coverImageUrl?: string; storeUrl?: string } | null = null;
      for (const candidate of steamCandidates) {
        if (!candidate?.steamAppId) continue;
        const detRes = await fetch(
          `/api/steam-details?appid=${encodeURIComponent(candidate.steamAppId)}&cc=${encodeURIComponent(userRegion)}`,
        ).catch(() => null);
        if (detRes?.ok) {
          steamDetails = await detRes.json().catch(() => null);
          matchedSteam = candidate;
          break;
        }
      }

      setCompareResult({
        query: q,
        steamError: !steamRes.ok ? steamSearchRes?.error || "Steam search timed out." : null,
        epicError: !epicRes.ok ? epicSearchRes?.error || "Epic search timed out." : null,
        xboxError: !xboxRes.ok ? xboxSearchRes?.error || "Xbox search timed out." : null,
        psError: !psRes.ok ? psSearchRes?.error || "PlayStation search timed out." : null,
        steam: steamDetails && matchedSteam
          ? {
              title: steamDetails.game?.title || matchedSteam.title || "",
              coverImageUrl: steamDetails.game?.coverImageUrl || matchedSteam.coverImageUrl,
              regionCode: steamDetails.regionCode || userRegion,
              currency: steamDetails.currency || "INR",
              editions: (steamDetails.editions || []).slice(0, 3),
              storeUrl: matchedSteam.storeUrl,
            }
          : null,
        epic: {
          regionCode: epicSearchRes?.regionCode || "US",
          games: (epicSearchRes?.games || []).slice(0, 3),
        },
        xbox: {
          regionCode: xboxSearchRes?.regionCode || userRegion,
          games: (xboxSearchRes?.games || []).slice(0, 3),
        },
        ps: {
          regionCode: psSearchRes?.regionCode || userRegion,
          personalized: Boolean(psSearchRes?.personalized),
          games: (psSearchRes?.games || []).slice(0, 3),
        },
      });
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : "Unable to compare storefronts right now.");
    } finally {
      setComparing(false);
    }
  }

  const latestByProductKey = useMemo(() => {
    const map = new Map<string, PriceHistoryRow>();
    for (const row of history) {
      const sp = row.store_product;
      if (!sp?.game?.id) continue;
      const key = `${sp.game.id}:${sp.steam_package_id || ""}:${String(sp.region_code || "IN").toUpperCase()}`;
      if (!map.has(key)) map.set(key, row);
    }
    return map;
  }, [history]);

  const liveDealsFeed = useMemo(() => {
    const seen = new Set<string>();
    const list: PriceHistoryRow[] = [];
    for (const row of history) {
      const sp = row.store_product;
      if (!sp?.id || seen.has(sp.id) || Number(row.discount_percent) <= 0) continue;
      seen.add(sp.id);
      list.push(row);
      if (list.length >= 3) break;
    }
    return list;
  }, [history]);

  const activeRulesCount = useMemo(
    () => trackedGames.reduce((sum, g) => sum + g.rules.filter((r) => r.enabled).length, 0),
    [trackedGames],
  );

  const personalStats = useMemo(() => {
    let steamOnly = 0;
    let epicOnly = 0;
    let xboxOnly = 0;
    let psOnly = 0;
    let multiStore = 0;
    let totalRules = 0;
    const regionSet = new Set<string>();

    for (const g of trackedGames) {
      const hasSteam = g.rules.some((r) => r.store === "steam" || r.store === "both");
      const hasEpic = g.rules.some((r) => r.store === "epic");
      const hasXbox = g.rules.some((r) => r.store === "xbox");
      const hasPs = g.rules.some((r) => r.store === "ps");
      const count = (hasSteam ? 1 : 0) + (hasEpic ? 1 : 0) + (hasXbox ? 1 : 0) + (hasPs ? 1 : 0);
      if (count >= 2) multiStore += 1;
      else if (hasEpic) epicOnly += 1;
      else if (hasXbox) xboxOnly += 1;
      else if (hasPs) psOnly += 1;
      else steamOnly += 1;
      totalRules += g.rules.length;
      regionSet.add(String(g.gmgRegionCode || "IN").toUpperCase());
    }

    const onSaleIds = new Set<string>();
    let bestDiscount = 0;
    for (const row of history) {
      const disc = Number(row.discount_percent) || 0;
      const spId = row.store_product?.id;
      if (disc > 0 && spId) {
        onSaleIds.add(spId);
        if (disc > bestDiscount) bestDiscount = disc;
      }
    }

    return {
      steamOnly,
      epicOnly,
      xboxOnly,
      psOnly,
      multiStore,
      totalRules,
      onSaleCount: onSaleIds.size,
      bestDiscount,
      regions: [...regionSet],
    };
  }, [trackedGames, history]);

  useLayoutEffect(() => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return undefined;

    const ctx = gsap.context(() => {
      gsap.to(".ov-radar-sweep", {
        rotation: 360,
        transformOrigin: "50% 50%",
        duration: 4.5,
        repeat: -1,
        ease: "none",
      });
      gsap.to(".ov-radar-ring", {
        scale: 1.38,
        opacity: 0,
        transformOrigin: "50% 50%",
        duration: 2,
        repeat: -1,
        ease: "power2.out",
      });

      const tl = gsap.timeline({ defaults: { ease: "power4.out" } });
      tl.from(".ov-bento-left", { x: -24, rotateY: 8, autoAlpha: 0, duration: 0.6, clearProps: "transform,opacity,visibility" })
        .from(".ov-bento-right", { x: 24, rotateY: -8, autoAlpha: 0, duration: 0.6, clearProps: "transform,opacity,visibility" }, "-=0.45")
        .from(".ov-strip", { y: 18, autoAlpha: 0, duration: 0.45, stagger: 0.06, clearProps: "transform,opacity,visibility" }, "-=0.25");
    }, pageRef);

    return () => ctx.revert();
  }, []);

  const totalPages = Math.max(1, Math.ceil(trackedGames.length / OVERVIEW_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleGames = trackedGames.slice((safePage - 1) * OVERVIEW_PAGE_SIZE, safePage * OVERVIEW_PAGE_SIZE);

  return (
    <div ref={pageRef} className="mx-auto max-w-[1520px] space-y-8 p-5 sm:p-8">
      {/* ASYMMETRIC BENTO COMMAND CENTER */}
      <section className="grid gap-5 lg:grid-cols-12">
        {/* LEFT 7 COLS: LIVE RADAR CONSOLE */}
        <TiltCard
          maxTilt={2}
          style={{ clipPath: "polygon(0 0, calc(100% - 26px) 0, 100% 26px, 100% 100%, 0 100%)" }}
          className="ov-bento-left relative flex min-w-0 flex-col justify-between overflow-hidden rounded-3xl border border-[var(--gp-border-strong)] bg-[var(--gp-surface)] p-5 sm:p-8 lg:col-span-7"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[var(--gp-accent)] via-[var(--gp-accent-2)] to-[var(--gp-accent-3)]"
          />
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] shadow-[0_0_28px_var(--gp-accent-soft)]">
              <GamePulseLogo size={52} showWordmark={false} />
              <span
                aria-hidden="true"
                className="absolute -right-1 -top-1 h-3 w-3 animate-ping rounded-full bg-[var(--gp-accent-2)] opacity-75"
              />
              <span
                aria-hidden="true"
                className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-[var(--gp-accent-2)]"
              />
            </div>
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] px-3 py-1 font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--gp-accent)]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--gp-accent-2)]" />
                {t.overviewKicker}
              </span>
              <h1 className="font-display mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
                {t.overviewHeading}
              </h1>
              <p className="mt-1.5 text-sm leading-6 text-[var(--gp-muted)]">{t.overviewSub}</p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] p-4 sm:grid-cols-3">
            <div>
              <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">{t.statTracked}</p>
              <p className="font-mono-num mt-1 text-2xl font-bold text-[var(--gp-text)]">
                {loading ? "…" : <CountUpNumber value={trackedGames.length} pad={2} />}
              </p>
            </div>
            <div>
              <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">{t.statAlerts}</p>
              <p className="font-mono-num mt-1 text-2xl font-bold text-[var(--gp-accent)]">
                {loading ? "…" : <CountUpNumber value={activeRulesCount} pad={2} />}
              </p>
            </div>
            <div>
              <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">{t.statLastCheck}</p>
              <p className="font-mono-num mt-1 text-sm font-bold text-[var(--gp-text)]">
                {loading ? "…" : (history[0]?.recorded_at ? formatShortDate(history[0].recorded_at) : "—")}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <BlindsButton to="/my-games" variant="primary" className="rounded-xl px-5 py-3 text-xs font-bold uppercase tracking-wider">
              {t.viewTrackedBtn} →
            </BlindsButton>
            <BlindsButton to="/price-history" variant="ghost" className="rounded-xl px-5 py-3 text-xs font-bold uppercase tracking-wider">
              {t.sidebarPriceHistory}
            </BlindsButton>
          </div>
        </TiltCard>

        {/* RIGHT 5 COLS: LIVE DISCOUNT STRIKE FEED */}
        <TiltCard
          maxTilt={2}
          className="ov-bento-right flex min-w-0 flex-col justify-start rounded-3xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5 sm:p-6 lg:col-span-5"
        >
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--gp-accent-2)]">
                {lang === "hi" ? "लाइव छूट अलर्ट" : "STRIKE FEED // ON SALE"}
              </p>
              <h2 className="font-display mt-1 text-lg font-bold">{t.statDeals}</h2>
            </div>
            <span className="rounded-lg border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] px-2.5 py-1 font-mono-num text-xs font-bold text-[var(--gp-accent)]">
              {liveDealsFeed.length} {lang === "hi" ? "डील्स" : "LIVE"}
            </span>
          </div>

          {loading ? (
            <HudSkeleton variant="live-deals" />
          ) : liveDealsFeed.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] p-6 text-center text-xs text-[var(--gp-muted)]">
              {lang === "hi" ? "अभी कोई छूट उपलब्ध नहीं है।" : "Monitoring 6h cadence — active discounts appear here."}
            </div>
          ) : (
            <div className="space-y-3">
              {liveDealsFeed.map((row) => {
                const sp = row.store_product;
                const title = localizeGameTitle(sp?.game?.title || sp?.product_title || "Steam Game", lang);
                return (
                  <div
                    key={row.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-[var(--gp-text)]">{title}</p>
                      <p className="truncate font-mono-num text-[10px] text-[var(--gp-muted)]">
                        {sp?.region_code || "IN"} · {sp?.edition || t.editionSteam}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono-num text-sm font-bold text-[var(--gp-accent)]">
                        <AnimatedPrice value={row.price} currency={row.currency} />
                      </div>
                      <span className="inline-block rounded bg-[var(--gp-accent-2)]/20 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[var(--gp-accent-2)]">
                        -{row.discount_percent}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TiltCard>
      </section>

      {/* PERSONAL GAMING STATS STRIP */}
      <section aria-label="Personal gaming stats" className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4">
          <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--gp-muted)]">
            {lang === "hi" ? "स्टोर ब्रेकडाउन" : "STORE BREAKDOWN"}
          </p>
          <p className="font-display mt-1.5 text-2xl font-extrabold text-[var(--gp-text)]">
            {loading ? "…" : trackedGames.length}
          </p>
          <p className="mt-1 font-mono-num text-[11px] text-[var(--gp-muted)]">
            Steam {personalStats.steamOnly} · Epic {personalStats.epicOnly} · Xbox {personalStats.xboxOnly} · PS {personalStats.psOnly} · Multi {personalStats.multiStore}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4">
          <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--gp-muted)]">
            {lang === "hi" ? "अलर्ट नियम" : "ALERT COVERAGE"}
          </p>
          <p className="font-display mt-1.5 text-2xl font-extrabold text-[var(--gp-accent)]">
            {loading ? "…" : `${activeRulesCount}/${personalStats.totalRules}`}
          </p>
          <p className="mt-1 font-mono-num text-[11px] text-[var(--gp-muted)]">
            {lang === "hi" ? "सक्रिय / कुल नियम" : "Active / total armed rules"}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4">
          <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--gp-muted)]">
            {lang === "hi" ? "सर्वोत्तम छूट" : "BEST RECORDED DISCOUNT"}
          </p>
          <p className="font-display mt-1.5 text-2xl font-extrabold text-emerald-400">
            {loading ? "…" : personalStats.bestDiscount > 0 ? `-${personalStats.bestDiscount}%` : "0%"}
          </p>
          <p className="mt-1 font-mono-num text-[11px] text-[var(--gp-muted)]">
            {personalStats.onSaleCount} {lang === "hi" ? "लिस्टिंग छूट पर" : "product(s) discounted"}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4">
          <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--gp-muted)]">
            {lang === "hi" ? "सक्रिय क्षेत्र" : "TRACKED REGIONS"}
          </p>
          <p className="font-display mt-1.5 text-2xl font-extrabold text-purple-300">
            {loading ? "…" : personalStats.regions.length}
          </p>
          <p className="mt-1 truncate font-mono-num text-[11px] text-[var(--gp-muted)]">
            {personalStats.regions.length ? personalStats.regions.join(" · ") : "IN"}
          </p>
        </div>
      </section>

      {/* FULL-WIDTH HORIZONTAL MISSION TARGET STRIPS */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold">{t.tableTitle}</h2>
            <p className="text-xs text-[var(--gp-muted)]">{t.tableSub}</p>
          </div>
          <span className="rounded-lg border border-[var(--gp-border)] bg-[var(--gp-surface-2)] px-3 py-1.5 font-mono-num text-xs text-[var(--gp-accent)]">
            {trackedGames.length} {lang === "hi" ? "लक्ष्य" : "TARGETS"}
          </span>
        </div>

        {loading ? (
          <HudSkeleton rows={4} />
        ) : trackedGames.length === 0 ? (
          <TiltCard maxTilt={2} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-10 text-center">
            <p className="font-display text-lg font-bold">
              {lang === "hi" ? "कोई गेम ट्रैक नहीं किया गया" : "No radar targets deployed yet"}
            </p>
          </TiltCard>
        ) : (
          <>
            <div className="grid gap-3.5 md:grid-cols-2">
              {visibleGames.map((game, slotIdx) => {
                const regionCode = String(game.gmgRegionCode || "IN").toUpperCase();
                const latest = latestByProductKey.get(`${game.gameId}:${game.steamPackageId || ""}:${regionCode}`);
                const isActive = formatAlertStatus(game.rules) === "Active";
                const currency = latest?.currency || (regionCode === "US" ? "USD" : regionCode === "DE" ? "EUR" : regionCode === "GB" ? "GBP" : "INR");

                return (
                  <div
                    key={`ov-slot-${slotIdx}`}
                    className="ov-strip flex min-w-0 max-w-full flex-wrap items-center gap-3 overflow-hidden rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-3.5 transition-colors hover:border-[var(--gp-accent-border)] sm:flex-nowrap sm:gap-4 sm:p-4"
                  >
                    {game.coverImageUrl ? (
                      <img
                        src={game.coverImageUrl}
                        alt={game.title}
                        className="h-14 w-24 shrink-0 rounded-xl border border-[var(--gp-border)] object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-24 shrink-0 items-center justify-center rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-2)] font-mono-num text-xs font-bold text-[var(--gp-accent)]">
                        STEAM
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[10px] font-bold text-[var(--gp-accent)]">
                          {regionCode} · {localizeCurrency(currency, lang)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono-num text-[9px] font-bold ${
                            isActive
                              ? "bg-[var(--gp-accent-soft)] text-[var(--gp-accent)]"
                              : "bg-[var(--gp-surface-2)] text-[var(--gp-muted)]"
                          }`}
                        >
                          {isActive ? (lang === "hi" ? "सक्रिय" : "ACTIVE") : (lang === "hi" ? "रुका" : "PAUSED")}
                        </span>
                      </div>
                      <h3 className="truncate font-display text-sm font-bold text-[var(--gp-text)]">
                        <TypewriterText text={localizeGameTitle(game.title, lang)} triggerKey={`${safePage}-${game.id}-${lang}`} duration={0.28} />
                      </h3>
                      <p className="truncate font-mono-num text-[11px] text-[var(--gp-muted)]">
                        {formatAlertThreshold(game.rules)}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono-num text-[10px] uppercase text-[var(--gp-muted)]">{t.colLatestPrice}</p>
                      <div className="font-mono-num text-base font-bold text-[var(--gp-accent)]">
                        {latest ? <AnimatedPrice value={latest.price} currency={currency} /> : "—"}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <GamePagination
              currentPage={safePage}
              totalPages={totalPages}
              onPageChange={setPage}
              totalItems={trackedGames.length}
              pageSize={OVERVIEW_PAGE_SIZE}
              label={lang === "hi" ? "रडार पेज" : "RADAR PAGE"}
            />
          </>
        )}
      </section>

      {(epicDeals.currentFree.length > 0 || epicDeals.upcomingFree.length > 0) && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-400">
                STAGE 3 // EPIC GAMES STORE
              </p>
              <h2 className="font-display text-xl font-bold text-[var(--gp-text)]">
                {lang === "hi" ? "एपिक गेम्स मुफ्त ड्रॉप्स" : "Epic Games Free Drops"}
              </h2>
            </div>
            <span className="font-mono-num text-xs text-[var(--gp-muted)]">
              {epicDeals.currentFree.length} live · {epicDeals.upcomingFree.length} upcoming
            </span>
          </div>

          <div className="grid gap-3.5 md:grid-cols-2">
            {epicDeals.currentFree.map((item) => (
              <a
                key={item.id}
                href={item.storeUrl}
                target="_blank"
                rel="noreferrer"
                className="group flex items-center gap-4 rounded-2xl border border-cyan-400/30 bg-[var(--gp-surface)] p-4 transition hover:border-cyan-300"
              >
                {item.coverImageUrl ? (
                  <img
                    src={item.coverImageUrl}
                    alt={item.title}
                    className="h-14 w-24 shrink-0 rounded-xl border border-[var(--gp-border)] object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-24 shrink-0 items-center justify-center rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-2)] font-mono-num text-xs font-bold text-cyan-300">
                    EPIC
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-mono-num text-[9px] font-bold text-emerald-300">
                      FREE NOW · 100% OFF
                    </span>
                    {item.endDate && (
                      <span className="font-mono-num text-[10px] text-[var(--gp-muted)]">
                        Until {formatShortDate(item.endDate)}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 truncate font-display text-sm font-bold text-[var(--gp-text)] group-hover:text-cyan-300">
                    {item.title}
                  </h3>
                  <p className="font-mono-num text-[11px] text-[var(--gp-muted)]">
                    {(item.originalPrice ?? 0) > 0 ? (
                      <>
                        Was <span className="line-through">{formatMoney(item.originalPrice, item.currency)}</span> ·{" "}
                      </>
                    ) : null}
                    Claim on Epic ↗
                  </p>
                </div>
              </a>
            ))}

            {epicDeals.upcomingFree.map((item) => (
              <a
                key={item.id}
                href={item.storeUrl}
                target="_blank"
                rel="noreferrer"
                className="group flex items-center gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4 transition hover:border-[var(--gp-accent-border)]"
              >
                {item.coverImageUrl ? (
                  <img
                    src={item.coverImageUrl}
                    alt={item.title}
                    className="h-14 w-24 shrink-0 rounded-xl border border-[var(--gp-border)] object-cover opacity-85"
                  />
                ) : (
                  <div className="flex h-14 w-24 shrink-0 items-center justify-center rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-2)] font-mono-num text-xs font-bold text-[var(--gp-muted)]">
                    EPIC
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono-num text-[9px] font-bold text-[var(--gp-muted)]">
                      COMING FREE
                    </span>
                    {item.startDate && (
                      <span className="font-mono-num text-[10px] text-[var(--gp-muted)]">
                        From {formatShortDate(item.startDate)}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 truncate font-display text-sm font-bold text-[var(--gp-text)] group-hover:text-[var(--gp-accent)]">
                    {item.title}
                  </h3>
                  <p className="font-mono-num text-[11px] text-[var(--gp-muted)]">
                    View on Epic ↗
                  </p>
                </div>
              </a>
            ))}
          </div>
        </section>
      )}
      <section className="space-y-4 rounded-3xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-400">
              STAGE 3 // CROSS-STOREFRONT COMPARE
            </p>
            <h2 className="font-display text-xl font-bold text-[var(--gp-text)]">
              {lang === "hi" ? "स्टीम · एपिक · एक्सबॉक्स · प्लेस्टेशन तुलना" : "Steam · Epic · Xbox · PlayStation Compare"}
            </h2>
            <p className="mt-1 text-xs text-[var(--gp-muted)]">
              Compare live storefront editions side-by-side with native regional currencies kept separate.
            </p>
          </div>
          <form onSubmit={handleCompareStores} className="flex w-full gap-2 sm:w-auto">
            <input
              type="text"
              value={compareQuery}
              onChange={(e) => setCompareQuery(e.target.value)}
              placeholder="Search game (e.g. Cyberpunk 2077)..."
              aria-label="Compare game across Steam, Epic, Xbox, and PlayStation"
              className="gp-input min-w-[220px] flex-1 sm:w-64"
            />
            <BlindsButton
              type="submit"
              variant="primary"
              disabled={comparing}
              className="shrink-0 rounded-xl px-4 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
            >
              {comparing ? "SCANNING..." : "COMPARE"}
            </BlindsButton>
          </form>
        </div>

        {compareError && (
          <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-2.5 text-xs text-red-300">
            {compareError}
          </p>
        )}

        {compareResult && (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-3 rounded-2xl border border-[var(--gp-accent-border)] bg-[var(--gp-bg-elevated)] p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-accent)]">
                  STEAM · {compareResult.steam?.regionCode || userRegion} ({compareResult.steam?.currency || "NATIVE"})
                </span>
                {compareResult.steam?.storeUrl && (
                  <a
                    href={compareResult.steam.storeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono-num text-[10px] font-semibold text-[var(--gp-accent)] underline underline-offset-2"
                  >
                    Open Steam ↗
                  </a>
                )}
              </div>
              {compareResult.steam ? (
                <div className="space-y-2">
                  <p className="font-display text-sm font-bold text-[var(--gp-text)]">{compareResult.steam.title}</p>
                  {compareResult.steam.editions.map((ed) => (
                    <div key={ed.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface)] px-3 py-2 text-xs">
                      <span className="truncate text-[var(--gp-text-soft)]">{ed.label}</span>
                      <span className="shrink-0 font-mono-num font-bold text-[var(--gp-accent)]">
                        {ed.currentPrice !== null && ed.currentPrice !== undefined
                          ? formatMoney(ed.currentPrice, ed.currency || compareResult.steam!.currency)
                          : "Unlisted"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--gp-muted)]">
                  {compareResult.steamError || "No matching Steam full-game listing found."}
                </p>
              )}
            </div>

            <div className="space-y-3 rounded-2xl border border-cyan-400/30 bg-[var(--gp-bg-elevated)] p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  EPIC GAMES STORE · {compareResult.epic.regionCode}
                </span>
              </div>
              {compareResult.epic.games.length > 0 ? (
                <div className="space-y-2">
                  {compareResult.epic.games.map((g) => (
                    <a
                      key={g.id}
                      href={g.storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface)] px-3 py-2 text-xs transition hover:border-cyan-400/40"
                    >
                      <span className="truncate text-[var(--gp-text-soft)]">{g.title}</span>
                      <span className="flex shrink-0 items-center gap-1.5 font-mono-num font-bold text-cyan-300">
                        {(g.discountPercent ?? 0) > 0 && (
                          <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            -{g.discountPercent}%
                          </span>
                        )}
                        {formatMoney(g.currentPrice, g.currency || "USD")}
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--gp-muted)]">
                  {compareResult.epicError || "No matching Epic Games Store offer found."}
                </p>
              )}
            </div>

            <div className="space-y-3 rounded-2xl border border-emerald-400/30 bg-[var(--gp-bg-elevated)] p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  XBOX / MICROSOFT · {compareResult.xbox?.regionCode || userRegion}
                </span>
              </div>
              {compareResult.xbox?.games?.length > 0 ? (
                <div className="space-y-2">
                  {compareResult.xbox.games.map((g) => (
                    <a
                      key={g.id}
                      href={g.storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface)] px-3 py-2 text-xs transition hover:border-emerald-400/40"
                    >
                      <span className="truncate text-[var(--gp-text-soft)]">{g.title}</span>
                      <span className="flex shrink-0 items-center gap-1.5 font-mono-num font-bold text-emerald-300">
                        {(g.discountPercent ?? 0) > 0 && (
                          <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            -{g.discountPercent}%
                          </span>
                        )}
                        {formatMoney(g.currentPrice, g.currency || "INR")}
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--gp-muted)]">
                  {compareResult.xboxError || "No matching Xbox / Microsoft Store offer found."}
                </p>
              )}
            </div>

            <div className="space-y-3 rounded-2xl border border-indigo-400/30 bg-[var(--gp-bg-elevated)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                  PLAYSTATION · {compareResult.ps?.regionCode || userRegion}
                </span>
                <span
                  title={
                    compareResult.ps?.personalized
                      ? "Personalized price fetched using your tab-only PSN session."
                      : "Logged-out public price. Sony dynamic pricing may differ when signed in."
                  }
                  className={`rounded-full px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase tracking-wider ${
                    compareResult.ps?.personalized
                      ? "bg-emerald-400/15 text-emerald-300"
                      : "bg-white/[0.06] text-[var(--gp-muted)]"
                  }`}
                >
                  {compareResult.ps?.personalized ? "My Price" : "Public*"}
                </span>
              </div>
              {!compareResult.ps?.personalized && compareResult.ps?.games?.length > 0 && (
                <p className="text-[10px] leading-4 text-[var(--gp-muted)]">
                  *Logged-out public price. Dynamic pricing may differ on your PS account.
                </p>
              )}
              {compareResult.ps?.games?.length > 0 ? (
                <div className="space-y-2">
                  {compareResult.ps.games.map((g) => (
                    <a
                      key={g.id}
                      href={g.storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface)] px-3 py-2 text-xs transition hover:border-indigo-400/40"
                    >
                      <span className="truncate text-[var(--gp-text-soft)]">{g.title}</span>
                      <span className="flex shrink-0 items-center gap-1.5 font-mono-num font-bold text-indigo-300">
                        {(g.discountPercent ?? 0) > 0 && (
                          <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            -{g.discountPercent}%
                          </span>
                        )}
                        {g.currentPrice !== null && g.currentPrice !== undefined
                          ? formatMoney(g.currentPrice, g.currency || "INR")
                          : "TBA"}
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--gp-muted)]">
                  {compareResult.psError || "No matching PlayStation Store offer found."}
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

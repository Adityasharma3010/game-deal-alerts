import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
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
import {
  formatAlertStatus,
  formatAlertThreshold,
  getMyTrackedGames,
} from "../services/games";
import { formatMoney, formatShortDate, getMyPriceHistory } from "../services/stores";
import { getMyRegionalPreference } from "../services/regions";

const OVERVIEW_PAGE_SIZE = 6;

export default function Overview() {
  const { t, lang } = useLanguage();
  const pageRef = useRef(null);
  const [trackedGames, setTrackedGames] = useState([]);
  const [history, setHistory] = useState([]);
  const [epicDeals, setEpicDeals] = useState({ currentFree: [], upcomingFree: [] });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    Promise.all([
      getMyTrackedGames().catch(() => []),
      getMyPriceHistory(100).catch(() => []),
      getMyRegionalPreference()
        .then((pref) => fetch(`/api/epic-free-games?cc=${encodeURIComponent(pref?.regionCode || "IN")}`))
        .then((res) => (res.ok ? res.json() : { currentFree: [], upcomingFree: [] }))
        .catch(() => ({ currentFree: [], upcomingFree: [] })),
    ])
      .then(([gamesRows, historyRows, epicPayload]) => {
        if (!active) return;
        setTrackedGames(gamesRows);
        setHistory(historyRows);
        setEpicDeals({
          currentFree: epicPayload?.currentFree || [],
          upcomingFree: epicPayload?.upcomingFree || [],
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const latestByProductKey = useMemo(() => {
    const map = new Map();
    for (const row of history) {
      const sp = row.store_product;
      if (!sp?.game?.id) continue;
      const key = `${sp.game.id}:${sp.steam_package_id || ""}:${String(sp.region_code || "IN").toUpperCase()}`;
      if (!map.has(key)) map.set(key, row);
    }
    return map;
  }, [history]);

  const liveDealsFeed = useMemo(() => {
    const seen = new Set();
    const list = [];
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
                {loading ? "…" : <CountUpNumber value={trackedGames.length} padZero={2} />}
              </p>
            </div>
            <div>
              <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">{t.statAlerts}</p>
              <p className="font-mono-num mt-1 text-2xl font-bold text-[var(--gp-accent)]">
                {loading ? "…" : <CountUpNumber value={activeRulesCount} padZero={2} />}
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
                    className="ov-strip flex items-center gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4 transition-colors hover:border-[var(--gp-accent-border)]"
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
                    {item.originalPrice > 0 ? (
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
    </div>
  );
}

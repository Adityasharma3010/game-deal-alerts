import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import {
  getSharedWishlistByToken,
  getWishlistColorMeta,
} from "../services/wishlists";
import type { SharedWishlistGame, SharedWishlistPayload } from "../types/domain";

const STORE_LABELS: Record<string, string> = {
  steam: "Steam",
  epic: "Epic",
  xbox: "Xbox",
  ps: "PlayStation",
};

const STORE_BADGE_CLASSES: Record<string, string> = {
  steam: "border-cyan-400/30 bg-cyan-400/10 text-cyan-200",
  epic: "border-slate-300/30 bg-slate-200/10 text-slate-100",
  xbox: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  ps: "border-indigo-400/30 bg-indigo-400/10 text-indigo-200",
};

function formatPrice(value: number | null, currency: string): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "Checking…";
  }
  const num = Number(value);
  if (num === 0) return "Free";
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency || "INR",
      maximumFractionDigits: num % 1 === 0 ? 0 : 2,
    }).format(num);
  } catch {
    return `${currency || ""} ${num.toFixed(2)}`.trim();
  }
}

function getGameCover(game: SharedWishlistGame): string | null {
  if (game.cover_image_url) return game.cover_image_url;
  if (game.steam_app_id) {
    return `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.steam_app_id}/header.jpg`;
  }
  return null;
}

export default function SharedWishlist({ session }: { session: Session | null }) {
  const { token } = useParams<{ token: string }>();
  const [wishlist, setWishlist] = useState<SharedWishlistPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [storeFilter, setStoreFilter] = useState<string>("all");
  const [onSaleOnly, setOnSaleOnly] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        const result = await getSharedWishlistByToken(token);
        if (!active) return;
        setWishlist(result);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load shared wishlist.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [token]);

  const colorMeta = getWishlistColorMeta(wishlist?.color);

  const availableStores = useMemo(() => {
    if (!wishlist) return [] as string[];
    const set = new Set<string>();
    for (const game of wishlist.games) {
      for (const st of game.stores) {
        if (st.store) set.add(st.store);
      }
    }
    return Array.from(set).sort();
  }, [wishlist]);

  const filteredGames = useMemo(() => {
    if (!wishlist) return [] as SharedWishlistGame[];
    return wishlist.games.filter((game) => {
      const relevantStores =
        storeFilter === "all"
          ? game.stores
          : game.stores.filter((st) => st.store === storeFilter);
      if (storeFilter !== "all" && relevantStores.length === 0) return false;
      if (onSaleOnly && !relevantStores.some((st) => Number(st.discount_percent) > 0)) {
        return false;
      }
      return true;
    });
  }, [wishlist, storeFilter, onSaleOnly]);

  const summaryStats = useMemo(() => {
    const totalsByCurrency = new Map<string, { current: number; savings: number }>();
    let onSaleCount = 0;

    for (const game of filteredGames) {
      const candidates = (
        storeFilter === "all"
          ? game.stores
          : game.stores.filter((st) => st.store === storeFilter)
      ).filter((st) => st.price !== null && st.price !== undefined && Number.isFinite(Number(st.price)));

      if (candidates.length === 0) continue;

      // Pick the lowest current price entry per game (within its currency)
      const best = candidates.reduce((acc, cur) =>
        Number(cur.price) < Number(acc.price) ? cur : acc,
      );
      const currency = (best.currency || "INR").toUpperCase();
      const current = Number(best.price);
      const original =
        best.original_price !== null &&
        best.original_price !== undefined &&
        Number.isFinite(Number(best.original_price))
          ? Number(best.original_price)
          : current;
      const savings = Math.max(0, original - current);
      if (savings > 0 || Number(best.discount_percent) > 0) onSaleCount += 1;

      const prev = totalsByCurrency.get(currency) || { current: 0, savings: 0 };
      totalsByCurrency.set(currency, {
        current: prev.current + current,
        savings: prev.savings + savings,
      });
    }

    const currencies = Array.from(totalsByCurrency.entries());
    return { currencies, onSaleCount };
  }, [filteredGames, storeFilter]);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#07090f] text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#07090f]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 text-sm font-bold tracking-wide text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-400/10 font-mono-num text-xs font-extrabold text-cyan-300">
              GP
            </span>
            <span className="hidden sm:inline">GamePulse</span>
            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono-num text-[10px] uppercase tracking-widest text-slate-300">
              Shared List
            </span>
          </Link>

          <div className="flex items-center gap-2">
            {wishlist && (
              <button
                type="button"
                onClick={handleCopyLink}
                className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 font-mono-num text-[11px] font-bold uppercase tracking-wider text-slate-200 transition hover:border-cyan-400/50 hover:text-cyan-200"
              >
                {copied ? "Link Copied!" : "Copy Link"}
              </button>
            )}
            <Link
              to={session ? "/dashboard" : "/signup"}
              className="rounded-xl border border-cyan-400/40 bg-cyan-400/15 px-3.5 py-1.5 font-mono-num text-[11px] font-bold uppercase tracking-wider text-cyan-200 transition hover:bg-cyan-400/25"
            >
              {session ? "Dashboard" : "Track Deals Free"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        {loading ? (
          <div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
            <div className="mb-4 h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-cyan-400" />
            <p className="font-mono-num text-xs uppercase tracking-widest text-slate-400">
              Loading Shared Wishlist…
            </p>
          </div>
        ) : error ? (
          <div className="mx-auto max-w-lg rounded-3xl border border-red-400/30 bg-red-400/10 p-8 text-center">
            <p className="font-mono-num text-xs font-bold uppercase tracking-widest text-red-300">
              Error Loading List
            </p>
            <p className="mt-2 text-sm text-red-100/90">{error}</p>
            <Link
              to="/"
              className="mt-6 inline-block rounded-xl border border-white/15 bg-white/5 px-4 py-2 font-mono-num text-xs font-bold uppercase tracking-wider text-white transition hover:border-cyan-400/50"
            >
              Back to Home
            </Link>
          </div>
        ) : !wishlist ? (
          <div className="mx-auto max-w-lg rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-center">
            <p className="font-mono-num text-xs font-bold uppercase tracking-widest text-cyan-300">
              Link Unavailable
            </p>
            <h1 className="mt-2 text-2xl font-bold text-white">
              This wishlist is private or no longer exists.
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              The owner may have disabled public sharing or deleted the list.
            </p>
            <Link
              to="/"
              className="mt-6 inline-block rounded-xl border border-cyan-400/40 bg-cyan-400/15 px-5 py-2.5 font-mono-num text-xs font-bold uppercase tracking-wider text-cyan-200 transition hover:bg-cyan-400/25"
            >
              Explore GamePulse
            </Link>
          </div>
        ) : (
          <>
            <section className="mb-8 rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.05] to-transparent p-6 sm:p-8">
              <div className="flex flex-wrap items-center gap-3">
                <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono-num text-[10px] font-bold uppercase tracking-widest ${colorMeta.ring}`}>
                  <span className={`h-2 w-2 rounded-full ${colorMeta.dot}`} />
                  Public Read-Only Wishlist
                </span>
                <span className="font-mono-num text-[11px] uppercase tracking-wider text-slate-400">
                  {wishlist.games.length} {wishlist.games.length === 1 ? "Game" : "Games"}
                </span>
              </div>
              <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                {wishlist.name}
              </h1>
              <p className="mt-2 text-sm text-slate-400">
                Curated by <span className="font-semibold text-slate-200">{wishlist.owner_name}</span> · Live multi-store prices tracked via GamePulse.
              </p>

              {wishlist.games.length > 0 && (
                <div className="mt-6 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-white/10 bg-[#07090f]/70 p-4">
                    <p className="font-mono-num text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      Best-Price Total
                    </p>
                    <p className="mt-1.5 font-mono-num text-xl font-extrabold text-white">
                      {summaryStats.currencies.length === 0
                        ? "—"
                        : summaryStats.currencies
                            .map(([cur, vals]) => formatPrice(vals.current, cur))
                            .join(" + ")}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.05] p-4">
                    <p className="font-mono-num text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                      Current Savings
                    </p>
                    <p className="mt-1.5 font-mono-num text-xl font-extrabold text-emerald-200">
                      {summaryStats.currencies.every(([, vals]) => vals.savings <= 0)
                        ? formatPrice(0, summaryStats.currencies[0]?.[0] || "INR")
                        : summaryStats.currencies
                            .filter(([, vals]) => vals.savings > 0)
                            .map(([cur, vals]) => formatPrice(vals.savings, cur))
                            .join(" + ")}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.05] p-4">
                    <p className="font-mono-num text-[10px] font-bold uppercase tracking-widest text-cyan-300">
                      Games On Sale
                    </p>
                    <p className="mt-1.5 font-mono-num text-xl font-extrabold text-cyan-100">
                      {summaryStats.onSaleCount} / {filteredGames.length}
                    </p>
                  </div>
                </div>
              )}
            </section>

            {wishlist.games.length > 0 && (availableStores.length > 1 || summaryStats.onSaleCount > 0 || onSaleOnly) && (
              <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStoreFilter("all")}
                    className={`rounded-lg border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                      storeFilter === "all"
                        ? "border-cyan-400/60 bg-cyan-400/15 text-cyan-200"
                        : "border-white/10 text-slate-400 hover:text-white"
                    }`}
                  >
                    All Stores ({wishlist.games.length})
                  </button>
                  {availableStores.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStoreFilter(st)}
                      className={`rounded-lg border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                        storeFilter === st
                          ? STORE_BADGE_CLASSES[st] || "border-cyan-400/60 bg-cyan-400/15 text-cyan-200"
                          : "border-white/10 text-slate-400 hover:text-white"
                      }`}
                    >
                      {STORE_LABELS[st] || st}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setOnSaleOnly((v) => !v)}
                  className={`rounded-lg border px-3 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                    onSaleOnly
                      ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                      : "border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  {onSaleOnly ? "On Sale Only ✓" : "On Sale Only"}
                </button>
              </div>
            )}

            {filteredGames.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-12 text-center">
                <p className="text-base font-semibold text-slate-200">
                  {wishlist.games.length === 0
                    ? "No games in this wishlist yet."
                    : "No games match the current filter."}
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  {wishlist.games.length === 0
                    ? "Check back later once the curator adds games to this list."
                    : "Try switching stores or disabling the On Sale Only filter."}
                </p>
              </div>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredGames.map((game) => {
                  const cover = getGameCover(game);
                  return (
                    <article
                      key={game.id}
                      className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d111a]/90 transition hover:border-cyan-400/40"
                    >
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-900">
                        {cover ? (
                          <img
                            src={cover}
                            alt={game.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 font-mono-num text-xs uppercase tracking-widest text-slate-400">
                            {game.title.slice(0, 2)}
                          </div>
                        )}
                        {game.edition && (
                          <span className="absolute bottom-2.5 left-2.5 rounded-lg border border-black/40 bg-black/70 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-slate-100 backdrop-blur-sm">
                            {game.edition}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col p-4">
                        <h2 className="line-clamp-2 text-base font-bold text-white">
                          {game.title}
                        </h2>

                        <div className="mt-4 flex flex-1 flex-col justify-end gap-2">
                          {game.stores.length === 0 ? (
                            <p className="font-mono-num text-[11px] uppercase tracking-wider text-slate-500">
                              Awaiting first price scan
                            </p>
                          ) : (
                            game.stores.map((st, idx) => {
                              const label = STORE_LABELS[st.store] || st.store;
                              const badgeClass =
                                STORE_BADGE_CLASSES[st.store] ||
                                "border-white/15 bg-white/5 text-slate-200";
                              const hasDiscount = Number(st.discount_percent) > 0;
                              const rowContent = (
                                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 transition hover:border-cyan-400/35 hover:bg-white/[0.06]">
                                  <span className={`rounded-md border px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider ${badgeClass}`}>
                                    {label}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    {hasDiscount && (
                                      <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-emerald-300">
                                        -{Math.round(Number(st.discount_percent))}%
                                      </span>
                                    )}
                                    <span className="font-mono-num text-xs font-bold text-white">
                                      {formatPrice(st.price, st.currency)}
                                    </span>
                                  </div>
                                </div>
                              );

                              return st.product_url ? (
                                <a
                                  key={`${st.store}-${idx}`}
                                  href={st.product_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block"
                                >
                                  {rowContent}
                                </a>
                              ) : (
                                <div key={`${st.store}-${idx}`}>{rowContent}</div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

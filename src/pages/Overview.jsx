import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import {
  formatAlertStatus,
  formatAlertThreshold,
  getMyTrackedGames,
} from "../services/games";
import { formatMoney, getMyPriceHistory } from "../services/stores";

export default function Overview() {
  const pageRef = useRef(null);
  const [trackedGames, setTrackedGames] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      getMyTrackedGames().catch(() => []),
      getMyPriceHistory(100).catch(() => []),
    ])
      .then(([gamesRows, historyRows]) => {
        if (!active) return;
        setTrackedGames(gamesRows);
        setHistory(historyRows);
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

  const stats = useMemo(() => {
    const totalGames = trackedGames.length;
    const activeRules = trackedGames.reduce(
      (sum, g) => sum + g.rules.filter((r) => r.enabled).length,
      0,
    );
    const discountedProducts = new Set(
      history.filter((row) => Number(row.discount_percent) > 0 && row.store_product?.id)
        .map((row) => row.store_product.id),
    ).size;
    const latestCheck = history[0]?.recorded_at
      ? new Date(history[0].recorded_at).toLocaleString()
      : "—";

    return [
      {
        label: "Tracked games",
        value: loading ? "…" : String(totalGames).padStart(2, "0"),
        detail: "Configured in your collection",
        icon: "▦",
      },
      {
        label: "Live deals",
        value: loading ? "…" : String(discountedProducts).padStart(2, "0"),
        detail: "Monitored listings on sale",
        icon: "↘",
      },
      {
        label: "Price alerts",
        value: loading ? "…" : String(activeRules).padStart(2, "0"),
        detail: "Active Steam alert rules",
        icon: "◎",
      },
      {
        label: "Last price check",
        value: loading ? "…" : (history[0]?.recorded_at ? new Date(history[0].recorded_at).toLocaleDateString() : "—"),
        detail: loading ? "Loading…" : (history[0]?.recorded_at ? latestCheck : "Awaiting monitor run"),
        icon: "◷",
      },
    ];
  }, [trackedGames, history, loading]);

  useLayoutEffect(() => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      if (pageRef.current) {
        gsap.set(
          pageRef.current.querySelectorAll(".page-heading, .summary-card, .animate-in"),
          { autoAlpha: 1, clearProps: "transform" },
        );
      }
      return;
    }

    const ctx = gsap.context(() => {
      const heading = gsap.utils.toArray(".page-heading");
      const cards = gsap.utils.toArray(".summary-card");
      const sections = gsap.utils
        .toArray(".animate-in")
        .filter((el) => !el.classList.contains("page-heading") && !el.classList.contains("summary-card"));
      gsap.set(cards, { transition: "none", y: 18, autoAlpha: 0 });
      gsap.set([...heading, ...sections], { y: 18, autoAlpha: 0 });
      const timeline = gsap.timeline();
      timeline.to(heading, { y: 0, autoAlpha: 1, duration: 0.45, ease: "power3.out" });
      timeline.to(
        cards,
        {
          y: 0,
          autoAlpha: 1,
          duration: 0.45,
          stagger: 0.08,
          ease: "power3.out",
          onComplete: () => gsap.set(cards, { clearProps: "transition" }),
        },
        "+=0.05",
      );
      timeline.to(sections, { y: 0, autoAlpha: 1, duration: 0.45, stagger: 0.05, ease: "power3.out" }, "+=0.05");
    }, pageRef);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={pageRef} className="mx-auto max-w-[1500px] p-5 sm:p-8">
      <section className="animate-in page-heading mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.22em] text-emerald-400">
            Your gaming radar
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Overview<span className="text-emerald-400">.</span>
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">
            Track your favorite Steam games, watch regional prices fall, and catch the deals that matter.
          </p>
        </div>
        <Link
          to="/my-games"
          className="inline-flex w-fit items-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-300"
        >
          <span className="text-lg">+</span>View tracked games
        </Link>
      </section>

      <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <article
            key={stat.label}
            className="animate-in summary-card rounded-2xl border border-white/[0.08] bg-[#10131b] p-5 transition duration-300 hover:-translate-y-1 hover:border-emerald-400/20"
          >
            <div className="mb-5 flex items-center justify-between">
              <p className="text-sm text-slate-400">{stat.label}</p>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.05] text-lg text-emerald-300">
                {stat.icon}
              </span>
            </div>
            <p className="text-3xl font-bold tracking-tight">{stat.value}</p>
            <p className="mt-2 text-xs text-slate-500">{stat.detail}</p>
          </article>
        ))}
      </section>

      <section className="animate-in mb-8 overflow-hidden rounded-2xl border border-emerald-400/15 bg-gradient-to-r from-emerald-400/[0.07] to-transparent">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10 text-xl text-emerald-300">
              ◷
            </div>
            <div>
              <h3 className="font-semibold">Automated Steam monitoring</h3>
              <p className="mt-1 text-sm leading-6 text-slate-400">
                GitHub Actions checks verified Steam packages every 6 hours and sends Resend alerts when your conditions trigger.
              </p>
            </div>
          </div>
          <span className="w-fit rounded-lg border border-emerald-400/25 bg-emerald-400/[0.1] px-3 py-2 text-xs font-semibold text-emerald-300">
            Active
          </span>
        </div>
      </section>

      <section
        id="tracked-games"
        className="animate-in overflow-hidden rounded-2xl border border-white/[0.08] bg-[#10131b]"
      >
        <div className="flex flex-col gap-3 border-b border-white/[0.07] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h3 className="text-lg font-semibold">Your tracked games</h3>
            <p className="mt-1 text-sm text-slate-500">
              Live editions, alert thresholds, and latest verified Steam prices
            </p>
          </div>
          <span className="w-fit rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-400">
            {trackedGames.length} {trackedGames.length === 1 ? "game" : "games"} configured
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-white/[0.02] text-xs text-slate-500">
              <tr>
                <th className="px-6 py-4 font-medium">Game / edition</th>
                <th className="px-6 py-4 font-medium">Region</th>
                <th className="px-6 py-4 font-medium">Latest price</th>
                <th className="px-6 py-4 font-medium">Alert threshold</th>
                <th className="px-6 py-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {loading ? (
                <tr><td colSpan={5} className="px-6 py-8 text-slate-400">Loading tracked games…</td></tr>
              ) : trackedGames.length === 0 ? (
                <tr><td colSpan={5} className="px-6 py-8 text-slate-400">No tracked games yet. Head to My Games to add your first Steam game.</td></tr>
              ) : (
                trackedGames.map((game) => {
                  const latest = latestByProductKey.get(
                    `${game.gameId}:${game.steamPackageId || ""}:${String(game.gmgRegionCode || "IN").toUpperCase()}`,
                  );
                  return (
                    <tr key={game.id} className="transition hover:bg-white/[0.025]">
                      <td className="px-6 py-5">
                        <p className="font-medium text-slate-200">{game.title}</p>
                        <p className="mt-1 text-xs text-slate-500">{game.edition}</p>
                      </td>
                      <td className="px-6 py-5 text-slate-400">{game.gmgRegionCode || "IN"}</td>
                      <td className="px-6 py-5 font-semibold text-slate-100">
                        {latest ? (
                          <span>
                            {formatMoney(latest.price, latest.currency)}
                            {Number(latest.discount_percent) > 0 && (
                              <span className="ml-2 rounded-full bg-emerald-400/10 px-2 py-0.5 text-xs text-emerald-300">
                                -{latest.discount_percent}%
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-6 py-5 font-medium text-slate-200">{formatAlertThreshold(game.rules)}</td>
                      <td className="px-6 py-5">
                        <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-slate-300">
                          <span className={`h-1.5 w-1.5 rounded-full ${formatAlertStatus(game.rules) === "Active" ? "bg-emerald-400" : "bg-slate-500"}`} />
                          {formatAlertStatus(game.rules)}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

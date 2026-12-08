import { useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { describeAlertType, getMyAlertEvents } from "../services/alerts";
import { formatStoreName } from "../services/stores";
import GamePagination from "../components/GamePagination";
import HudSkeleton from "../components/HudSkeleton";
import { AnimatedPrice, TiltCard, TypewriterText } from "../components/MotionPrimitives";
import { useLanguage } from "../context/LanguageContext";
import { localizeGameTitle } from "../i18n/translations";

const ALERTS_PAGE_SIZE = 6;

function getEventBadge(eventType, lang) {
  if (eventType === "minimum_discount") {
    return { tag: lang === "hi" ? "छूट स्ट्राइक" : "% DROP HIT", accent: "var(--gp-accent-2)" };
  }
  if (eventType === "target_price") {
    return { tag: lang === "hi" ? "लक्ष्य प्राप्त" : "TARGET HIT", accent: "var(--gp-accent)" };
  }
  return { tag: lang === "hi" ? "नई लिस्टिंग" : "FIRST LISTING", accent: "var(--gp-accent-3)" };
}

export default function AlertActivity() {
  const { t, lang } = useLanguage();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const listRef = useRef(null);

  useEffect(() => {
    let active = true;
    getMyAlertEvents()
      .then((rows) => { if (active) setEvents(rows); })
      .catch((loadError) => { if (active) setError(loadError?.message || "Unable to load alert activity."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const totalPages = Math.max(1, Math.ceil(events.length / ALERTS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedEvents = events.slice((safePage - 1) * ALERTS_PAGE_SIZE, safePage * ALERTS_PAGE_SIZE);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        list.children,
        { autoAlpha: 0.35 },
        { autoAlpha: 1, duration: 0.28, stagger: 0.02, ease: "power2.out", clearProps: "opacity,visibility" },
      );
    }, list);
    return () => ctx.revert();
  }, [safePage, events.length]);

  return (
    <div className="mx-auto max-w-[1520px] space-y-6 p-5 sm:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono-num text-xs font-bold uppercase tracking-[0.22em] text-[var(--gp-accent)]">
            {t.alertKicker}
          </p>
          <h1 className="font-display mt-1.5 text-3xl font-bold tracking-tight sm:text-4xl">
            {t.alertHeading}
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-[var(--gp-muted)]">{t.alertSub}</p>
        </div>
        <span className="self-start rounded-xl border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] px-3.5 py-1.5 font-mono-num text-xs font-bold text-[var(--gp-accent)] sm:self-auto">
          {events.length} {lang === "hi" ? "अलर्ट लॉग" : "DISPATCHES"}
        </span>
      </div>

      <section className="space-y-4">
        {loading ? (
          <HudSkeleton variant="alerts" />
        ) : error ? (
          <div className="rounded-2xl border border-red-400/25 bg-red-400/[0.06] p-6 text-sm text-red-300" role="alert">
            {error}
          </div>
        ) : events.length === 0 ? (
          <TiltCard maxTilt={2} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-8 text-center">
            <p className="font-display text-base font-bold text-[var(--gp-text)]">
              {lang === "hi" ? "अभी तक कोई अलर्ट ट्रिगर नहीं हुआ" : "No triggered alerts yet"}
            </p>
            <p className="mt-2 text-sm text-[var(--gp-muted)]">
              {lang === "hi"
                ? "जब कोई स्टीम कीमत आपकी तय सीमा पर पहुंचेगी, तो वह यहां दिखाई देगी।"
                : "When a monitored Steam price crosses your rule threshold, the dispatch appears here."}
            </p>
          </TiltCard>
        ) : (
          <div ref={listRef} className="grid gap-4 md:grid-cols-2">
            {paginatedEvents.map((event, slotIdx) => {
              const game = localizeGameTitle(
                event.tracked_game?.game?.title || event.store_product?.product_title || "Tracked game",
                lang,
              );
              const edition = event.tracked_game?.edition || event.store_product?.edition;
              const badge = getEventBadge(event.event_type, lang);
              return (
                <TiltCard
                  key={`alert-slot-${slotIdx}`}
                  maxTilt={3}
                  style={{ clipPath: "polygon(0 0, calc(100% - 20px) 0, 100% 20px, 100% 100%, 0 100%)" }}
                  className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-3xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5 pl-6 transition-colors hover:border-[var(--gp-accent-border)]"
                >
                  <span
                    aria-hidden="true"
                    style={{ background: badge.accent }}
                    className="absolute inset-y-0 left-0 w-1"
                  />

                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        style={{ color: badge.accent, borderColor: badge.accent }}
                        className="rounded-md border bg-[var(--gp-bg-elevated)] px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider"
                      >
                        {badge.tag} · {formatStoreName(event.store_product?.store)}
                      </span>
                      <span className="font-mono-num text-[10px] text-[var(--gp-muted)]">
                        {new Date(event.created_at).toLocaleString()}
                      </span>
                    </div>

                    <div>
                      <h4 className="font-display truncate text-lg font-bold text-[var(--gp-text)]">
                        <TypewriterText text={game} triggerKey={`${safePage}-${event.id}-${lang}`} duration={0.28} />
                      </h4>
                      <p className="truncate text-xs text-[var(--gp-muted)]">{edition}</p>
                    </div>

                    <p className="text-xs leading-5 text-[var(--gp-text-soft)]">{event.message}</p>
                  </div>

                  <div className="flex items-center justify-between rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-4 py-3">
                    <div>
                      <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">
                        {describeAlertType(event.event_type)}
                      </p>
                      <p className="font-mono-num text-[10px] font-semibold text-[var(--gp-text-soft)]">
                        {lang === "hi" ? "स्ट्राइक कीमत" : "STRIKE PRICE"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-lg font-bold text-[var(--gp-accent)]">
                        <AnimatedPrice value={event.price} currency={event.currency} />
                      </span>
                      {Number(event.discount_percent) > 0 && (
                        <span className="rounded-md bg-[var(--gp-accent-2)]/20 px-2 py-0.5 font-mono-num text-[11px] font-bold text-[var(--gp-accent-2)]">
                          -{event.discount_percent}%
                        </span>
                      )}
                    </div>
                  </div>
                </TiltCard>
              );
            })}
          </div>
        )}
      </section>

      {!loading && !error && events.length > ALERTS_PAGE_SIZE && (
        <GamePagination
          currentPage={safePage}
          totalPages={totalPages}
          onPageChange={setPage}
          totalItems={events.length}
          pageSize={ALERTS_PAGE_SIZE}
          label="COMMS"
        />
      )}
    </div>
  );
}

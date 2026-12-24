import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { describeAlertType, getMyAlertEvents } from "../services/alerts";
import { formatShortDateTime, formatStoreName } from "../services/stores";
import GamePagination from "../components/GamePagination";
import HudSkeleton from "../components/HudSkeleton";
import { AnimatedPrice, TiltCard, TypewriterText } from "../components/MotionPrimitives";
import { useLanguage } from "../context/LanguageContext";
import { localizeGameTitle, type LanguageCode } from "../i18n/translations";

interface AlertEventRow {
  id: string;
  event_type: string;
  price: number | null;
  original_price: number | null;
  discount_percent: number | null;
  currency: string;
  message: string | null;
  created_at: string;
  email_sent_at: string | null;
  email_error: string | null;
  tracked_game?: {
    id?: string;
    edition?: string | null;
    game?: { title?: string | null; cover_image_url?: string | null } | null;
  } | null;
  store_product?: {
    store?: string | null;
    product_url?: string | null;
    product_title?: string | null;
    edition?: string | null;
  } | null;
}

type DeliveryFilter = "all" | "sent" | "queued" | "failed";
type StoreFilter = "all" | "steam" | "epic" | "xbox" | "ps";

const ALERTS_PAGE_SIZE = 6;

function getEventBadge(eventType: string, lang: LanguageCode) {
  if (eventType === "minimum_discount") {
    return { tag: lang === "hi" ? "छूट स्ट्राइक" : "% DROP HIT", accent: "var(--gp-accent-2)" };
  }
  if (eventType === "smaller_deal") {
    return { tag: lang === "hi" ? "अर्ली डील" : "EARLY DEAL", accent: "#fbbf24" };
  }
  if (eventType === "target_price") {
    return { tag: lang === "hi" ? "लक्ष्य प्राप्त" : "TARGET HIT", accent: "var(--gp-accent)" };
  }
  return { tag: lang === "hi" ? "नई लिस्टिंग" : "FIRST LISTING", accent: "var(--gp-accent-3)" };
}

function getEmailDeliveryBadge(event: AlertEventRow, lang: LanguageCode) {
  if (event.email_sent_at) {
    return {
      label: lang === "hi" ? "ईमेल भेजा गया" : `Emailed · ${new Date(event.email_sent_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
      cls: "border-emerald-400/35 bg-emerald-400/15 text-emerald-300",
      title: `Email delivered at ${formatShortDateTime(event.email_sent_at)}`,
    };
  }
  if (event.email_error) {
    return {
      label: lang === "hi" ? "ईमेल विफल" : "Email failed",
      cls: "border-red-400/35 bg-red-400/15 text-red-300",
      title: event.email_error,
    };
  }
  return {
    label: lang === "hi" ? "कतार में" : "Email queued",
    cls: "border-white/15 bg-white/5 text-slate-300",
    title: "Waiting for email dispatch",
  };
}

export default function AlertActivity() {
  const { t, lang } = useLanguage();
  const [events, setEvents] = useState<AlertEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [deliveryFilter, setDeliveryFilter] = useState<DeliveryFilter>("all");
  const [storeFilter, setStoreFilter] = useState<StoreFilter>("all");
  const listRef = useRef<HTMLDivElement | null>(null);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      const rows = (await getMyAlertEvents()) as unknown as AlertEventRow[];
      setEvents(rows);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load alert activity.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getMyAlertEvents()
      .then((rows) => { if (active) setEvents(rows as unknown as AlertEventRow[]); })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load alert activity.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const deliveryStats = useMemo(() => {
    let sent = 0;
    let failed = 0;
    let queued = 0;
    for (const ev of events) {
      if (ev.email_sent_at) sent += 1;
      else if (ev.email_error) failed += 1;
      else queued += 1;
    }
    const rate = events.length > 0 ? Math.round((sent / events.length) * 100) : 0;
    return { total: events.length, sent, failed, queued, rate };
  }, [events]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (deliveryFilter === "sent" && !ev.email_sent_at) return false;
      if (deliveryFilter === "failed" && !ev.email_error) return false;
      if (deliveryFilter === "queued" && (ev.email_sent_at || ev.email_error)) return false;
      const store = String(ev.store_product?.store || "").toLowerCase();
      if (storeFilter !== "all" && store !== storeFilter && !(storeFilter === "steam" && store === "gmg")) {
        return false;
      }
      return true;
    });
  }, [events, deliveryFilter, storeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / ALERTS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedEvents = filteredEvents.slice((safePage - 1) * ALERTS_PAGE_SIZE, safePage * ALERTS_PAGE_SIZE);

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

  const deliveryOptions: Array<{ id: DeliveryFilter; label: string }> = [
    { id: "all", label: "ALL" },
    { id: "sent", label: "EMAILED" },
    { id: "queued", label: "QUEUED" },
    { id: "failed", label: "FAILED" },
  ];

  const storeOptions: Array<{ id: StoreFilter; label: string }> = [
    { id: "all", label: "ALL STORES" },
    { id: "steam", label: "STEAM" },
    { id: "epic", label: "EPIC" },
    { id: "xbox", label: "XBOX" },
    { id: "ps", label: "PS" },
  ];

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
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface)] px-3.5 py-1.5 font-mono-num text-xs font-bold text-[var(--gp-text-soft)] transition hover:border-[var(--gp-accent)] disabled:opacity-50"
          >
            {refreshing ? "Syncing…" : "↻ Refresh"}
          </button>
          <span className="rounded-xl border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] px-3.5 py-1.5 font-mono-num text-xs font-bold text-[var(--gp-accent)]">
            {filteredEvents.length} {lang === "hi" ? "अलर्ट लॉग" : "DISPATCHES"}
          </span>
        </div>
      </div>

      {!loading && !error && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <TiltCard maxTilt={3} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4">
              <p className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-muted)]">
                Total Dispatches
              </p>
              <p className="mt-1.5 font-mono-num text-2xl font-bold text-[var(--gp-text)]">
                {deliveryStats.total}
              </p>
              <p className="mt-0.5 font-mono-num text-[10px] text-[var(--gp-muted)]">
                Automated 6h sweep log
              </p>
            </TiltCard>
            <TiltCard maxTilt={3} className="rounded-2xl border border-emerald-400/25 bg-emerald-400/[0.04] p-4">
              <p className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Emails Sent
              </p>
              <p className="mt-1.5 font-mono-num text-2xl font-bold text-emerald-300">
                {deliveryStats.sent}
              </p>
              <p className="mt-0.5 font-mono-num text-[10px] text-[var(--gp-muted)]">
                {deliveryStats.rate}% delivery rate
              </p>
            </TiltCard>
            <TiltCard maxTilt={3} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4">
              <p className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-muted)]">
                Queued
              </p>
              <p className="mt-1.5 font-mono-num text-2xl font-bold text-[var(--gp-text)]">
                {deliveryStats.queued}
              </p>
              <p className="mt-0.5 font-mono-num text-[10px] text-[var(--gp-muted)]">
                Awaiting Resend dispatch
              </p>
            </TiltCard>
            <TiltCard
              maxTilt={3}
              className={`rounded-2xl border p-4 ${
                deliveryStats.failed > 0
                  ? "border-red-400/35 bg-red-400/[0.06]"
                  : "border-[var(--gp-border)] bg-[var(--gp-surface)]"
              }`}
            >
              <p
                className={`font-mono-num text-[10px] font-bold uppercase tracking-wider ${
                  deliveryStats.failed > 0 ? "text-red-300" : "text-[var(--gp-muted)]"
                }`}
              >
                Failed Deliveries
              </p>
              <p
                className={`mt-1.5 font-mono-num text-2xl font-bold ${
                  deliveryStats.failed > 0 ? "text-red-300" : "text-[var(--gp-text)]"
                }`}
              >
                {deliveryStats.failed}
              </p>
              <p className="mt-0.5 font-mono-num text-[10px] text-[var(--gp-muted)]">
                {deliveryStats.failed > 0 ? "Inspect errors below" : "All clear"}
              </p>
            </TiltCard>
          </div>

          {events.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)]/80 px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {deliveryOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => { setDeliveryFilter(opt.id); setPage(1); }}
                    className={`rounded-lg border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                      deliveryFilter === opt.id
                        ? "border-[var(--gp-accent)] bg-[var(--gp-accent)]/15 text-[var(--gp-accent)]"
                        : "border-[var(--gp-border)] text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {storeOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => { setStoreFilter(opt.id); setPage(1); }}
                    className={`rounded-lg border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                      storeFilter === opt.id
                        ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
                        : "border-[var(--gp-border)] text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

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
                ? "जब कोई स्टीम, एपिक, एक्सबॉक्स या प्लेस्टेशन कीमत आपकी तय सीमा पर पहुंचेगी, तो वह यहां दिखाई देगी।"
                : "When a monitored Steam, Epic Games, Xbox, or PlayStation price crosses your rule threshold, the dispatch appears here."}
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
              const delivery = getEmailDeliveryBadge(event, lang);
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          style={{ color: badge.accent, borderColor: badge.accent }}
                          className="rounded-md border bg-[var(--gp-bg-elevated)] px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider"
                        >
                          {badge.tag} · {formatStoreName(event.store_product?.store)}
                        </span>
                        <span
                          title={delivery.title}
                          className={`rounded-md border px-2 py-0.5 font-mono-num text-[10px] font-bold ${delivery.cls}`}
                        >
                          {delivery.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono-num text-[10px] text-[var(--gp-muted)]">
                        {event.store_product?.product_url && (
                          <a
                            href={event.store_product.product_url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-[var(--gp-accent)] underline underline-offset-2 hover:brightness-110"
                          >
                            {event.store_product?.store === "epic"
                              ? "Epic ↗"
                              : `${formatStoreName(event.store_product?.store)} ↗`}
                          </a>
                        )}
                        <span>{formatShortDateTime(event.created_at)}</span>
                      </div>
                    </div>

                    <div>
                      <h4 className="font-display truncate text-lg font-bold text-[var(--gp-text)]">
                        <TypewriterText text={game} triggerKey={`${safePage}-${event.id}-${lang}`} duration={0.28} />
                      </h4>
                      <p className="truncate text-xs text-[var(--gp-muted)]">{edition}</p>
                    </div>

                    <p className="text-xs leading-5 text-[var(--gp-text-soft)]">{event.message}</p>
                    {event.email_error && (
                      <p className="rounded-lg border border-red-400/25 bg-red-400/[0.06] px-3 py-1.5 font-mono-num text-[11px] text-red-300">
                        Email error: {event.email_error}
                      </p>
                    )}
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

      {!loading && !error && filteredEvents.length > ALERTS_PAGE_SIZE && (
        <GamePagination
          currentPage={safePage}
          totalPages={totalPages}
          onPageChange={setPage}
          totalItems={filteredEvents.length}
          pageSize={ALERTS_PAGE_SIZE}
          label="COMMS"
        />
      )}
    </div>
  );
}

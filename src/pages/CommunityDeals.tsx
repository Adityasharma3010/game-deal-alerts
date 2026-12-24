import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  deleteCommunityDeal,
  getCommunityDeals,
  submitCommunityDeal,
  toggleCommunityDealVote,
} from "../services/communityDeals";
import { formatMoney, formatShortDate, formatStoreName } from "../services/stores";
import { getRegion, SUPPORTED_REGIONS } from "../services/regions";
import { BlindsButton, TiltCard } from "../components/MotionPrimitives";
import HudSkeleton from "../components/HudSkeleton";
import Select from "../components/Select";
import type { CommunityDeal } from "../types/domain";

interface AutofillItem {
  id?: string | number;
  steamAppId?: string | number;
  title?: string;
  storeUrl?: string;
  currentPrice?: number | null;
  originalPrice?: number | null;
  currency?: string;
}

type SortMode = "hot" | "newest" | "discount";

const STORE_OPTIONS = [
  { id: "steam", label: "Steam" },
  { id: "epic", label: "Epic Games" },
  { id: "xbox", label: "Xbox Store" },
  { id: "ps", label: "PlayStation Store" },
  { id: "other", label: "Other" },
];

export default function CommunityDeals() {
  const [deals, setDeals] = useState<CommunityDeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [storeFilter, setStoreFilter] = useState("all");
  const [sortBy, setSortBy] = useState<SortMode>("hot");
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const [title, setTitle] = useState("");
  const [store, setStore] = useState("steam");
  const [regionCode, setRegionCode] = useState("IN");
  const [price, setPrice] = useState("");
  const [originalPrice, setOriginalPrice] = useState("");
  const [dealUrl, setDealUrl] = useState("");
  const [note, setNote] = useState("");
  const [autofillLoading, setAutofillLoading] = useState(false);
  const [autofillResults, setAutofillResults] = useState<AutofillItem[]>([]);
  const [autofillNote, setAutofillNote] = useState("");

  useEffect(() => {
    let active = true;
    getCommunityDeals()
      .then((rows) => {
        if (active) setDeals(rows);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Unable to load community deals.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleDeals = useMemo(() => {
    const filtered = deals.filter((d) => storeFilter === "all" || d.store === storeFilter);
    if (sortBy === "newest") {
      return [...filtered].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }
    if (sortBy === "discount") {
      return [...filtered].sort((a, b) => (b.discount_percent || 0) - (a.discount_percent || 0));
    }
    return [...filtered].sort(
      (a, b) => b.voteCount - a.voteCount || new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [deals, storeFilter, sortBy]);

  async function handleAutofillSearch() {
    const q = title.trim();
    if (q.length < 2) {
      setAutofillNote("Type at least 2 characters in the title box first.");
      setAutofillResults([]);
      return;
    }
    if (store === "other") {
      setAutofillNote("Auto-fill works for Steam, Epic, Xbox, and PlayStation.");
      setAutofillResults([]);
      return;
    }
    setAutofillLoading(true);
    setAutofillNote("");
    setAutofillResults([]);
    try {
      const endpoint =
        store === "steam"
          ? `/api/steam-search?q=${encodeURIComponent(q)}`
          : store === "epic"
            ? `/api/epic-search?q=${encodeURIComponent(q)}&cc=${encodeURIComponent(regionCode)}`
            : store === "ps"
              ? `/api/xbox-search?store=ps&q=${encodeURIComponent(q)}&cc=${encodeURIComponent(regionCode)}`
              : `/api/xbox-search?q=${encodeURIComponent(q)}&cc=${encodeURIComponent(regionCode)}`;
      const res = await fetch(endpoint);
      const data = (await res.json().catch(() => ({}))) as { error?: string; games?: AutofillItem[] };
      if (!res.ok) throw new Error(data?.error || "Search failed.");
      const list = (data?.games || []).slice(0, 5);
      if (!list.length) {
        setAutofillNote("No matching listings found — you can still fill manually.");
      } else {
        setAutofillResults(list);
      }
    } catch (err) {
      setAutofillNote(err instanceof Error ? err.message : "Auto-fill unavailable right now.");
    } finally {
      setAutofillLoading(false);
    }
  }

  async function handlePickAutofill(item: AutofillItem) {
    setAutofillResults([]);
    setTitle(item.title || title);
    if (item.storeUrl) setDealUrl(item.storeUrl);
    if (item.currentPrice !== null && item.currentPrice !== undefined) {
      setPrice(String(item.currentPrice));
    }
    if (item.originalPrice !== null && item.originalPrice !== undefined && item.originalPrice > (item.currentPrice ?? 0)) {
      setOriginalPrice(String(item.originalPrice));
    } else {
      setOriginalPrice("");
    }
    // For Steam search items, fetch regional details so price & original price auto-populate.
    if (store === "steam" && item.steamAppId && (item.currentPrice === null || item.currentPrice === undefined)) {
      setAutofillLoading(true);
      try {
        const detRes = await fetch(
          `/api/steam-details?appid=${encodeURIComponent(item.steamAppId)}&cc=${encodeURIComponent(regionCode)}`,
        );
        const det = (await detRes.json().catch(() => null)) as {
          editions?: Array<{ currentPrice?: number | null; originalPrice?: number | null }>;
        } | null;
        const ed = det?.editions?.[0];
        if (ed?.currentPrice !== null && ed?.currentPrice !== undefined) {
          setPrice(String(ed.currentPrice));
        }
        if (ed?.originalPrice && ed.originalPrice > (ed.currentPrice ?? 0)) {
          setOriginalPrice(String(ed.originalPrice));
        }
      } catch {
        // leave manual input editable
      } finally {
        setAutofillLoading(false);
      }
    }
    setAutofillNote("Auto-filled! You can tweak any field before posting.");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFormError("");
    try {
      const currency = getRegion(regionCode)?.currency || "INR";
      const created = await submitCommunityDeal({
        title,
        store,
        regionCode,
        currency,
        price,
        originalPrice,
        dealUrl,
        note,
      });
      setDeals((prev) => [created, ...prev]);
      setTitle("");
      setPrice("");
      setOriginalPrice("");
      setDealUrl("");
      setNote("");
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Unable to submit deal.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVote(deal: CommunityDeal) {
    const nextVoted = !deal.hasVoted;
    setDeals((prev) =>
      prev.map((d) =>
        d.id === deal.id
          ? { ...d, hasVoted: nextVoted, voteCount: Math.max(0, d.voteCount + (nextVoted ? 1 : -1)) }
          : d,
      ),
    );
    try {
      await toggleCommunityDealVote(deal.id, deal.hasVoted);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update vote.");
      setDeals((prev) =>
        prev.map((d) =>
          d.id === deal.id ? { ...d, hasVoted: deal.hasVoted, voteCount: deal.voteCount } : d,
        ),
      );
    }
  }

  async function handleDelete(dealId: string) {
    setError("");
    try {
      await deleteCommunityDeal(dealId);
      setDeals((prev) => prev.filter((d) => d.id !== dealId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete deal.");
    }
  }

  const sortOptions: Array<{ id: SortMode; label: string }> = [
    { id: "hot", label: "HOT" },
    { id: "newest", label: "NEWEST" },
    { id: "discount", label: "BIGGEST %" },
  ];

  return (
    <div className="mx-auto max-w-[1520px] space-y-6 p-5 sm:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono-num text-xs font-bold uppercase tracking-[0.22em] text-[var(--gp-accent)]">
            COMMUNITY // SHARED RADAR
          </p>
          <h1 className="font-display mt-1.5 text-3xl font-bold tracking-tight sm:text-4xl">
            Community Deals
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-[var(--gp-muted)]">
            Share verified game discounts spotted across Steam, Epic, Xbox &amp; PlayStation and upvote the best finds.
          </p>
        </div>
        <BlindsButton
          type="button"
          variant="primary"
          onClick={() => setShowForm((v) => !v)}
          className="self-start rounded-xl px-5 py-2.5 text-xs font-bold uppercase tracking-wider sm:self-auto"
        >
          {showForm ? "Close Form" : "+ Submit Deal"}
        </BlindsButton>
      </div>

      {showForm && (
        <TiltCard
          as="form"
          maxTilt={2}
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-[var(--gp-accent-border)] bg-[var(--gp-surface)] p-5 sm:p-6"
        >
          <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--gp-accent)]">
            Post a verified deal
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="flex gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (autofillResults.length) setAutofillResults([]);
                }}
                placeholder="Game title & edition"
                className="gp-input min-w-0 flex-1"
                required
              />
              {store !== "other" && (
                <button
                  type="button"
                  onClick={() => void handleAutofillSearch()}
                  disabled={autofillLoading}
                  title="Search storefront and auto-fill price & link"
                  className="shrink-0 rounded-xl border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] px-3 py-2 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-accent)] transition hover:brightness-110 disabled:opacity-50"
                >
                  {autofillLoading ? "…" : "Auto-Fill"}
                </button>
              )}
            </div>
            <Select
              value={store}
              onChange={(nextVal) => setStore(String(nextVal))}
              ariaLabel="Storefront"
              options={STORE_OPTIONS.map((opt) => ({ value: opt.id, label: opt.label }))}
            />
            <Select
              value={regionCode}
              onChange={(nextVal) => setRegionCode(String(nextVal))}
              searchable
              searchPlaceholder="Search country or currency..."
              ariaLabel="Region"
              options={SUPPORTED_REGIONS.map((r) => ({
                value: r.code,
                label: `${r.name} (${r.currency})`,
              }))}
            />
            <input
              type="text"
              inputMode="decimal"
              value={price}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "" || /^\d*\.?\d{0,2}$/.test(v)) setPrice(v);
              }}
              placeholder={`Deal price (${getRegion(regionCode)?.currency || "INR"})`}
              className="gp-input"
              required
            />
            <input
              type="text"
              inputMode="decimal"
              value={originalPrice}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "" || /^\d*\.?\d{0,2}$/.test(v)) setOriginalPrice(v);
              }}
              placeholder="Original price (optional)"
              className="gp-input"
            />
            <input
              type="url"
              value={dealUrl}
              onChange={(e) => setDealUrl(e.target.value)}
              placeholder="https://store link..."
              className="gp-input"
              required
            />
          </div>
          {autofillResults.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[var(--gp-accent-border)] bg-[var(--gp-bg-elevated)] p-2.5">
              <p className="px-1 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-muted)]">
                Pick a match to auto-fill
              </p>
              {autofillResults.map((item) => (
                <button
                  key={`${store}-${item.id || item.steamAppId || item.title}`}
                  type="button"
                  onClick={() => void handlePickAutofill(item)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-white/[0.06]"
                >
                  <span className="truncate font-semibold text-[var(--gp-text)]">{item.title}</span>
                  <span className="shrink-0 font-mono-num font-bold text-[var(--gp-accent)]">
                    {item.currentPrice !== null && item.currentPrice !== undefined
                      ? formatMoney(item.currentPrice, item.currency || getRegion(regionCode)?.currency || "INR")
                      : "Select ↗"}
                  </span>
                </button>
              ))}
            </div>
          )}
          {autofillNote && (
            <p className="font-mono-num text-[11px] text-[var(--gp-muted)]">{autofillNote}</p>
          )}
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={280}
            placeholder="Optional note (e.g. Ends Sunday, all-time low, requires PS Plus)"
            className="gp-input"
          />
          {formError && (
            <p role="alert" className="rounded-lg border border-red-400/25 bg-red-400/[0.06] px-3 py-2 text-xs text-red-300">
              {formError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <BlindsButton type="submit" variant="primary" disabled={submitting} className="rounded-xl px-5 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50">
              {submitting ? "Posting…" : "Post Deal"}
            </BlindsButton>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-[var(--gp-border)] px-4 py-2.5 font-mono-num text-xs font-bold text-[var(--gp-muted)] hover:text-white"
            >
              Cancel
            </button>
          </div>
        </TiltCard>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)]/80 px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[{ id: "all", label: "ALL" }, ...STORE_OPTIONS.map((s) => ({ id: s.id, label: s.id.toUpperCase() }))].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStoreFilter(opt.id)}
              className={`rounded-lg border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                storeFilter === opt.id
                  ? "border-[var(--gp-accent)] bg-[var(--gp-accent)]/15 text-[var(--gp-accent)]"
                  : "border-[var(--gp-border)] text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {sortOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSortBy(opt.id)}
              className={`rounded-lg border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                sortBy === opt.id
                  ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
                  : "border-[var(--gp-border)] text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <HudSkeleton variant="alerts" />
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-red-400/25 bg-red-400/[0.06] p-6 text-sm text-red-300">
          {error}
        </div>
      ) : visibleDeals.length === 0 ? (
        <TiltCard maxTilt={2} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-10 text-center">
          <p className="font-display text-base font-bold text-[var(--gp-text)]">No community deals posted yet</p>
          <p className="mt-1.5 text-sm text-[var(--gp-muted)]">
            Be the first to share a verified deal using <strong className="text-[var(--gp-accent)]">+ Submit Deal</strong>.
          </p>
        </TiltCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleDeals.map((deal) => (
            <TiltCard
              key={deal.id}
              maxTilt={3}
              style={{ clipPath: "polygon(0 0, calc(100% - 18px) 0, 100% 18px, 100% 100%, 0 100%)" }}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5 transition-colors hover:border-[var(--gp-accent-border)]"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md border border-[var(--gp-accent-border)] bg-[var(--gp-bg-elevated)] px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-accent)]">
                    {formatStoreName(deal.store)} · {deal.region_code}
                  </span>
                  {deal.discount_percent > 0 && (
                    <span className="rounded-md bg-emerald-400/20 px-2 py-0.5 font-mono-num text-[10px] font-extrabold text-emerald-300">
                      -{deal.discount_percent}%
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--gp-text)]">{deal.title}</h2>
                  {deal.note && <p className="mt-1 text-xs leading-5 text-[var(--gp-text-soft)]">{deal.note}</p>}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-3.5 py-2.5">
                  <div className="flex items-baseline gap-2 font-mono-num">
                    <span className="text-lg font-extrabold text-[var(--gp-accent)]">
                      {deal.price === 0 ? "FREE" : formatMoney(deal.price, deal.currency)}
                    </span>
                    {deal.original_price && deal.original_price > deal.price && (
                      <span className="text-xs text-[var(--gp-muted)] line-through">
                        {formatMoney(deal.original_price, deal.currency)}
                      </span>
                    )}
                  </div>
                  <span className="font-mono-num text-[10px] text-[var(--gp-muted)]">
                    {formatShortDate(deal.created_at)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleVote(deal)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono-num text-xs font-bold transition ${
                      deal.hasVoted
                        ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
                        : "border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] text-[var(--gp-muted)] hover:border-[var(--gp-accent)] hover:text-white"
                    }`}
                  >
                    <span>▲</span>
                    {deal.voteCount}
                  </button>

                  <div className="flex items-center gap-2">
                    {deal.isOwner && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(deal.id)}
                        className="rounded-xl border border-red-400/25 px-2.5 py-1.5 font-mono-num text-[10px] font-bold uppercase text-red-300 hover:bg-red-500/10"
                      >
                        Delete
                      </button>
                    )}
                    <a
                      href={deal.deal_url}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl bg-[var(--gp-accent)] px-3.5 py-1.5 font-mono-num text-[11px] font-bold uppercase text-[#041019] transition hover:brightness-110"
                    >
                      Open Deal ↗
                    </a>
                  </div>
                </div>
              </div>
            </TiltCard>
          ))}
        </div>
      )}
    </div>
  );
}

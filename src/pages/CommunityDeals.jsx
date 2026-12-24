import { useEffect, useMemo, useState } from "react";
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

const STORE_OPTIONS = [
  { id: "steam", label: "Steam" },
  { id: "epic", label: "Epic Games" },
  { id: "xbox", label: "Xbox Store" },
  { id: "ps", label: "PlayStation Store" },
  { id: "other", label: "Other" },
];

export default function CommunityDeals() {
  const [deals, setDeals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [storeFilter, setStoreFilter] = useState("all");
  const [sortBy, setSortBy] = useState("hot"); // hot | newest | discount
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

  useEffect(() => {
    let active = true;
    getCommunityDeals()
      .then((rows) => {
        if (active) setDeals(rows);
      })
      .catch((err) => {
        if (active) setError(err?.message || "Unable to load community deals.");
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
      return [...filtered].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    if (sortBy === "discount") {
      return [...filtered].sort((a, b) => (b.discount_percent || 0) - (a.discount_percent || 0));
    }
    return [...filtered].sort(
      (a, b) => b.voteCount - a.voteCount || new Date(b.created_at) - new Date(a.created_at),
    );
  }, [deals, storeFilter, sortBy]);

  async function handleSubmit(event) {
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
      setFormError(err?.message || "Unable to submit deal.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVote(deal) {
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
      setError(err?.message || "Unable to update vote.");
      setDeals((prev) =>
        prev.map((d) =>
          d.id === deal.id ? { ...d, hasVoted: deal.hasVoted, voteCount: deal.voteCount } : d,
        ),
      );
    }
  }

  async function handleDelete(dealId) {
    setError("");
    try {
      await deleteCommunityDeal(dealId);
      setDeals((prev) => prev.filter((d) => d.id !== dealId));
    } catch (err) {
      setError(err?.message || "Unable to delete deal.");
    }
  }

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
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Game title & edition"
              className="gp-input"
              required
            />
            <select
              value={store}
              onChange={(e) => setStore(e.target.value)}
              aria-label="Storefront"
              className="gp-input"
            >
              {STORE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-[#0e1118] text-white">
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={regionCode}
              onChange={(e) => setRegionCode(e.target.value)}
              aria-label="Region"
              className="gp-input"
            >
              {SUPPORTED_REGIONS.map((r) => (
                <option key={r.code} value={r.code} className="bg-[#0e1118] text-white">
                  {r.name} ({r.currency})
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder={`Deal price (${getRegion(regionCode)?.currency || "INR"})`}
              className="gp-input"
              required
            />
            <input
              type="number"
              min="0"
              step="0.01"
              value={originalPrice}
              onChange={(e) => setOriginalPrice(e.target.value)}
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
          {[
            { id: "hot", label: "HOT" },
            { id: "newest", label: "NEWEST" },
            { id: "discount", label: "BIGGEST %" },
          ].map((opt) => (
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

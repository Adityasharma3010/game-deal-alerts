import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { formatMoney, formatStoreName, getMyPriceHistory } from "../services/stores";
import { AnimatedPrice, TiltCard, TypewriterText } from "../components/MotionPrimitives";
import Select from "../components/Select";
import HudSkeleton from "../components/HudSkeleton";
import GamePagination from "../components/GamePagination";
import { useLanguage } from "../context/LanguageContext";
import { localizeCurrency, localizeGameTitle } from "../i18n/translations";

const HISTORY_PAGE_SIZE = 8;

function PriceTrendChart({ points, currency, title, lang = "en" }) {
  const wrapRef = useRef(null);
  const svgRef = useRef(null);
  const tooltipRef = useRef(null);
  const [hoverIdx, setHoverIdx] = useState(null);

  const ordered = useMemo(
    () => [...points].sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at)),
    [points],
  );

  const chartData = useMemo(() => {
    if (!ordered.length) return null;
    const prices = ordered.map((p) => Number(p.price));
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const span = maxPrice - minPrice || Math.max(1, minPrice * 0.12);

    const width = 1100;
    const height = 280;
    const padX = 64;
    const padY = 30;
    const padBottom = 38;
    const innerW = width - padX * 2;
    const innerH = height - padY - padBottom;

    const coords = ordered.map((point, index) => {
      const x = ordered.length === 1 ? width / 2 : padX + (index / (ordered.length - 1)) * innerW;
      const y = maxPrice === minPrice
        ? padY + innerH / 2
        : padY + ((maxPrice - Number(point.price)) / span) * innerH;
      const prevPrice = index > 0 ? Number(ordered[index - 1].price) : null;
      const isChangeNode = index === 0 || index === ordered.length - 1 || Number(point.price) !== prevPrice;
      return { x, y, point, isChangeNode };
    });

    let linePath;
    if (coords.length === 1) {
      linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    } else {
      linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
      for (let i = 1; i < coords.length; i += 1) {
        const prev = coords[i - 1];
        const curr = coords[i];
        const cx = ((prev.x + curr.x) / 2).toFixed(1);
        linePath += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      }
    }

    const baseY = height - padBottom;
    const areaPath = coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY} L ${coords[0].x.toFixed(1)} ${baseY} Z`
      : "";

    const lowY = maxPrice === minPrice
      ? padY + innerH / 2
      : padY + ((maxPrice - minPrice) / span) * innerH;

    return { width, height, padX, padY, padBottom, baseY, minPrice, maxPrice, lowY, coords, linePath, areaPath };
  }, [ordered]);

  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || !chartData || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const line = svg.querySelector(".ph-line");
    const areaClip = svg.querySelector(".ph-area-clip-rect");
    const dots = svg.querySelectorAll(".ph-dot");

    const ctx = gsap.context(() => {
      if (line && chartData.coords.length > 1) {
        const len = line.getTotalLength();
        gsap.fromTo(line, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.0, ease: "power3.out" });
      }
      if (areaClip) {
        gsap.fromTo(areaClip, { attr: { width: 0 } }, { attr: { width: chartData.width }, duration: 1.1, ease: "power2.out" });
      }
      if (dots.length) {
        gsap.from(dots, { scale: 0, autoAlpha: 0, duration: 0.35, stagger: 0.04, delay: 0.2, ease: "back.out(2)" });
      }
    }, svg);
    return () => ctx.revert();
  }, [chartData, currency]);

  useLayoutEffect(() => {
    const tip = tooltipRef.current;
    const svg = svgRef.current;
    const wrap = wrapRef.current;
    if (!tip || !svg || !wrap || hoverIdx === null || !chartData) return;
    const target = chartData.coords[hoverIdx];
    if (!target) return;

    const svgRect = svg.getBoundingClientRect();
    const wrapRect = wrap.getBoundingClientRect();
    const pxX = (svgRect.left - wrapRect.left) + (target.x / chartData.width) * svgRect.width;
    const pxY = (svgRect.top - wrapRect.top) + (target.y / chartData.height) * svgRect.height;

    const placeBelow = target.y < 115;
    const clampedX = Math.min(wrapRect.width - 125, Math.max(125, pxX));
    const finalY = placeBelow ? pxY + 18 : pxY - 18;

    gsap.to(tip, {
      left: clampedX,
      top: finalY,
      yPercent: placeBelow ? 0 : -100,
      xPercent: -50,
      autoAlpha: 1,
      duration: 0.18,
      ease: "power3.out",
    });
  }, [hoverIdx, chartData]);

  if (!chartData) return null;

  const activeNode = hoverIdx !== null ? chartData.coords[hoverIdx] : null;
  const activeGameName = activeNode
    ? localizeGameTitle(activeNode.point.store_product?.game?.title || activeNode.point.store_product?.product_title || title, lang)
    : title;
  const activeEdition = activeNode?.point.store_product?.edition || "";

  function handlePointerMove(e) {
    const svg = svgRef.current;
    if (!svg || !chartData.coords.length) return;
    const rect = svg.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * chartData.width;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < chartData.coords.length; i += 1) {
      const dist = Math.abs(chartData.coords[i].x - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setHoverIdx(bestIdx);
  }

  return (
    <TiltCard maxTilt={1.5} className="relative overflow-hidden rounded-3xl border border-[var(--gp-border-strong)] bg-[var(--gp-surface)] p-5 sm:p-7">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[var(--gp-accent)] via-[var(--gp-accent-2)] to-transparent"
      />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-[var(--gp-accent)]">
            {lang === "hi" ? "लाइव मूल्य टेलीमेट्री" : "TELEMETRY // PRICE WAVE"}
          </span>
          <h3 className="font-display mt-1 text-lg font-bold text-[var(--gp-text)]">
            {title} ({localizeCurrency(currency, lang)})
          </h3>
          <p className="font-mono-num text-xs text-[var(--gp-muted)]">
            {ordered.length} {lang === "hi" ? "स्नैपशॉट · चार्ट पर कर्सर ले जाकर विवरण देखें" : "snapshots · Hover wave to inspect exact drops"}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 font-mono-num text-xs">
          <span className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-3 py-1.5 text-[var(--gp-muted)]">
            {lang === "hi" ? "उच्च:" : "PEAK:"}{" "}
            <strong className="text-[var(--gp-text)]">{formatMoney(chartData.maxPrice, currency)}</strong>
          </span>
          <span className="rounded-xl border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] px-3 py-1.5 text-[var(--gp-accent)]">
            {lang === "hi" ? "न्यूनतम:" : "LOW:"}{" "}
            <strong>{formatMoney(chartData.minPrice, currency)}</strong>
          </span>
        </div>
      </div>

      <div
        ref={wrapRef}
        className="relative w-full select-none"
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverIdx(null)}
      >
        {/* Pixel-Accurate Floating HUD Tooltip */}
        <div
          ref={tooltipRef}
          style={{ opacity: 0, pointerEvents: "none" }}
          className={`absolute z-30 w-60 rounded-2xl border border-[var(--gp-accent)] bg-[var(--gp-surface)]/95 p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.45)] backdrop-blur-md ${
            activeNode ? "block" : "hidden"
          }`}
        >
          {activeNode && (
            <>
              <p className="truncate font-display text-xs font-bold text-[var(--gp-text)]">
                {activeGameName}
              </p>
              {activeEdition && (
                <p className="truncate text-[10px] text-[var(--gp-muted)]">{activeEdition}</p>
              )}
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="font-mono-num text-base font-bold text-[var(--gp-accent)]">
                  {formatMoney(activeNode.point.price, currency)}
                </span>
                {Number(activeNode.point.discount_percent) > 0 && (
                  <span className="rounded-md bg-[var(--gp-accent-2)]/20 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[var(--gp-accent-2)]">
                    -{activeNode.point.discount_percent}%
                  </span>
                )}
              </div>
              <p className="mt-1 font-mono-num text-[10px] text-[var(--gp-muted)]">
                {new Date(activeNode.point.recorded_at).toLocaleString()}
              </p>
              <p className="mt-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[var(--gp-text-soft)]">
                {formatStoreName(activeNode.point.store_product?.store)} · {activeNode.point.store_product?.region_code || "IN"}
              </p>
            </>
          )}
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 0 ${chartData.width} ${chartData.height}`}
          className="aspect-[1100/280] min-h-[220px] w-full overflow-visible"
          role="img"
          aria-label={`Price history chart in ${currency}`}
        >
          <defs>
            <linearGradient id="phAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gp-accent)" stopOpacity="0.34" />
              <stop offset="65%" stopColor="var(--gp-accent-2)" stopOpacity="0.08" />
              <stop offset="100%" stopColor="var(--gp-accent)" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="phLineGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--gp-accent)" />
              <stop offset="100%" stopColor="var(--gp-accent-2)" />
            </linearGradient>
            <clipPath id="phAreaReveal">
              <rect className="ph-area-clip-rect" x="0" y="0" width={chartData.width} height={chartData.height} />
            </clipPath>
          </defs>

          {[0, 0.5, 1].map((frac) => {
            const y = chartData.padY + frac * (chartData.baseY - chartData.padY);
            const val = chartData.maxPrice - frac * (chartData.maxPrice - chartData.minPrice);
            return (
              <g key={frac}>
                <line
                  x1={chartData.padX}
                  y1={y}
                  x2={chartData.width - chartData.padX}
                  y2={y}
                  stroke="var(--gp-border)"
                  strokeDasharray="4 6"
                />
                <text
                  x={chartData.padX - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--gp-muted)"
                  fontSize="11"
                  className="font-mono-num"
                >
                  {Math.round(val)}
                </text>
              </g>
            );
          })}

          <line
            x1={chartData.padX}
            y1={chartData.lowY}
            x2={chartData.width - chartData.padX}
            y2={chartData.lowY}
            stroke="var(--gp-accent-2)"
            strokeWidth="1.2"
            strokeDasharray="6 4"
            opacity="0.65"
          />

          {chartData.areaPath && (
            <path d={chartData.areaPath} fill="url(#phAreaGrad)" clipPath="url(#phAreaReveal)" />
          )}

          {chartData.coords.length > 1 && (
            <path
              className="ph-line"
              d={chartData.linePath}
              fill="none"
              stroke="url(#phLineGrad)"
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {activeNode && (
            <g>
              <line
                x1={activeNode.x}
                y1={chartData.padY}
                x2={activeNode.x}
                y2={chartData.baseY}
                stroke="var(--gp-accent)"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              <circle
                cx={activeNode.x}
                cy={activeNode.y}
                r="11"
                fill="var(--gp-accent-soft)"
                stroke="var(--gp-accent)"
                strokeWidth="1.5"
              />
              <circle
                cx={activeNode.x}
                cy={activeNode.y}
                r="5.5"
                fill="var(--gp-accent-2)"
                stroke="var(--gp-bg)"
                strokeWidth="2"
              />
            </g>
          )}

          {chartData.coords.map(({ x, y, point, isChangeNode }) => (
            isChangeNode ? (
              <circle
                key={point.id}
                className="ph-dot cursor-pointer"
                cx={x}
                cy={y}
                r="4.5"
                fill="var(--gp-accent)"
                stroke="var(--gp-bg)"
                strokeWidth="2"
              />
            ) : null
          ))}

          {ordered.length > 0 && (
            <>
              <text x={chartData.padX} y={chartData.height - 10} fill="var(--gp-muted)" fontSize="11" className="font-mono-num">
                {new Date(ordered[0].recorded_at).toLocaleDateString()}
              </text>
              <text x={chartData.width - chartData.padX} y={chartData.height - 10} textAnchor="end" fill="var(--gp-muted)" fontSize="11" className="font-mono-num">
                {new Date(ordered[ordered.length - 1].recorded_at).toLocaleDateString()}
              </text>
            </>
          )}
        </svg>
      </div>
    </TiltCard>
  );
}

export default function PriceHistory() {
  const { t, lang } = useLanguage();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedRegionCurrency, setSelectedRegionCurrency] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [page, setPage] = useState(1);
  const listRef = useRef(null);

  useEffect(() => {
    let active = true;
    getMyPriceHistory(200)
      .then((rows) => {
        if (!active) return;
        setHistory(rows);
        if (rows.length > 0) {
          const first = rows[0];
          setSelectedRegionCurrency(`${first.store_product?.region_code || "IN"}:${first.currency || "INR"}`);
        }
      })
      .catch((loadError) => { if (active) setError(loadError?.message || "Unable to load price history."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const regionCurrencyOptions = useMemo(() => {
    const map = new Map();
    for (const row of history) {
      const region = row.store_product?.region_code || "IN";
      const currency = row.currency || "INR";
      const key = `${region}:${currency}`;
      if (!map.has(key)) map.set(key, { value: key, label: `${region} (${localizeCurrency(currency, lang)})` });
    }
    return [...map.values()];
  }, [history, lang]);

  const rowsInCurrency = useMemo(() => {
    if (!selectedRegionCurrency) return history;
    return history.filter((row) => `${row.store_product?.region_code || "IN"}:${row.currency || "INR"}` === selectedRegionCurrency);
  }, [history, selectedRegionCurrency]);

  const productOptions = useMemo(() => {
    const map = new Map();
    for (const row of rowsInCurrency) {
      const sp = row.store_product;
      if (!sp?.id || map.has(sp.id)) continue;
      const title = localizeGameTitle(sp.game?.title || sp.product_title || "Unknown game", lang);
      map.set(sp.id, { value: sp.id, label: sp.edition ? `${title} — ${sp.edition}` : title });
    }
    return [...map.values()];
  }, [rowsInCurrency, lang]);

  const activeProductId = useMemo(() => {
    if (selectedProductId && productOptions.some((p) => p.value === selectedProductId)) {
      return selectedProductId;
    }
    return productOptions[0]?.value || "";
  }, [selectedProductId, productOptions]);

  const filteredRows = useMemo(() => {
    if (!activeProductId) return rowsInCurrency;
    return rowsInCurrency.filter((row) => row.store_product?.id === activeProductId);
  }, [rowsInCurrency, activeProductId]);

  const chartProductId = activeProductId;
  const chartPoints = useMemo(
    () => (chartProductId ? rowsInCurrency.filter((r) => r.store_product?.id === chartProductId) : []),
    [rowsInCurrency, chartProductId],
  );
  const chartTitle = productOptions.find((p) => p.value === chartProductId)?.label || "Price trend";

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / HISTORY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(
    () => filteredRows.slice((safePage - 1) * HISTORY_PAGE_SIZE, safePage * HISTORY_PAGE_SIZE),
    [filteredRows, safePage],
  );

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        el.children,
        { autoAlpha: 0.35 },
        { autoAlpha: 1, duration: 0.28, stagger: 0.02, ease: "power2.out", clearProps: "opacity,visibility" },
      );
    }, el);
    return () => ctx.revert();
  }, [safePage, activeProductId, selectedRegionCurrency]);

  const activeCurrency = selectedRegionCurrency.split(":")[1] || filteredRows[0]?.currency || "INR";

  const stats = useMemo(() => {
    if (!filteredRows.length) return null;
    const prices = filteredRows.map((r) => Number(r.price)).filter(Number.isFinite);
    if (!prices.length) return null;
    return {
      latest: Number(filteredRows[0].price),
      lowest: Math.min(...prices),
      highest: Math.max(...prices),
    };
  }, [filteredRows]);

  return (
    <div className="mx-auto max-w-[1520px] space-y-6 p-5 sm:p-8">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="font-mono-num text-xs font-bold uppercase tracking-[0.22em] text-[var(--gp-accent)]">
            {t.priceHistoryKicker}
          </p>
          <h1 className="font-display mt-1.5 text-3xl font-bold tracking-tight sm:text-4xl">
            {t.priceHistoryHeading}
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-[var(--gp-muted)]">{t.priceHistorySub}</p>
        </div>

        {!loading && !error && history.length > 0 && (
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <div className="w-full sm:w-[200px]">
              <Select
                value={selectedRegionCurrency}
                onChange={(val) => { setSelectedRegionCurrency(val); setSelectedProductId(""); setPage(1); }}
                ariaLabel={t.phRegionLabel}
                options={regionCurrencyOptions}
              />
            </div>
            <div className="w-full sm:w-[320px] lg:w-[360px]">
              <Select
                value={activeProductId}
                onChange={(val) => { setSelectedProductId(val); setPage(1); }}
                searchable
                searchPlaceholder={lang === "hi" ? "गेम या एडिशन खोजें..." : "Search game or edition..."}
                ariaLabel={t.phGameLabel}
                options={productOptions}
              />
            </div>
          </div>
        )}
      </div>

      {loading && <HudSkeleton variant="price-history" />}

      {!loading && !error && chartPoints.length > 0 && (
        <PriceTrendChart points={chartPoints} currency={activeCurrency} title={chartTitle} lang={lang} />
      )}

      {!loading && !error && stats && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <TiltCard maxTilt={4} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5">
            <p className="font-mono-num text-xs font-semibold uppercase tracking-wider text-[var(--gp-muted)]">{t.phLatest}</p>
            <div className="mt-2 text-2xl font-bold text-[var(--gp-text)]">
              <AnimatedPrice value={stats.latest} currency={activeCurrency} />
            </div>
          </TiltCard>
          <TiltCard maxTilt={4} className="rounded-2xl border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] p-5">
            <p className="font-mono-num text-xs font-semibold uppercase tracking-wider text-[var(--gp-accent)]">{t.phLowest}</p>
            <div className="mt-2 text-2xl font-bold text-[var(--gp-accent)]">
              <AnimatedPrice value={stats.lowest} currency={activeCurrency} />
            </div>
          </TiltCard>
          <TiltCard maxTilt={4} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5">
            <p className="font-mono-num text-xs font-semibold uppercase tracking-wider text-[var(--gp-muted)]">{t.phHighest}</p>
            <div className="mt-2 text-2xl font-bold text-[var(--gp-text)]">
              <AnimatedPrice value={stats.highest} currency={activeCurrency} />
            </div>
          </TiltCard>
        </section>
      )}

      {!loading && !error && filteredRows.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold">{t.phRecentChecks}</h3>
            <span className="font-mono-num text-xs text-[var(--gp-muted)]">
              {filteredRows.length} {lang === "hi" ? "रिकॉर्ड" : "SNAPSHOTS"}
            </span>
          </div>
          <div ref={listRef} className="grid gap-3 md:grid-cols-2">
            {paginatedRows.map((row, slotIdx) => {
              const sp = row.store_product;
              const title = localizeGameTitle(sp?.game?.title || sp?.product_title || "Tracked game", lang);
              return (
                <div
                  key={`ph-slot-${slotIdx}`}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] px-5 py-4 transition-colors hover:border-[var(--gp-accent-border)]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold text-[var(--gp-text)]">
                      <TypewriterText text={title} triggerKey={`${safePage}-${row.id}`} duration={0.28} />
                    </p>
                    <p className="truncate text-xs text-[var(--gp-muted)]">{sp?.edition || t.editionSteam}</p>
                    <p className="mt-1 font-mono-num text-[10px] text-[var(--gp-muted)]">
                      {sp?.region_code || "IN"} · {new Date(row.recorded_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono-num text-base font-bold text-[var(--gp-accent)]">
                      <AnimatedPrice value={row.price} currency={row.currency} />
                    </div>
                    {Number(row.discount_percent) > 0 && (
                      <span className="mt-1 inline-block rounded-md bg-[var(--gp-accent-2)]/20 px-2 py-0.5 font-mono-num text-[10px] font-bold text-[var(--gp-accent-2)]">
                        -{row.discount_percent}%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {filteredRows.length > HISTORY_PAGE_SIZE && (
            <GamePagination
              currentPage={safePage}
              totalPages={totalPages}
              onPageChange={setPage}
              totalItems={filteredRows.length}
              pageSize={HISTORY_PAGE_SIZE}
              label="TELEMETRY"
            />
          )}
        </section>
      )}
    </div>
  );
}

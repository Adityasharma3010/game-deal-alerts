import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import gsap from "gsap";
import { formatMoney, formatShortDate, formatShortDateTime, formatStoreName, getMyPriceHistory } from "../services/stores";
import { AnimatedPrice, TiltCard, TypewriterText } from "../components/MotionPrimitives";
import Select from "../components/Select";
import HudSkeleton from "../components/HudSkeleton";
import GamePagination from "../components/GamePagination";
import { useLanguage } from "../context/LanguageContext";
import { localizeCurrency, localizeGameTitle, type LanguageCode } from "../i18n/translations";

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

const HISTORY_PAGE_SIZE = 8;
const TIME_RANGES: Array<{ id: string; label: string; days: number | null }> = [
  { id: "7d", label: "7D", days: 7 },
  { id: "30d", label: "30D", days: 30 },
  { id: "90d", label: "90D", days: 90 },
  { id: "180d", label: "6M", days: 180 },
  { id: "365d", label: "1Y", days: 365 },
  { id: "all", label: "ALL", days: null },
];

function PriceTrendChart({
  points,
  currency,
  title,
  lang = "en",
}: {
  points: PriceHistoryRow[];
  currency: string;
  title: string;
  lang?: LanguageCode;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const ordered = useMemo(
    () => [...points].sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()),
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

    let linePath: string;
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
    const line = svg.querySelector<SVGGeometryElement>(".ph-line");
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

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const svg = svgRef.current;
    if (!svg || !chartData || !chartData.coords.length) return;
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
                {formatShortDateTime(activeNode.point.recorded_at)}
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
                {formatShortDate(ordered[0].recorded_at)}
              </text>
              <text x={chartData.width - chartData.padX} y={chartData.height - 10} textAnchor="end" fill="var(--gp-muted)" fontSize="11" className="font-mono-num">
                {formatShortDate(ordered[ordered.length - 1].recorded_at)}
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
  const [history, setHistory] = useState<PriceHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedRegionCurrency, setSelectedRegionCurrency] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [timeRange, setTimeRange] = useState("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    getMyPriceHistory(200)
      .then((rows) => {
        if (!active) return;
        const typed = rows as unknown as PriceHistoryRow[];
        setHistory(typed);
        if (typed.length > 0) {
          const first = typed[0];
          setSelectedRegionCurrency(`${first.store_product?.region_code || "IN"}:${first.currency || "INR"}`);
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load price history.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const regionCurrencyOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string }>();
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
    const map = new Map<string, { value: string; label: string }>();
    for (const row of rowsInCurrency) {
      const sp = row.store_product;
      if (!sp?.id || map.has(sp.id)) continue;
      const title = localizeGameTitle(sp.game?.title || sp.product_title || "Unknown game", lang);
      const storeLabel = formatStoreName(sp.store);
      map.set(sp.id, {
        value: sp.id,
        label: sp.edition ? `${title} — ${sp.edition} · ${storeLabel}` : `${title} · ${storeLabel}`,
      });
    }
    return [...map.values()];
  }, [rowsInCurrency, lang]);

  const activeProductId = useMemo(() => {
    if (selectedProductId && productOptions.some((p) => p.value === selectedProductId)) {
      return selectedProductId;
    }
    return productOptions[0]?.value || "";
  }, [selectedProductId, productOptions]);

  const allProductRows = useMemo(() => {
    if (!activeProductId) return rowsInCurrency;
    return rowsInCurrency.filter((row) => row.store_product?.id === activeProductId);
  }, [rowsInCurrency, activeProductId]);

  const filteredRows = useMemo(() => {
    const rangeDef = TIME_RANGES.find((r) => r.id === timeRange);
    if (!rangeDef?.days) return allProductRows;
    const cutoff = nowMs - rangeDef.days * 86400000;
    return allProductRows.filter((row) => new Date(row.recorded_at).getTime() >= cutoff);
  }, [allProductRows, timeRange, nowMs]);

  const chartProductId = activeProductId;
  const chartPoints = useMemo(() => filteredRows, [filteredRows]);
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

  const activeCurrency = selectedRegionCurrency.split(":")[1] || allProductRows[0]?.currency || "INR";

  const stats = useMemo(() => {
    if (!allProductRows.length) return null;
    const chronological = [...allProductRows].sort(
      (a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime(),
    );
    const prices = chronological.map((r) => Number(r.price)).filter(Number.isFinite);
    if (!prices.length) return null;

    const latestRow = chronological[chronological.length - 1];
    const latest = Number(latestRow.price);
    const latestDiscount = Number(latestRow.discount_percent) || 0;
    const lowest = Math.min(...prices);
    const highest = Math.max(
      ...chronological.flatMap((r) =>
        [Number(r.price), Number(r.original_price)].filter((v) => Number.isFinite(v) && v > 0),
      ),
    );

    let saleCount = 0;
    let saleCycles = 0;
    let maxDiscount = 0;
    let discountSum = 0;
    let lastSaleAt: string | null = null;
    let prevOnSale = false;
    for (const row of chronological) {
      const disc = Number(row.discount_percent) || 0;
      const onSale = disc > 0;
      if (onSale) {
        saleCount += 1;
        discountSum += disc;
        lastSaleAt = row.recorded_at || lastSaleAt;
        if (!prevOnSale) saleCycles += 1;
        if (disc > maxDiscount) maxDiscount = disc;
      }
      prevOnSale = onSale;
    }

    const avgPrice = prices.reduce((sum, p) => sum + p, 0) / prices.length;
    const avgSaleDiscount = saleCount > 0 ? Math.round(discountSum / saleCount) : 0;
    const firstMs = new Date(chronological[0]?.recorded_at || 0).getTime();
    const lastMs = new Date(latestRow?.recorded_at || 0).getTime();
    const daysTracked =
      Number.isFinite(firstMs) && Number.isFinite(lastMs) && lastMs >= firstMs
        ? Math.max(1, Math.round((lastMs - firstMs) / (1000 * 60 * 60 * 24)) + 1)
        : 1;
    const rangeSpan = highest - lowest;
    const positionPct =
      rangeSpan > 0 ? Math.max(0, Math.min(100, Math.round(((latest - lowest) / rangeSpan) * 100))) : 0;
    const savingsVsHighest = Math.max(0, highest - latest);

    const saleRate = Math.round((saleCount / chronological.length) * 100);
    let verdict: { tone: "emerald" | "cyan" | "amber" | "slate"; badge: string; detail: string };
    if (latest <= lowest && latestDiscount > 0) {
      verdict = {
        tone: "emerald",
        badge: lang === "hi" ? "सर्वकालिक न्यूनतम // खरीदें" : "ALL-TIME LOW // BUY NOW",
        detail: `Matches the lowest recorded price (${formatMoney(lowest, activeCurrency)}) at -${latestDiscount}%.`,
      };
    } else if (latestDiscount > 0 && latest <= lowest * 1.1) {
      verdict = {
        tone: "cyan",
        badge: lang === "hi" ? "न्यूनतम के करीब // अच्छा सौदा" : "NEAR LOWEST // GOOD DEAL",
        detail: `Within ${formatMoney(latest - lowest, activeCurrency)} of the lowest recorded price (${formatMoney(lowest, activeCurrency)}).`,
      };
    } else if (latestDiscount > 0 && maxDiscount > latestDiscount) {
      verdict = {
        tone: "amber",
        badge: lang === "hi" ? "सेल में // पहले और सस्ता था" : "ON SALE // CHEAPER BEFORE",
        detail: `Currently -${latestDiscount}%, but previously reached -${maxDiscount}% (${formatMoney(lowest, activeCurrency)}).`,
      };
    } else if (saleCycles > 0) {
      verdict = {
        tone: "slate",
        badge: lang === "hi" ? "सामान्य मूल्य // सेल की प्रतीक्षा करें" : "FULL PRICE // WAIT FOR SALE",
        detail: `Discounted in ${saleCycles} cycle(s) across ${chronological.length} checks, down to ${formatMoney(lowest, activeCurrency)}.`,
      };
    } else {
      verdict = {
        tone: "slate",
        badge: lang === "hi" ? "बेसलाइन ट्रैकिंग" : "BASELINE TRACKING",
        detail: `${chronological.length} snapshot(s) collected — no discounts recorded in this region yet.`,
      };
    }

    return {
      latest,
      latestDiscount,
      lowest,
      highest,
      avgPrice,
      avgSaleDiscount,
      daysTracked,
      lastSaleAt,
      positionPct,
      savingsVsHighest,
      saleCycles,
      saleRate,
      maxDiscount,
      totalChecks: chronological.length,
      verdict,
    };
  }, [allProductRows, activeCurrency, lang]);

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
                onChange={(val) => { setSelectedRegionCurrency(String(val)); setSelectedProductId(""); setPage(1); }}
                ariaLabel={t.phRegionLabel}
                options={regionCurrencyOptions}
              />
            </div>
            <div className="w-full sm:w-[300px] lg:w-[340px]">
              <Select
                value={activeProductId}
                onChange={(val) => { setSelectedProductId(String(val)); setPage(1); }}
                searchable
                searchPlaceholder={lang === "hi" ? "गेम या एडिशन खोजें..." : "Search game or edition..."}
                ariaLabel={t.phGameLabel}
                options={productOptions}
              />
            </div>
            <div className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-1">
              {TIME_RANGES.map((range) => (
                <button
                  key={range.id}
                  type="button"
                  onClick={() => { setTimeRange(range.id); setNowMs(Date.now()); setPage(1); }}
                  className={`rounded-lg px-2.5 py-1.5 font-mono-num text-[11px] font-bold transition ${
                    timeRange === range.id
                      ? "bg-[var(--gp-accent)] text-[#06110e]"
                      : "text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                  }`}
                >
                  {range.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {loading && <HudSkeleton variant="price-history" />}

      {!loading && !error && chartPoints.length > 0 && (
        <PriceTrendChart points={chartPoints} currency={activeCurrency} title={chartTitle} lang={lang} />
      )}

      {!loading && !error && stats && (
        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--gp-border-strong)] bg-[var(--gp-surface)] px-5 py-4 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider ${
                  stats.verdict.tone === "emerald"
                    ? "border-emerald-400/50 bg-emerald-400/15 text-emerald-300"
                    : stats.verdict.tone === "cyan"
                      ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-300"
                      : stats.verdict.tone === "amber"
                        ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                        : "border-[var(--gp-border-strong)] bg-[var(--gp-bg-elevated)] text-[var(--gp-muted)]"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {stats.verdict.badge}
              </span>
              <p className="text-sm text-[var(--gp-text)]">{stats.verdict.detail}</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3 font-mono-num text-xs text-[var(--gp-muted)]">
              <span>
                Best discount:{" "}
                <strong className="text-[var(--gp-accent)]">
                  {stats.maxDiscount > 0 ? `-${stats.maxDiscount}%` : "0%"}
                </strong>
              </span>
              <span>
                On sale:{" "}
                <strong className="text-[var(--gp-text)]">{stats.saleRate}%</strong> of checks
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <TiltCard maxTilt={4} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5">
              <p className="font-mono-num text-xs font-semibold uppercase tracking-wider text-[var(--gp-muted)]">
                {lang === "hi" ? "सेल आवृत्ति" : "SALE FREQUENCY"}
              </p>
              <div className="mt-2 font-mono-num text-2xl font-bold text-[var(--gp-text)]">
                {stats.saleCycles} {stats.saleCycles === 1 ? "cycle" : "cycles"}
              </div>
              <p className="mt-0.5 font-mono-num text-[11px] text-[var(--gp-muted)]">
                across {stats.totalChecks} checks
              </p>
            </TiltCard>
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-muted)]">
                <span>Price Position vs. Recorded Range</span>
                <span className={stats.highest === stats.lowest ? "text-slate-400" : "text-[var(--gp-accent)]"}>
                  {stats.highest === stats.lowest
                    ? "NO CHANGE YET"
                    : stats.positionPct === 0
                      ? "AT LOWEST"
                      : stats.positionPct === 100
                        ? "AT HIGHEST"
                        : `${stats.positionPct}% FROM LOW`}
                </span>
              </div>
              <div className="relative h-2.5 w-full rounded-full bg-[var(--gp-bg-elevated)]">
                {stats.highest === stats.lowest ? (
                  <div className="h-full w-full rounded-full bg-white/[0.08]" />
                ) : (
                  <>
                    <div className="h-full w-full rounded-full bg-gradient-to-r from-emerald-400/75 via-cyan-400/60 to-amber-400/75" />
                    <span
                      aria-hidden="true"
                      style={{ left: `${stats.positionPct}%` }}
                      className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#070a12] bg-white shadow-[0_0_12px_rgba(0,240,255,0.85)] transition-all duration-500"
                    />
                  </>
                )}
              </div>
              <div className="flex items-center justify-between font-mono-num text-[11px] text-[var(--gp-muted)]">
                <span>Low: {formatMoney(stats.lowest, activeCurrency)}</span>
                <span>High: {formatMoney(stats.highest, activeCurrency)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-7">
              <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-3.5 py-2.5">
                <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">Avg Price</p>
                <p className="mt-1 truncate font-mono-num text-sm font-bold text-[var(--gp-text)]">
                  {formatMoney(stats.avgPrice, activeCurrency)}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-3.5 py-2.5">
                <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">Avg Discount</p>
                <p className="mt-1 font-mono-num text-sm font-bold text-emerald-300">
                  {stats.avgSaleDiscount > 0 ? `-${stats.avgSaleDiscount}%` : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-3.5 py-2.5">
                <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">Days Tracked</p>
                <p className="mt-1 font-mono-num text-sm font-bold text-[var(--gp-text)]">{stats.daysTracked}d</p>
              </div>
              <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-3.5 py-2.5">
                <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">Last Sale</p>
                <p className="mt-1 truncate font-mono-num text-xs font-bold text-[var(--gp-text)]">
                  {stats.lastSaleAt ? formatShortDate(stats.lastSaleAt) : "None yet"}
                </p>
              </div>
            </div>
          </div>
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
                      {sp?.region_code || "IN"} · {formatShortDateTime(row.recorded_at)}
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

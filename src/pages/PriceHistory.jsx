import { useEffect, useMemo, useState } from "react";
import { formatMoney, formatStoreName, getMyPriceHistory } from "../services/stores";

function PriceTrendChart({ points, currency }) {
  if (!points.length) return null;
  const ordered = [...points].sort((a, b) => new Date(a.recorded_at) - new Date(b.recorded_at));
  const prices = ordered.map((p) => Number(p.price));
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const span = maxPrice - minPrice || 1;

  const width = 760;
  const height = 220;
  const padX = 24;
  const padY = 24;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = ordered.map((point, index) => {
    const x = ordered.length === 1 ? width / 2 : padX + (index / (ordered.length - 1)) * innerW;
    const y = maxPrice === minPrice
      ? height / 2
      : padY + ((maxPrice - Number(point.price)) / span) * innerH;
    return { x, y, point };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#10131b] p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-white">Price trend ({currency})</h3>
          <p className="text-xs text-slate-500">{ordered.length} recorded snapshots in {currency}</p>
        </div>
        <div className="flex gap-4 text-xs text-slate-400">
          <span>High: <strong className="text-slate-200">{formatMoney(maxPrice, currency)}</strong></span>
          <span>Low: <strong className="text-emerald-300">{formatMoney(minPrice, currency)}</strong></span>
        </div>
      </div>
      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full min-w-[480px]" role="img" aria-label={`Price history chart in ${currency}`}>
          <line x1={padX} y1={padY} x2={width - padX} y2={padY} stroke="rgba(255,255,255,0.06)" strokeDasharray="4 4" />
          <line x1={padX} y1={height / 2} x2={width - padX} y2={height / 2} stroke="rgba(255,255,255,0.06)" strokeDasharray="4 4" />
          <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="rgba(255,255,255,0.06)" strokeDasharray="4 4" />
          {coords.length > 1 && (
            <polyline fill="none" stroke="#34d399" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={polyline} />
          )}
          {coords.map(({ x, y, point }) => (
            <circle key={point.id} cx={x} cy={y} r="4" fill="#34d399" stroke="#0b0f17" strokeWidth="1.5">
              <title>{`${formatMoney(point.price, currency)} on ${new Date(point.recorded_at).toLocaleString()}`}</title>
            </circle>
          ))}
        </svg>
      </div>
    </div>
  );
}

export default function PriceHistory() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedRegionCurrency, setSelectedRegionCurrency] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("all");

  useEffect(() => {
    let active = true;
    getMyPriceHistory(200)
      .then((rows) => {
        if (!active) return;
        setHistory(rows);
        if (rows.length > 0) {
          const first = rows[0];
          const rc = `${first.store_product?.region_code || "IN"}:${first.currency || "INR"}`;
          setSelectedRegionCurrency(rc);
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
      if (!map.has(key)) map.set(key, { key, region, currency });
    }
    return [...map.values()];
  }, [history]);

  const rowsInCurrency = useMemo(() => {
    if (!selectedRegionCurrency) return history;
    return history.filter((row) => `${row.store_product?.region_code || "IN"}:${row.currency || "INR"}` === selectedRegionCurrency);
  }, [history, selectedRegionCurrency]);

  const productOptions = useMemo(() => {
    const map = new Map();
    for (const row of rowsInCurrency) {
      const sp = row.store_product;
      if (!sp?.id || map.has(sp.id)) continue;
      const title = sp.game?.title || sp.product_title || "Unknown game";
      map.set(sp.id, { id: sp.id, label: sp.edition ? `${title} — ${sp.edition}` : title });
    }
    return [...map.values()];
  }, [rowsInCurrency]);

  const filteredRows = useMemo(() => {
    if (selectedProductId === "all") return rowsInCurrency;
    return rowsInCurrency.filter((row) => row.store_product?.id === selectedProductId);
  }, [rowsInCurrency, selectedProductId]);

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
    <div className="mx-auto max-w-[1500px] space-y-6 p-5 sm:p-8">
      <section>
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.22em] text-emerald-400">Market timeline</p>
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Price History<span className="text-emerald-400">.</span></h2>
        <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">Verified Steam price snapshots separated by region and currency.</p>
      </section>

      {!loading && !error && history.length > 0 && (
        <section className="flex flex-wrap gap-4 rounded-2xl border border-white/[0.08] bg-[#10131b] p-4 sm:p-5">
          <div className="min-w-[200px] flex-1">
            <label htmlFor="ph-region" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">Region & currency</label>
            <select
              id="ph-region"
              value={selectedRegionCurrency}
              onChange={(e) => { setSelectedRegionCurrency(e.target.value); setSelectedProductId("all"); }}
              className="w-full rounded-xl border border-white/10 bg-[#11151e] px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400/50"
            >
              {regionCurrencyOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>{opt.region} ({opt.currency})</option>
              ))}
            </select>
          </div>
          <div className="min-w-[240px] flex-[2]">
            <label htmlFor="ph-product" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">Game / edition</label>
            <select
              id="ph-product"
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#11151e] px-3.5 py-2.5 text-sm text-white outline-none focus:border-emerald-400/50"
            >
              <option value="all">All editions in {selectedRegionCurrency.replace(":", " · ")}</option>
              {productOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </div>
        </section>
      )}

      {!loading && !error && stats && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/[0.08] bg-[#10131b] p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Latest price</p>
            <p className="mt-2 text-2xl font-bold text-white">{formatMoney(stats.latest, activeCurrency)}</p>
          </div>
          <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.04] p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Lowest recorded</p>
            <p className="mt-2 text-2xl font-bold text-emerald-200">{formatMoney(stats.lowest, activeCurrency)}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#10131b] p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Highest recorded</p>
            <p className="mt-2 text-2xl font-bold text-slate-200">{formatMoney(stats.highest, activeCurrency)}</p>
          </div>
        </section>
      )}

      {!loading && !error && selectedProductId !== "all" && filteredRows.length > 0 && (
        <PriceTrendChart points={filteredRows} currency={activeCurrency} />
      )}

      <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#10131b]">
        <div className="border-b border-white/[0.07] p-5 sm:p-6">
          <h3 className="text-lg font-semibold">Recent price checks</h3>
          <p className="mt-1 text-sm text-slate-500">Newest snapshots first. Monitoring runs every six hours.</p>
        </div>
        {loading ? <div className="p-8 text-sm text-slate-400" role="status">Loading price history…</div>
          : error ? <div className="p-6 text-sm text-red-300" role="alert">{error}</div>
          : filteredRows.length === 0 ? <div className="p-8"><p className="font-semibold text-slate-200">No price snapshots yet</p><p className="mt-2 text-sm leading-6 text-slate-500">Once the Steam monitor runs, verified prices will appear here.</p></div>
          : <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-white/[0.02] text-xs text-slate-500"><tr><th className="px-6 py-4 font-medium">Game / edition</th><th className="px-6 py-4 font-medium">Region</th><th className="px-6 py-4 font-medium">Store</th><th className="px-6 py-4 font-medium">Current price</th><th className="px-6 py-4 font-medium">Discount</th><th className="px-6 py-4 font-medium">Checked</th></tr></thead><tbody className="divide-y divide-white/[0.05]">{filteredRows.map((row) => <tr key={row.id} className="hover:bg-white/[0.025]"><td className="px-6 py-4"><p className="font-medium text-slate-200">{row.store_product?.game?.title || row.store_product?.product_title || "Unknown game"}</p><p className="mt-1 text-xs text-slate-500">{row.store_product?.edition || "Purchase option"}</p></td><td className="px-6 py-4 text-slate-400">{row.store_product?.region_code || "IN"}</td><td className="px-6 py-4 text-slate-400">{formatStoreName(row.store_product?.store)}</td><td className="px-6 py-4 font-semibold text-slate-100">{formatMoney(row.price, row.currency)}</td><td className="px-6 py-4">{Number(row.discount_percent) > 0 ? <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">-{row.discount_percent}%</span> : <span className="text-slate-500">—</span>}</td><td className="px-6 py-4 text-slate-400">{new Date(row.recorded_at).toLocaleString()}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}

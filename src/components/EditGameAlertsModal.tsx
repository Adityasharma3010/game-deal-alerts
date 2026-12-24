import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import { searchEpicGames, updateTrackedGameRules } from "../services/games";
import { getRegion } from "../services/regions";
import type { AlertRuleInput, RulesByStore, StoreId, TrackedAlertRule, TrackedGame } from "../types/domain";

const STORE_ORDER: StoreId[] = ["steam", "epic", "xbox", "ps"];
const STORE_LABELS: Record<StoreId, string> = {
  steam: "Steam",
  epic: "Epic Games",
  xbox: "Xbox Store",
  ps: "PlayStation",
};

interface StoreConfig {
  targetEnabled: boolean;
  targetPrice: string;
  discountEnabled: boolean;
  discount: string;
  smallerEnabled: boolean;
  smallerDiscount: string;
  firstEnabled: boolean;
}

interface EditGameAlertsModalProps {
  game: TrackedGame;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

function buildStoreConfig(rules: TrackedAlertRule[], store: StoreId): StoreConfig {
  const matching = rules.filter((rule) => rule.store === store || rule.store === "both");
  const find = (type: TrackedAlertRule["type"]) => matching.find((rule) => rule.type === type);
  return {
    targetEnabled: Boolean(find("target_price")?.enabled),
    targetPrice: String(find("target_price")?.targetPrice ?? ""),
    discountEnabled: Boolean(find("minimum_discount")?.enabled),
    discount: String(find("minimum_discount")?.minimumDiscount ?? "10"),
    smallerEnabled: Boolean(find("smaller_deal")?.enabled),
    smallerDiscount: String(find("smaller_deal")?.minimumDiscount ?? "15"),
    firstEnabled: Boolean(find("first_listing")?.enabled),
  };
}

export default function EditGameAlertsModal({ game, onClose, onSaved }: EditGameAlertsModalProps) {
  const selectedStores = useMemo(() => STORE_ORDER, []);
  const region = getRegion(game.gmgRegionCode || "IN");
  const steamCurrency =
    region?.currency ||
    game.rules.find((rule) => rule.store !== "epic" && rule.currency)?.currency ||
    "INR";
  const initialStore: StoreId = game.rules.some((r) => r.store === "steam" || r.store === "both")
    ? "steam"
    : game.rules.some((r) => r.store === "epic")
      ? "epic"
      : game.rules.some((r) => r.store === "xbox")
        ? "xbox"
        : "ps";
  const [activeStore, setActiveStore] = useState<StoreId>(initialStore);
  const [configs, setConfigs] = useState<Record<StoreId, StoreConfig>>(() =>
    Object.fromEntries(STORE_ORDER.map((store) => [store, buildStoreConfig(game.rules, store)])) as Record<
      StoreId,
      StoreConfig
    >,
  );
  const currency = activeStore === "epic" ? "USD" : steamCurrency;
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const conditionRefs = useRef<Array<HTMLLabelElement | null>>([]);
  const closingRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const config = configs[activeStore] || buildStoreConfig([], activeStore);
  const updateConfig = <K extends keyof StoreConfig>(key: K, value: StoreConfig[K]) =>
    setConfigs((current) => ({
      ...current,
      [activeStore]: { ...current[activeStore], [key]: value },
    }));

  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const overlay = overlayRef.current;
    const dialog = dialogRef.current;
    if (!overlay || !dialog) return undefined;
    const ctx = gsap.context(() => {
      gsap.fromTo(overlay, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, ease: "power1.out" });
      gsap.fromTo(dialog, { autoAlpha: 0, y: 18, scale: 0.975 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.34, ease: "power3.out", clearProps: "transform" });
      gsap.fromTo(conditionRefs.current.filter(Boolean), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.28, stagger: 0.055, delay: 0.08, ease: "power2.out", clearProps: "all" });
    });
    return () => ctx.revert();
  }, []);

  function animateClose(callback: () => void = onClose, force = false) {
    if ((busy && !force) || closingRef.current) return;
    closingRef.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !dialogRef.current || !overlayRef.current) {
      callback();
      return;
    }
    gsap.timeline({ onComplete: callback })
      .to(dialogRef.current, { autoAlpha: 0, y: 8, scale: 0.985, duration: 0.16, ease: "power1.in" })
      .to(overlayRef.current, { autoAlpha: 0, duration: 0.14, ease: "power1.in" }, "<0.03");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const rulesByStore: RulesByStore = {};
    let totalRules = 0;
    for (const store of selectedStores) {
      const item = configs[store];
      const storeCur = store === "epic" ? "USD" : steamCurrency;
      const rules: AlertRuleInput[] = [
        ...(item.targetEnabled ? [{ type: "target_price" as const, targetPrice: item.targetPrice }] : []),
        ...(item.discountEnabled ? [{ type: "minimum_discount" as const, minimumDiscount: item.discount }] : []),
        ...(item.smallerEnabled ? [{ type: "smaller_deal" as const, minimumDiscount: item.smallerDiscount }] : []),
        ...(item.firstEnabled ? [{ type: "first_listing" as const }] : []),
      ];
      if (item.targetEnabled && !(Number(item.targetPrice) > 0)) {
        setActiveStore(store);
        setError(`Enter a valid ${storeCur} target price for ${STORE_LABELS[store]}.`);
        return;
      }
      if (item.discountEnabled && !(Number(item.discount) >= 1 && Number(item.discount) <= 100)) {
        setActiveStore(store);
        setError(`The ${STORE_LABELS[store]} discount must be between 1 and 100.`);
        return;
      }
      if (item.smallerEnabled && !(Number(item.smallerDiscount) >= 1 && Number(item.smallerDiscount) <= 100)) {
        setActiveStore(store);
        setError(`The ${STORE_LABELS[store]} smaller deal discount must be between 1 and 100.`);
        return;
      }
      rulesByStore[store] = rules;
      totalRules += rules.length;
    }
    if (totalRules === 0) {
      setError("Keep at least one alert condition enabled on Steam or Epic Games.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      let epicUrl: string | null = null;
      if ((rulesByStore.epic?.length ?? 0) > 0 && !game.rules.some((r) => r.store === "epic")) {
        const epicData = await searchEpicGames(game.title, "US");
        const clean = (s: string | null | undefined) =>
          String(s || "")
            .toLowerCase()
            .replace(/[™®©:–—-]/g, " ")
            .replace(/\b(ultimate|deluxe|premium|complete|definitive|enhanced|edition|goty)\b/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        const a = clean(game.title);
        const words = a.split(" ").filter((w) => w.length >= 3);
        const match = (epicData?.games || []).find((g: { title?: string; storeUrl?: string }) => {
          const b = clean(g.title);
          return b.includes(a) || a.includes(b) || (words.length > 0 && words.every((w) => b.includes(w)));
        });
        if (!match) {
          setActiveStore("epic");
          setError(`"${game.title}" is not available on Epic Games Store.`);
          setBusy(false);
          return;
        }
        epicUrl = match.storeUrl || null;
      }
      await updateTrackedGameRules(game.id, rulesByStore, epicUrl);
      animateClose(() => { onClose(); void onSaved(); }, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update alert rules.");
    } finally {
      setBusy(false);
    }
  }

  const field = "gp-input";
  const label = "flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] p-4";
  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => { if (e.target === e.currentTarget) animateClose(); }}
    >
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="edit-alerts-title" className="my-auto w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-[#10131b] shadow-2xl">
        <header className="border-b border-white/[0.07] p-5">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-400">Alert settings</p>
          <h2 id="edit-alerts-title" className="mt-1 text-xl font-bold text-white">Edit alerts</h2>
          <p className="mt-2 text-sm text-slate-400">{game.title} · {game.edition}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Stores</span>
            <span className="ml-1 text-xs text-slate-400">
              {activeStore === "epic" ? "United States · USD" : `${region?.name || game.gmgRegionCode || "India"} · ${steamCurrency}`}
            </span>
          </div>
          <div className="mt-3 flex gap-2" role="tablist" aria-label="Store alert settings">
            {selectedStores.map((store) => {
              const cfg = configs[store];
              const storeActive = cfg?.targetEnabled || cfg?.discountEnabled || cfg?.smallerEnabled || cfg?.firstEnabled;
              return (
                <button
                  key={store}
                  type="button"
                  role="tab"
                  aria-selected={activeStore === store}
                  onClick={() => { setActiveStore(store); setError(""); }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                    activeStore === store
                      ? "border-emerald-300/40 bg-emerald-300/15 text-emerald-200"
                      : "border-white/10 text-slate-400 hover:text-white"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${storeActive ? "bg-emerald-400" : "bg-slate-600"}`} />
                  {STORE_LABELS[store]}
                </button>
              );
            })}
          </div>
        </header>
        <form onSubmit={save} className="max-h-[65dvh] space-y-3 overflow-y-auto p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{STORE_LABELS[activeStore]} alert conditions</p>
          <label ref={(node) => { conditionRefs.current[0] = node; }} className={label}>
            <input type="checkbox" className="mt-1 accent-emerald-400" checked={config.targetEnabled} onChange={(e) => updateConfig("targetEnabled", e.target.checked)} />
            <span className="flex-1"><span className="block text-sm font-semibold text-slate-100">Target price ({currency})</span>{config.targetEnabled && <span className="mt-3 block"><input aria-label={`${STORE_LABELS[activeStore]} target price in ${currency}`} className={field} type="number" min="0.01" step="0.01" value={config.targetPrice} onChange={(e) => updateConfig("targetPrice", e.target.value)} /></span>}</span>
          </label>
          <label ref={(node) => { conditionRefs.current[1] = node; }} className={label}>
            <input type="checkbox" className="mt-1 accent-emerald-400" checked={config.discountEnabled} onChange={(e) => updateConfig("discountEnabled", e.target.checked)} />
            <span className="flex-1"><span className="block text-sm font-semibold text-slate-100">Minimum discount</span>{config.discountEnabled && <span className="mt-3 block"><input aria-label={`${STORE_LABELS[activeStore]} minimum discount percentage`} className={field} type="number" min="1" max="100" step="1" value={config.discount} onChange={(e) => updateConfig("discount", e.target.value)} /></span>}</span>
          </label>
          <label ref={(node) => { conditionRefs.current[2] = node; }} className={label}>
            <input type="checkbox" className="mt-1 accent-emerald-400" checked={config.smallerEnabled} onChange={(e) => updateConfig("smallerEnabled", e.target.checked)} />
            <span className="flex-1"><span className="block text-sm font-semibold text-slate-100">Smaller deal early ping</span><span className="mt-1 block text-xs text-slate-400">Early alert on smaller discounts separate from your main threshold.</span>{config.smallerEnabled && <span className="mt-3 block"><input aria-label={`${STORE_LABELS[activeStore]} smaller deal percentage`} className={field} type="number" min="1" max="100" step="1" value={config.smallerDiscount} onChange={(e) => updateConfig("smallerDiscount", e.target.value)} /></span>}</span>
          </label>
          <label ref={(node) => { conditionRefs.current[3] = node; }} className={label}>
            <input type="checkbox" className="mt-1 accent-emerald-400" checked={config.firstEnabled} onChange={(e) => updateConfig("firstEnabled", e.target.checked)} />
            <span><span className="block text-sm font-semibold text-slate-100">First verified listing</span><span className="mt-1 block text-xs text-slate-400">Alert when {STORE_LABELS[activeStore]} first verifies this listing.</span></span>
          </label>
          {error && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{error}</p>}
          <footer className="flex justify-end gap-2 pt-2"><button type="button" disabled={busy} onClick={() => animateClose()} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-slate-200">Cancel</button><button disabled={busy} className="rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-[#07110d] disabled:opacity-50">{busy ? "Saving..." : "Save alerts"}</button></footer>
        </form>
      </section>
    </div>
  );
}

import { useEffect, useState } from "react";
import { getMyRegionalPreference, saveMyRegionalPreference, SUPPORTED_REGIONS } from "../services/regions";

export default function Settings() {
  const [regionCode, setRegionCode] = useState("IN");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getMyRegionalPreference()
      .then((preference) => { if (active) setRegionCode(preference.regionCode); })
      .catch((err) => { if (active) setError(err.message || "Unable to load regional settings."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const selectedRegion = SUPPORTED_REGIONS.find((region) => region.code === regionCode);

  async function handleSave(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = await saveMyRegionalPreference(regionCode);
      setMessage(`Default region saved: ${saved.name} (${saved.currency}).`);
    } catch (err) {
      setError(err.message || "Unable to save regional settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">Preferences</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Choose your default storefront country. New tracked games will use this region unless you choose a different region for that game.</p>
      </div>
      <form onSubmit={handleSave} className="max-w-2xl space-y-5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:p-6">
        <div>
          <label htmlFor="default-region" className="mb-2 block text-sm font-semibold text-slate-200">Default storefront region</label>
          <select id="default-region" value={regionCode} disabled={loading || saving} onChange={(event) => setRegionCode(event.target.value)} className="w-full rounded-xl border border-white/10 bg-[#11151e] px-4 py-3 text-sm text-white outline-none transition focus:border-emerald-400/50 disabled:opacity-60">
            {SUPPORTED_REGIONS.map((region) => <option key={region.code} value={region.code}>{region.name} ({region.code}) — {region.currency}</option>)}
          </select>
          <p className="mt-2 text-xs leading-5 text-slate-500">Currency is the expected storefront currency for this region. GamePulse will still verify the currency returned by Steam or GMG before recording a price.</p>
        </div>
        {selectedRegion && <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-4"><p className="text-xs text-slate-400">Selected default</p><p className="mt-1 font-semibold text-emerald-200">{selectedRegion.name} · {selectedRegion.currency}</p></div>}
        {error && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{error}</p>}
        {message && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{message}</p>}
        <button type="submit" disabled={loading || saving} className="rounded-xl bg-emerald-400 px-5 py-3 text-sm font-bold text-[#07110d] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">{loading ? "Loading…" : saving ? "Saving…" : "Save regional preference"}</button>
      </form>
    </section>
  );
}

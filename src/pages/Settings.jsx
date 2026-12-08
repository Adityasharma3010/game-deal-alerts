import { useEffect, useState } from "react";
import { saveMyRegionalPreference, SUPPORTED_REGIONS } from "../services/regions";
import { getMyProfile, updateMyPassword, updateMyProfile } from "../services/profile";

export default function Settings() {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [regionCode, setRegionCode] = useState("IN");
  const [loading, setLoading] = useState(true);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const [savingRegion, setSavingRegion] = useState(false);
  const [regionMessage, setRegionMessage] = useState("");
  const [regionError, setRegionError] = useState("");

  useEffect(() => {
    let active = true;
    getMyProfile()
      .then((profile) => {
        if (!active) return;
        setDisplayName(profile.displayName);
        setEmail(profile.email);
        setRegionCode(profile.regionCode);
      })
      .catch((err) => {
        if (active) setProfileError(err.message || "Unable to load account settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const selectedRegion = SUPPORTED_REGIONS.find((region) => region.code === regionCode);

  async function handleSaveProfile(event) {
    event.preventDefault();
    setSavingProfile(true);
    setProfileError("");
    setProfileMessage("");
    try {
      const result = await updateMyProfile({ displayName, email });
      setProfileMessage(
        result.emailChanged
          ? "Profile saved. Check your new email inbox to confirm your email address change."
          : "Profile information updated.",
      );
    } catch (err) {
      setProfileError(err.message || "Unable to update profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSavePassword(event) {
    event.preventDefault();
    setSavingPassword(true);
    setPasswordError("");
    setPasswordMessage("");
    try {
      await updateMyPassword({ newPassword, confirmPassword });
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("Password updated successfully.");
    } catch (err) {
      setPasswordError(err.message || "Unable to update password.");
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleSaveRegion(event) {
    event.preventDefault();
    setSavingRegion(true);
    setRegionError("");
    setRegionMessage("");
    try {
      const saved = await saveMyRegionalPreference(regionCode);
      setRegionMessage(`Default region saved: ${saved.name} (${saved.currency}).`);
    } catch (err) {
      setRegionError(err.message || "Unable to save regional settings.");
    } finally {
      setSavingRegion(false);
    }
  }

  const inputClass = "w-full rounded-xl border border-white/10 bg-[#11151e] px-4 py-3 text-sm text-white outline-none transition focus:border-emerald-400/50 disabled:opacity-60";

  return (
    <section className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">Account & Preferences</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
          Manage your profile details, password, and default Steam storefront region.
        </p>
      </div>

      <form onSubmit={handleSaveProfile} className="max-w-2xl space-y-5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold text-white">Profile information</h2>
          <p className="mt-1 text-xs text-slate-400">Update your display name or account email address.</p>
        </div>
        <div>
          <label htmlFor="profile-display-name" className="mb-2 block text-sm font-semibold text-slate-200">Display name</label>
          <input
            id="profile-display-name"
            type="text"
            value={displayName}
            disabled={loading || savingProfile}
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder="Your display name"
            className={inputClass}
            required
          />
        </div>
        <div>
          <label htmlFor="profile-email" className="mb-2 block text-sm font-semibold text-slate-200">Email address</label>
          <input
            id="profile-email"
            type="email"
            value={email}
            disabled={loading || savingProfile}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className={inputClass}
            required
          />
          <p className="mt-2 text-xs leading-5 text-slate-500">Changing your email requires confirming the link sent to the new address.</p>
        </div>
        {profileError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{profileError}</p>}
        {profileMessage && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{profileMessage}</p>}
        <button type="submit" disabled={loading || savingProfile} className="rounded-xl bg-emerald-400 px-5 py-3 text-sm font-bold text-[#07110d] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">
          {loading ? "Loading…" : savingProfile ? "Saving…" : "Save profile"}
        </button>
      </form>

      <form onSubmit={handleSavePassword} className="max-w-2xl space-y-5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold text-white">Change password</h2>
          <p className="mt-1 text-xs text-slate-400">Use at least 8 characters for your account password.</p>
        </div>
        <div>
          <label htmlFor="new-password" className="mb-2 block text-sm font-semibold text-slate-200">New password</label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            disabled={loading || savingPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            placeholder="Minimum 8 characters"
            className={inputClass}
            minLength={8}
            required
          />
        </div>
        <div>
          <label htmlFor="confirm-password" className="mb-2 block text-sm font-semibold text-slate-200">Confirm new password</label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            disabled={loading || savingPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Re-enter new password"
            className={inputClass}
            minLength={8}
            required
          />
        </div>
        {passwordError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{passwordError}</p>}
        {passwordMessage && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{passwordMessage}</p>}
        <button type="submit" disabled={loading || savingPassword} className="rounded-xl bg-emerald-400 px-5 py-3 text-sm font-bold text-[#07110d] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">
          {loading ? "Loading…" : savingPassword ? "Updating…" : "Update password"}
        </button>
      </form>

      <form onSubmit={handleSaveRegion} className="max-w-2xl space-y-5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold text-white">Regional preferences</h2>
          <p className="mt-1 text-xs text-slate-400">New tracked games will use this Steam storefront country unless overridden per game.</p>
        </div>
        <div>
          <label htmlFor="default-region" className="mb-2 block text-sm font-semibold text-slate-200">Default storefront region</label>
          <select id="default-region" value={regionCode} disabled={loading || savingRegion} onChange={(event) => setRegionCode(event.target.value)} className={inputClass}>
            {SUPPORTED_REGIONS.map((region) => <option key={region.code} value={region.code}>{region.name} ({region.code}) — {region.currency}</option>)}
          </select>
          <p className="mt-2 text-xs leading-5 text-slate-500">Currency is the expected storefront currency for this region. GamePulse will still verify the currency returned by Steam before recording a price.</p>
        </div>
        {selectedRegion && <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-4"><p className="text-xs text-slate-400">Selected default</p><p className="mt-1 font-semibold text-emerald-200">{selectedRegion.name} · {selectedRegion.currency}</p></div>}
        {regionError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{regionError}</p>}
        {regionMessage && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{regionMessage}</p>}
        <button type="submit" disabled={loading || savingRegion} className="rounded-xl bg-emerald-400 px-5 py-3 text-sm font-bold text-[#07110d] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">
          {loading ? "Loading…" : savingRegion ? "Saving…" : "Save regional preference"}
        </button>
      </form>
    </section>
  );
}

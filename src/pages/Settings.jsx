import { useEffect, useState } from "react";
import { saveMyRegionalPreference, SUPPORTED_REGIONS } from "../services/regions";
import { getMyProfile, updateMyPassword, updateMyProfile } from "../services/profile";
import Select from "../components/Select";
import HudSkeleton from "../components/HudSkeleton";
import { BlindsButton, TiltCard } from "../components/MotionPrimitives";
import { useLanguage } from "../context/LanguageContext";
import { localizeCurrency } from "../i18n/translations";

export default function Settings() {
  const { t, lang } = useLanguage();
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

  const inputClass = "gp-input";

  return (
    <section className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8">
      <div>
        <p className="font-mono-num text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">{t.settingsKicker}</p>
        <h1 className="font-display mt-2 text-3xl font-bold tracking-tight text-white">{t.settingsHeading}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">{t.settingsSub}</p>
      </div>

      {loading ? (
        <HudSkeleton variant="settings" />
      ) : (
        <>
          <TiltCard as="form" maxTilt={3} onSubmit={handleSaveProfile} className="max-w-2xl space-y-5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:p-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">{t.settingsProfileTitle}</h2>
            </div>
            <div>
              <label htmlFor="profile-display-name" className="mb-2 block text-sm font-semibold text-slate-200">Display name</label>
              <input
                id="profile-display-name"
                type="text"
                value={displayName}
                disabled={savingProfile}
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
                disabled={savingProfile}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className={inputClass}
                required
              />
            </div>
            {profileError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{profileError}</p>}
            {profileMessage && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{profileMessage}</p>}
            <BlindsButton type="submit" disabled={savingProfile} className="rounded-xl px-5 py-3 text-sm font-bold">
              {savingProfile ? "Saving…" : t.saveProfileBtn}
            </BlindsButton>
          </TiltCard>

          <TiltCard as="form" maxTilt={3} onSubmit={handleSavePassword} className="max-w-2xl space-y-5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:p-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">{t.settingsPasswordTitle}</h2>
            </div>
            <div>
              <label htmlFor="new-password" className="mb-2 block text-sm font-semibold text-slate-200">New password</label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                disabled={savingPassword}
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
                disabled={savingPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Re-enter new password"
                className={inputClass}
                minLength={8}
                required
              />
            </div>
            {passwordError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{passwordError}</p>}
            {passwordMessage && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{passwordMessage}</p>}
            <BlindsButton type="submit" disabled={savingPassword} className="rounded-xl px-5 py-3 text-sm font-bold">
              {savingPassword ? "Updating…" : t.updatePasswordBtn}
            </BlindsButton>
          </TiltCard>

          <TiltCard as="form" maxTilt={3} onSubmit={handleSaveRegion} className="max-w-2xl space-y-5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:p-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">{t.settingsRegionTitle}</h2>
            </div>
            <div>
              <p className="mb-2 block text-sm font-semibold text-slate-200">Default storefront region</p>
              <Select
                value={regionCode}
                disabled={savingRegion}
                onChange={setRegionCode}
                ariaLabel="Default storefront region"
                options={SUPPORTED_REGIONS.map((region) => ({
                  value: region.code,
                  label: `${region.name} (${region.code}) — ${localizeCurrency(region.currency, lang)}`,
                }))}
              />
            </div>
            {selectedRegion && (
              <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] p-4">
                <p className="text-xs text-slate-400">Selected default</p>
                <p className="mt-1 font-semibold text-emerald-200">{selectedRegion.name} · {localizeCurrency(selectedRegion.currency, lang)}</p>
              </div>
            )}
            {regionError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{regionError}</p>}
            {regionMessage && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{regionMessage}</p>}
            <BlindsButton type="submit" disabled={savingRegion} className="rounded-xl px-5 py-3 text-sm font-bold">
              {savingRegion ? "Saving…" : t.saveRegionBtn}
            </BlindsButton>
          </TiltCard>
        </>
      )}
    </section>
  );
}

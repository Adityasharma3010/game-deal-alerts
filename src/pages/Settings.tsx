import { useEffect, useState, type FormEvent } from "react";
import { saveMyRegionalPreference, SUPPORTED_REGIONS } from "../services/regions";
import {
  getMyProfile,
  sendTestWebhook,
  updateMyDigestPreference,
  updateMyPassword,
  updateMyProfile,
  updateMyWebhookSettings,
} from "../services/profile";
import Select from "../components/Select";
import HudSkeleton from "../components/HudSkeleton";
import { BlindsButton, TiltCard } from "../components/MotionPrimitives";
import { useLanguage } from "../context/LanguageContext";
import { localizeCurrency } from "../i18n/translations";
import {
  clearPsnSessionToken,
  getPsPlusPreference,
  hasPsnSessionToken,
  setPsnSessionToken,
  setPsPlusPreference,
  verifyPsnSessionToken,
} from "../services/psnSession";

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

  const [psPlusEnabled, setPsPlusEnabled] = useState(() => getPsPlusPreference());
  const [psnConnected, setPsnConnected] = useState(() => hasPsnSessionToken());
  const [psnTokenInput, setPsnTokenInput] = useState("");
  const [connectingPsn, setConnectingPsn] = useState(false);
  const [psnMessage, setPsnMessage] = useState("");
  const [psnError, setPsnError] = useState("");

  const [discordWebhookUrl, setDiscordWebhookUrl] = useState("");
  const [telegramBotToken, setTelegramBotToken] = useState("");
  const [telegramChatId, setTelegramChatId] = useState("");
  const [webhookAlertsEnabled, setWebhookAlertsEnabled] = useState(false);
  const [savingWebhooks, setSavingWebhooks] = useState(false);
  const [testingWebhooks, setTestingWebhooks] = useState(false);
  const [webhookMessage, setWebhookMessage] = useState("");
  const [webhookError, setWebhookError] = useState("");

  const [weeklyDigestEnabled, setWeeklyDigestEnabled] = useState(false);
  const [lastDigestSentAt, setLastDigestSentAt] = useState<string | null>(null);
  const [savingDigest, setSavingDigest] = useState(false);
  const [digestMessage, setDigestMessage] = useState("");
  const [digestError, setDigestError] = useState("");

  useEffect(() => {
    let active = true;
    getMyProfile()
      .then((profile) => {
        if (!active) return;
        setDisplayName(profile.displayName);
        setEmail(profile.email);
        setRegionCode(profile.regionCode);
        setDiscordWebhookUrl(profile.discordWebhookUrl || "");
        setTelegramBotToken(profile.telegramBotToken || "");
        setTelegramChatId(profile.telegramChatId || "");
        setWebhookAlertsEnabled(Boolean(profile.webhookAlertsEnabled));
        setWeeklyDigestEnabled(Boolean(profile.weeklyDigestEnabled));
        setLastDigestSentAt(profile.lastDigestSentAt || null);
      })
      .catch((err: unknown) => {
        if (active) setProfileError(err instanceof Error ? err.message : "Unable to load account settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const selectedRegion = SUPPORTED_REGIONS.find((region) => region.code === regionCode);

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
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
      setProfileError(err instanceof Error ? err.message : "Unable to update profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSavePassword(event: FormEvent<HTMLFormElement>) {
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
      setPasswordError(err instanceof Error ? err.message : "Unable to update password.");
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleSaveRegion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingRegion(true);
    setRegionError("");
    setRegionMessage("");
    try {
      const saved = await saveMyRegionalPreference(regionCode);
      setRegionMessage(`Default region saved: ${saved.name} (${saved.currency}).`);
    } catch (err) {
      setRegionError(err instanceof Error ? err.message : "Unable to save regional settings.");
    } finally {
      setSavingRegion(false);
    }
  }

  function handleTogglePsPlus() {
    const next = !psPlusEnabled;
    setPsPlusEnabled(next);
    setPsPlusPreference(next);
    setPsnMessage(next ? "PS Plus price highlighting enabled." : "PS Plus price highlighting disabled.");
    setPsnError("");
  }

  async function handleConnectPsn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConnectingPsn(true);
    setPsnError("");
    setPsnMessage("");
    try {
      await verifyPsnSessionToken(psnTokenInput);
      setPsnSessionToken(psnTokenInput);
      setPsnConnected(true);
      setPsnTokenInput("");
      setPsnMessage("PlayStation session verified for this tab only. Never saved to our database.");
    } catch (err) {
      setPsnError(err instanceof Error ? err.message : "Unable to verify PSN session token.");
    } finally {
      setConnectingPsn(false);
    }
  }

  function handleDisconnectPsn() {
    clearPsnSessionToken();
    setPsnConnected(false);
    setPsnTokenInput("");
    setPsnError("");
    setPsnMessage("PSN session token cleared from this tab.");
  }

  async function handleSaveWebhooks(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingWebhooks(true);
    setWebhookError("");
    setWebhookMessage("");
    try {
      await updateMyWebhookSettings({
        discordWebhookUrl,
        telegramBotToken,
        telegramChatId,
        webhookAlertsEnabled,
      });
      setWebhookMessage(
        webhookAlertsEnabled
          ? "Webhook alert settings saved and enabled."
          : "Webhook alert settings saved (currently paused).",
      );
    } catch (err) {
      setWebhookError(err instanceof Error ? err.message : "Unable to save webhook settings.");
    } finally {
      setSavingWebhooks(false);
    }
  }

  async function handleToggleDigest() {
    const next = !weeklyDigestEnabled;
    setSavingDigest(true);
    setDigestError("");
    setDigestMessage("");
    try {
      await updateMyDigestPreference(next);
      setWeeklyDigestEnabled(next);
      setDigestMessage(next ? "Weekly Deal Digest email enabled." : "Weekly Deal Digest email paused.");
    } catch (err) {
      setDigestError(err instanceof Error ? err.message : "Unable to update digest setting.");
    } finally {
      setSavingDigest(false);
    }
  }

  async function handleTestWebhooks() {
    setTestingWebhooks(true);
    setWebhookError("");
    setWebhookMessage("");
    try {
      const result = await sendTestWebhook({
        discordWebhookUrl,
        telegramBotToken,
        telegramChatId,
      });
      const okMsg = result.sent.length ? `Test alert sent to ${result.sent.join(" & ")}.` : "";
      if (result.errors.length) {
        setWebhookError(result.errors.join(" · "));
      }
      if (okMsg) setWebhookMessage(okMsg);
    } catch (err) {
      setWebhookError(err instanceof Error ? err.message : "Unable to send test alert.");
    } finally {
      setTestingWebhooks(false);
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
                onChange={(nextVal) => setRegionCode(String(nextVal))}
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

          <TiltCard as="form" maxTilt={3} onSubmit={handleConnectPsn} className="max-w-2xl space-y-5 rounded-2xl border border-indigo-400/20 bg-indigo-400/[0.03] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-indigo-300">
                  PlayStation Store · Dynamic Pricing
                </p>
                <h2 className="font-display mt-1 text-lg font-semibold text-white">
                  Session-only PSN Account Pricing
                </h2>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider ${
                  psnConnected
                    ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
                    : "border-white/15 bg-white/[0.04] text-slate-300"
                }`}
              >
                {psnConnected ? "Connected (This Tab)" : "Public Pricing"}
              </span>
            </div>

            <p className="text-xs leading-5 text-slate-400">
              Sony uses dynamic pricing on PlayStation Store, so logged-in prices can differ from public listings.
              Your optional <code className="text-indigo-200">npsso</code> token stays strictly in this browser tab&apos;s
              <code className="text-indigo-200"> sessionStorage</code> — it is <strong className="text-slate-200">never stored in our database</strong>,
              never logged, and automatically wiped when you close the tab. Background 6h alert emails always check public prices.
            </p>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
              <div>
                <p className="text-sm font-semibold text-slate-200">I have PS Plus</p>
                <p className="text-xs text-slate-400">Prefer PS Plus discount prices when exposed by PlayStation Store.</p>
              </div>
              <input
                type="checkbox"
                checked={psPlusEnabled}
                onChange={handleTogglePsPlus}
                className="h-4 w-4 accent-indigo-400"
              />
            </label>

            {!psnConnected ? (
              <div className="space-y-3">
                <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-400">
                  <li>Sign in at <a href="https://store.playstation.com" target="_blank" rel="noreferrer" className="text-indigo-300 underline underline-offset-2">store.playstation.com</a>.</li>
                  <li>Open <a href="https://ca.account.sony.com/api/v1/ssocookie" target="_blank" rel="noreferrer" className="text-indigo-300 underline underline-offset-2">ca.account.sony.com/api/v1/ssocookie</a> and copy the <code className="text-slate-200">npsso</code> value.</li>
                  <li>Paste it below to verify live account pricing for this tab only.</li>
                </ol>
                <div>
                  <label htmlFor="psn-npsso-input" className="mb-2 block text-sm font-semibold text-slate-200">
                    Optional PSN session token (npsso)
                  </label>
                  <input
                    id="psn-npsso-input"
                    type="password"
                    autoComplete="off"
                    value={psnTokenInput}
                    disabled={connectingPsn}
                    onChange={(event) => setPsnTokenInput(event.target.value)}
                    placeholder="Paste your 64-character npsso value"
                    className={inputClass}
                  />
                </div>
                <p className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[11px] leading-4 text-amber-200">
                  Security note: Sony does not offer a read-only OAuth scope. Only paste an npsso token on devices you trust — you can leave this blank and still use public pricing with direct PS Store links.
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] p-4 text-xs text-emerald-200">
                Active for this browser tab only. PlayStation Store search &amp; Compare will attempt to fetch your personalized account price in memory without saving any data.
              </div>
            )}

            {psnError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{psnError}</p>}
            {psnMessage && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{psnMessage}</p>}

            <div className="flex flex-wrap gap-3">
              {!psnConnected ? (
                <BlindsButton type="submit" disabled={connectingPsn || !psnTokenInput.trim()} className="rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50">
                  {connectingPsn ? "Verifying…" : "Verify & Connect (Tab Only)"}
                </BlindsButton>
              ) : (
                <button
                  type="button"
                  onClick={handleDisconnectPsn}
                  className="rounded-xl border border-red-400/30 bg-red-400/10 px-5 py-3 text-sm font-bold text-red-200 transition hover:bg-red-400/20"
                >
                  Disconnect &amp; Clear Token
                </button>
              )}
            </div>
          </TiltCard>

          <TiltCard as="form" maxTilt={3} onSubmit={handleSaveWebhooks} className="max-w-2xl space-y-5 rounded-2xl border border-cyan-400/20 bg-cyan-400/[0.03] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">
                  Instant Channels · Alongside Email
                </p>
                <h2 className="font-display mt-1 text-lg font-semibold text-white">
                  Discord &amp; Telegram Webhook Alerts
                </h2>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider ${
                  webhookAlertsEnabled
                    ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
                    : "border-white/15 bg-white/[0.04] text-slate-300"
                }`}
              >
                {webhookAlertsEnabled ? "Enabled" : "Paused"}
              </span>
            </div>

            <p className="text-xs leading-5 text-slate-400">
              Receive real-time deal notifications in a Discord channel or Telegram chat whenever a tracked alert triggers during the 6-hour sweep.
            </p>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
              <div>
                <p className="text-sm font-semibold text-slate-200">Enable webhook alerts</p>
                <p className="text-xs text-slate-400">Dispatch triggered alerts to your configured Discord / Telegram channels.</p>
              </div>
              <input
                type="checkbox"
                checked={webhookAlertsEnabled}
                onChange={(e) => setWebhookAlertsEnabled(e.target.checked)}
                className="h-4 w-4 accent-cyan-400"
              />
            </label>

            <div>
              <label htmlFor="discord-webhook-url" className="mb-2 block text-sm font-semibold text-slate-200">
                Discord Webhook URL
              </label>
              <input
                id="discord-webhook-url"
                type="url"
                value={discordWebhookUrl}
                disabled={savingWebhooks || testingWebhooks}
                onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className={inputClass}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="telegram-bot-token" className="mb-2 block text-sm font-semibold text-slate-200">
                  Telegram Bot Token
                </label>
                <input
                  id="telegram-bot-token"
                  type="password"
                  autoComplete="off"
                  value={telegramBotToken}
                  disabled={savingWebhooks || testingWebhooks}
                  onChange={(e) => setTelegramBotToken(e.target.value)}
                  placeholder="123456:ABC-DEF..."
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="telegram-chat-id" className="mb-2 block text-sm font-semibold text-slate-200">
                  Telegram Chat ID
                </label>
                <input
                  id="telegram-chat-id"
                  type="text"
                  value={telegramChatId}
                  disabled={savingWebhooks || testingWebhooks}
                  onChange={(e) => setTelegramChatId(e.target.value)}
                  placeholder="e.g. 987654321 or -100..."
                  className={inputClass}
                />
              </div>
            </div>

            {webhookError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{webhookError}</p>}
            {webhookMessage && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{webhookMessage}</p>}

            <div className="flex flex-wrap gap-3">
              <BlindsButton type="submit" disabled={savingWebhooks || testingWebhooks} className="rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50">
                {savingWebhooks ? "Saving…" : "Save Webhook Settings"}
              </BlindsButton>
              <button
                type="button"
                disabled={testingWebhooks || savingWebhooks || (!discordWebhookUrl.trim() && !(telegramBotToken.trim() && telegramChatId.trim()))}
                onClick={() => void handleTestWebhooks()}
                className="rounded-xl border border-cyan-400/35 bg-cyan-400/10 px-5 py-3 text-sm font-bold text-cyan-200 transition hover:bg-cyan-400/20 disabled:opacity-50"
              >
                {testingWebhooks ? "Sending…" : "Send Test Alert"}
              </button>
            </div>
          </TiltCard>

          <TiltCard maxTilt={3} className="max-w-2xl space-y-4 rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.03] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300">
                  Sunday Summary · Resend Email
                </p>
                <h2 className="font-display mt-1 text-lg font-semibold text-white">
                  Weekly Deal Digest
                </h2>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider ${
                  weeklyDigestEnabled
                    ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
                    : "border-white/15 bg-white/[0.04] text-slate-300"
                }`}
              >
                {weeklyDigestEnabled ? "Subscribed" : "Off"}
              </span>
            </div>

            <p className="text-xs leading-5 text-slate-400">
              Get a single Sunday email recapping up to 15 of your best triggered deals from the past 7 days across Steam, Epic, Xbox, and PlayStation.
            </p>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5">
              <div>
                <p className="text-sm font-semibold text-slate-200">Send weekly deal digest email</p>
                <p className="text-xs text-slate-400">
                  {lastDigestSentAt
                    ? `Last sent: ${new Date(lastDigestSentAt).toLocaleDateString()}`
                    : "Automatically dispatched once per week on Sundays."}
                </p>
              </div>
              <input
                type="checkbox"
                checked={weeklyDigestEnabled}
                disabled={savingDigest}
                onChange={() => void handleToggleDigest()}
                className="h-4 w-4 accent-emerald-400"
              />
            </label>

            {digestError && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300">{digestError}</p>}
            {digestMessage && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] p-3 text-sm text-emerald-200">{digestMessage}</p>}
          </TiltCard>
        </>
      )}
    </section>
  );
}

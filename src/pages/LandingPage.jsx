import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import GamePulseLogo from "../components/GamePulseLogo";
import CyberBackdrop from "../components/CyberBackdrop";
import {
  AnimatedPrice,
  BlindsButton,
  LanguageSwitch,
  ThemeToggle,
  TiltCard,
  TypewriterText,
} from "../components/MotionPrimitives";
import { useLanguage } from "../context/LanguageContext";
import { localizeCurrency, localizeGameTitle } from "../i18n/translations";
import { formatShortDate } from "../services/stores";
import { getRegion, SUPPORTED_REGIONS } from "../services/regions";
import "./LandingPage.css";

gsap.registerPlugin(ScrollTrigger);

const TELEMETRY_TICKER = [
  "STEAM + EPIC LIVE",
  "42+ NATIVE CURRENCIES",
  "ZERO FAKE CONVERSIONS",
  "WEEKLY EPIC FREE DROPS",
  "ALL-TIME LOW VERDICTS",
  "SMALLER DEAL EARLY PINGS",
  "STEAM VS EPIC COMPARE",
  "6H AUTOMATED SCANS",
];

const TIMEZONE_TO_REGION = {
  "Asia/Kolkata": "IN", "Asia/Calcutta": "IN",
  "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US",
  "Europe/Berlin": "DE", "Europe/London": "GB", "Asia/Tokyo": "JP", "America/Toronto": "CA",
  "Australia/Sydney": "AU", "Asia/Singapore": "SG", "America/Sao_Paulo": "BR", "Asia/Seoul": "KR",
  "Europe/Paris": "FR", "Europe/Warsaw": "PL", "Europe/Stockholm": "SE", "Asia/Dubai": "AE",
};

function detectBrowserSteamRegion() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const tzCode = TIMEZONE_TO_REGION[tz];
    if (tzCode && SUPPORTED_REGIONS.some((r) => r.code === tzCode)) return tzCode;

    const locales = [navigator.language, ...(navigator.languages || [])].filter(Boolean);
    for (const loc of locales) {
      const match = String(loc).match(/[-_]([A-Za-z]{2})$/);
      const code = match?.[1]?.toUpperCase();
      if (code && SUPPORTED_REGIONS.some((r) => r.code === code)) return code;
    }
  } catch { /* ignore Intl/navigator errors */ }
  return "IN";
}

const FALLBACK_DEALS = {
  IN: [
    { id: "fb-in-1", title: "Red Dead Redemption 2", edition: "Steam Storefront", price: 1055, originalPrice: 3199, currency: "INR", discountPercent: 67, platform: "steam" },
    { id: "fb-in-2", title: "Grand Theft Auto V", edition: "Steam Storefront", price: 990, originalPrice: 2320, currency: "INR", discountPercent: 57, platform: "steam" },
    { id: "fb-in-3", title: "Cyberpunk 2077", edition: "Steam Storefront", price: 1799, originalPrice: 3599, currency: "INR", discountPercent: 50, platform: "steam" },
    { id: "fb-in-4", title: "Elden Ring", edition: "Steam Storefront", price: 2999, originalPrice: 3999, currency: "INR", discountPercent: 25, platform: "steam" },
  ],
  US: [
    { id: "fb-us-1", title: "Red Dead Redemption 2", edition: "Steam Storefront", price: 19.79, originalPrice: 59.99, currency: "USD", discountPercent: 67, platform: "steam" },
    { id: "fb-us-2", title: "Grand Theft Auto V", edition: "Steam Storefront", price: 14.98, originalPrice: 29.99, currency: "USD", discountPercent: 50, platform: "steam" },
    { id: "fb-us-3", title: "Cyberpunk 2077", edition: "Steam Storefront", price: 29.99, originalPrice: 59.99, currency: "USD", discountPercent: 50, platform: "steam" },
    { id: "fb-us-4", title: "Elden Ring", edition: "Steam Storefront", price: 41.99, originalPrice: 59.99, currency: "USD", discountPercent: 30, platform: "steam" },
  ],
  DE: [
    { id: "fb-de-1", title: "Red Dead Redemption 2", edition: "Steam Storefront", price: 19.79, originalPrice: 59.99, currency: "EUR", discountPercent: 67, platform: "steam" },
    { id: "fb-de-2", title: "Grand Theft Auto V", edition: "Steam Storefront", price: 14.98, originalPrice: 29.99, currency: "EUR", discountPercent: 50, platform: "steam" },
    { id: "fb-de-3", title: "Cyberpunk 2077", edition: "Steam Storefront", price: 29.99, originalPrice: 59.99, currency: "EUR", discountPercent: 50, platform: "steam" },
    { id: "fb-de-4", title: "Elden Ring", edition: "Steam Storefront", price: 41.99, originalPrice: 59.99, currency: "EUR", discountPercent: 30, platform: "steam" },
  ],
  GB: [
    { id: "fb-gb-1", title: "Red Dead Redemption 2", edition: "Steam Storefront", price: 17.99, originalPrice: 54.99, currency: "GBP", discountPercent: 67, platform: "steam" },
    { id: "fb-gb-2", title: "Grand Theft Auto V", edition: "Steam Storefront", price: 12.99, originalPrice: 24.99, currency: "GBP", discountPercent: 48, platform: "steam" },
    { id: "fb-gb-3", title: "Cyberpunk 2077", edition: "Steam Storefront", price: 24.99, originalPrice: 49.99, currency: "GBP", discountPercent: 50, platform: "steam" },
    { id: "fb-gb-4", title: "Elden Ring", edition: "Steam Storefront", price: 34.99, originalPrice: 49.99, currency: "GBP", discountPercent: 30, platform: "steam" },
  ],
};

export default function LandingPage({ session = null }) {
  const { t, lang, registerLogoTap } = useLanguage();
  const rootRef = useRef(null);
  const headerRef = useRef(null);
  const marqueeTlRef = useRef([]);
  const matrixRef = useRef(null);
  const regionRailRef = useRef(null);
  const regionPillRef = useRef(null);
  const loadoutRailRef = useRef(null);
  const loadoutPillRef = useRef(null);
  const loadoutCardRef = useRef(null);
  const loadoutScanRef = useRef(null);

  const detectedRegion = useMemo(() => detectBrowserSteamRegion(), []);
  const matrixRegionTabs = useMemo(() => {
    const baseCodes = [detectedRegion, "IN", "US", "DE", "GB"];
    const uniqueCodes = [...new Set(baseCodes)].slice(0, 4);
    return uniqueCodes.map((code) => {
      const fromT = t.regionTabs.find((tab) => tab.code === code);
      if (fromT) return fromT;
      const info = getRegion(code);
      return { code, label: `${info?.name || code} · ${info?.currency || "USD"}`, currency: info?.currency || "USD" };
    });
  }, [detectedRegion, t.regionTabs]);

  const [activeRegion, setActiveRegion] = useState(detectedRegion);
  const [activeLoadout, setActiveLoadout] = useState("PC");
  const [dealsByRegion, setDealsByRegion] = useState(FALLBACK_DEALS);
  const [epicFree, setEpicFree] = useState({ currentFree: [], upcomingFree: [] });
  const [dealsSource, setDealsSource] = useState("fallback");

  useEffect(() => {
    let active = true;
    fetch(`/api/top-deals?cc=${encodeURIComponent(activeRegion)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active || !payload?.deals?.length) return;
        setDealsByRegion((prev) => ({ ...prev, [activeRegion]: payload.deals }));
        setDealsSource("live");
      })
      .catch(() => { /* Keep fallback regional showcase when offline */ });
    return () => { active = false; };
  }, [activeRegion]);

  useEffect(() => {
    let active = true;
    fetch(`/api/epic-free-games?cc=${encodeURIComponent(activeRegion)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active || !payload) return;
        setEpicFree({
          currentFree: payload.currentFree || [],
          upcomingFree: payload.upcomingFree || [],
        });
      })
      .catch(() => { /* keep previous or empty state */ });
    return () => { active = false; };
  }, [activeRegion]);

  useLayoutEffect(() => {
    const rail = regionRailRef.current;
    const pill = regionPillRef.current;
    if (!rail || !pill) return;
    const btn = rail.querySelector(`[data-region-tab="${activeRegion}"]`);
    if (!btn) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(pill, { x: btn.offsetLeft, width: btn.offsetWidth });
      return;
    }
    gsap.to(pill, { x: btn.offsetLeft, width: btn.offsetWidth, duration: 0.38, ease: "back.out(1.6)" });
  }, [activeRegion, lang]);

  useLayoutEffect(() => {
    const rail = loadoutRailRef.current;
    const pill = loadoutPillRef.current;
    if (!rail || !pill) return;
    const btn = rail.querySelector(`[data-loadout-tab="${activeLoadout}"]`);
    if (!btn) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(pill, { x: btn.offsetLeft, width: btn.offsetWidth });
      return;
    }
    gsap.to(pill, { x: btn.offsetLeft, width: btn.offsetWidth, duration: 0.36, ease: "back.out(1.6)" });
  }, [activeLoadout, lang]);

  function handleRegionSwitch(code) {
    if (code === activeRegion) return;
    setActiveRegion(code);
    if (matrixRef.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(
        matrixRef.current.querySelectorAll(".lp-deal-card"),
        { y: 20, rotateY: -18, scale: 0.93, autoAlpha: 0.25 },
        { y: 0, rotateY: 0, scale: 1, autoAlpha: 1, duration: 0.45, stagger: 0.06, ease: "power4.out", clearProps: "transform,opacity,visibility" },
      );
    }
  }

  function handleLoadoutSwitch(key) {
    if (key === activeLoadout) return;
    setActiveLoadout(key);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (loadoutScanRef.current) {
      gsap.fromTo(
        loadoutScanRef.current,
        { yPercent: -10, autoAlpha: 0.9 },
        { yPercent: 110, autoAlpha: 0, duration: 0.45, ease: "power2.inOut" },
      );
    }
    if (loadoutCardRef.current) {
      gsap.fromTo(
        loadoutCardRef.current,
        { rotateX: -8, scale: 0.97 },
        { rotateX: 0, scale: 1, duration: 0.42, ease: "back.out(1.6)", clearProps: "transform" },
      );
    }
  }

  function scrollToSection(e, selector) {
    e.preventDefault();
    const target = document.querySelector(selector);
    if (!target) return;
    const top = target.getBoundingClientRect().top + window.scrollY - 72;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      window.scrollTo(0, top);
      return;
    }
    const obj = { y: window.scrollY };
    gsap.to(obj, {
      y: top,
      duration: 0.85,
      ease: "power3.inOut",
      onUpdate: () => window.scrollTo(0, obj.y),
    });
  }

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(root.querySelectorAll("[data-hero], [data-deck-card], [data-stage], [data-bento], [data-platform]"), {
        clearProps: "opacity,transform,visibility",
      });
      return undefined;
    }

    const ctx = gsap.context(() => {
      if (headerRef.current) {
        ScrollTrigger.create({
          trigger: root,
          start: "top -48",
          onEnter: () => gsap.to(headerRef.current, { paddingTop: 8, paddingBottom: 8, boxShadow: "0 12px 36px rgba(0, 240, 255, 0.14)", duration: 0.3, ease: "power2.out" }),
          onLeaveBack: () => gsap.to(headerRef.current, { paddingTop: 14, paddingBottom: 14, boxShadow: "none", duration: 0.3, ease: "power2.out" }),
        });
      }
      // Top Scroll-Linked Progress Bar
      gsap.fromTo(
        ".lp-scroll-progress",
        { scaleX: 0 },
        {
          scaleX: 1,
          ease: "none",
          scrollTrigger: { trigger: root, start: "top top", end: "bottom bottom", scrub: true },
        },
      );

      // Hero 3D Kinetic Entrance
      const heroTl = gsap.timeline({ defaults: { ease: "expo.out" } });
      heroTl
        .from("[data-hero='tag']", { x: -48, scale: 0.85, skewX: -14, autoAlpha: 0, duration: 0.55 })
        .from("[data-hero='line']", {
          yPercent: 135,
          rotateX: -58,
          skewY: 5,
          scale: 1.15,
          autoAlpha: 0,
          duration: 0.95,
          stagger: 0.12,
          transformOrigin: "50% 100%",
        }, "-=0.3")
        .from("[data-hero='sub']", { y: 26, rotateX: 18, autoAlpha: 0, duration: 0.6 }, "-=0.55")
        .from("[data-hero='cta']", { y: 22, scale: 0.86, autoAlpha: 0, duration: 0.55, ease: "back.out(1.8)" }, "-=0.4")
        .from("[data-hero='stat']", {
          y: 30,
          scale: 0.72,
          rotateX: 28,
          autoAlpha: 0,
          duration: 0.75,
          stagger: 0.08,
          ease: "elastic.out(1, 0.58)",
        }, "-=0.35")
        .from("[data-deck-card]", {
          x: 110,
          y: 48,
          rotateY: 38,
          rotateZ: 16,
          scale: 0.74,
          autoAlpha: 0,
          duration: 0.9,
          stagger: 0.13,
          ease: "back.out(1.8)",
          clearProps: "opacity,visibility",
        }, "-=0.72");

      gsap.to("[data-deck-card]", {
        y: "-=10",
        rotateZ: (i) => (i % 2 === 0 ? 1.8 : -1.8),
        duration: 2.4,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
        stagger: 0.28,
      });

      // Scroll-scrubbed 3D depth separation on Hero
      gsap.to(".lp-hero-left", {
        y: -48,
        rotateX: 6,
        ease: "none",
        scrollTrigger: { trigger: ".lp-hero-split", start: "top top", end: "bottom top", scrub: 0.6 },
      });
      gsap.to(".lp-hero-deck", {
        y: -84,
        rotateY: -10,
        ease: "none",
        scrollTrigger: { trigger: ".lp-hero-split", start: "top top", end: "bottom top", scrub: 0.6 },
      });

      const tlTop = gsap.to(".lp-ticker-track--top", { xPercent: -50, duration: 26, ease: "none", repeat: -1 });
      const tlBottom = gsap.fromTo(
        ".lp-ticker-track--bottom",
        { xPercent: -50 },
        { xPercent: 0, duration: 30, ease: "none", repeat: -1 },
      );
      marqueeTlRef.current = [tlTop, tlBottom];

      const skewTop = gsap.quickTo(".lp-ticker-track--top", "skewX", { duration: 0.28, ease: "power3.out" });
      const skewBottom = gsap.quickTo(".lp-ticker-track--bottom", "skewX", { duration: 0.28, ease: "power3.out" });
      ScrollTrigger.create({
        trigger: root,
        start: "top top",
        end: "bottom bottom",
        onUpdate: (self) => {
          const v = Math.max(-12, Math.min(12, self.getVelocity() / -180));
          skewTop(v);
          skewBottom(-v);
        },
      });

      // Holographic Trading-Card Deal Flip-In on Regional Matrix
      gsap.from(".lp-deal-card", {
        y: 64,
        rotateY: 72,
        rotateX: 16,
        scale: 0.78,
        autoAlpha: 0,
        transformPerspective: 1000,
        transformOrigin: "left center",
        duration: 0.85,
        stagger: 0.09,
        ease: "back.out(1.7)",
        clearProps: "transform,opacity,visibility",
        scrollTrigger: { trigger: "#deals", start: "top 80%", once: true },
      });

      // Epic Showcase Cyber Clip-Path Wipe + 3D Pop
      gsap.fromTo(
        ".lp-epic-shell",
        { clipPath: "inset(0 100% 0 0)", autoAlpha: 0.4 },
        {
          clipPath: "inset(0 0% 0 0)",
          autoAlpha: 1,
          duration: 0.95,
          ease: "expo.inOut",
          clearProps: "clipPath",
          scrollTrigger: { trigger: ".lp-epic-section", start: "top 84%", once: true },
        },
      );

      gsap.from("[data-epic-card]", {
        y: 72,
        rotateX: 28,
        rotateY: -18,
        scale: 0.78,
        autoAlpha: 0,
        duration: 0.9,
        stagger: 0.11,
        ease: "expo.out",
        clearProps: "transform,opacity,visibility",
        scrollTrigger: { trigger: ".lp-epic-section", start: "top 78%", once: true },
      });

      gsap.fromTo(
        ".lp-epic-beam",
        { xPercent: -100 },
        { xPercent: 340, duration: 2.2, ease: "power2.inOut", repeat: -1, repeatDelay: 0.8 },
      );

      gsap.to("[data-epic-float]", {
        y: "-=7",
        duration: 2.2,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
        stagger: 0.25,
      });

      // Alternating 3D Wing Fly-In on Bento Arsenal
      gsap.from("[data-bento]", {
        x: (i) => (i % 2 === 0 ? -90 : 90),
        y: 52,
        rotateX: 24,
        rotateY: (i) => (i % 2 === 0 ? 18 : -18),
        scale: 0.82,
        autoAlpha: 0,
        duration: 0.95,
        stagger: 0.11,
        ease: "expo.out",
        clearProps: "transform,opacity,visibility",
        scrollTrigger: { trigger: ".lp-bento-grid", start: "top 82%", once: true },
      });

      gsap.from(".lp-cap-chip", {
        scale: 0.6,
        y: 20,
        rotateX: -24,
        autoAlpha: 0,
        duration: 0.6,
        stagger: 0.07,
        ease: "elastic.out(1, 0.6)",
        clearProps: "transform,opacity,visibility",
        scrollTrigger: { trigger: ".lp-cap-grid", start: "top 88%", once: true },
      });

      // Stacked Deck Explosion on Platforms
      gsap.from("[data-platform]", {
        x: (i) => (1.5 - i) * 120,
        y: 80,
        scale: 0.7,
        rotateZ: (i) => (i - 1.5) * 16,
        rotateY: -36,
        autoAlpha: 0,
        duration: 1.0,
        stagger: 0.1,
        ease: "elastic.out(1, 0.68)",
        clearProps: "transform,opacity,visibility",
        scrollTrigger: { trigger: ".lp-platforms-grid", start: "top 82%", once: true },
      });

      // Final CTA 3D Warp-Gate Zoom
      gsap.fromTo(
        ".lp-cta-panel",
        { scale: 0.78, rotateX: 22, y: 50 },
        {
          scale: 1,
          rotateX: 0,
          y: 0,
          ease: "none",
          scrollTrigger: { trigger: ".lp-cta-wrap", start: "top 92%", end: "top 44%", scrub: 0.45 },
        },
      );

      const mm = gsap.matchMedia();
      mm.add("(min-width: 960px)", () => {
        const radarTl = gsap.timeline({
          scrollTrigger: { trigger: ".lp-radar-pinned", start: "top 12%", end: "+=640", pin: true, scrub: 0.65 },
        });
        radarTl
          .to(".lp-radar-beam", { scaleX: 1, ease: "none" }, 0)
          .to(".lp-reticle-spin", { rotation: 720, ease: "none" }, 0)
          .to(".lp-reticle-inner", { rotation: -1080, ease: "none", transformOrigin: "50% 50%" }, 0)
          .fromTo("[data-stage='0']", { opacity: 0.2, x: -72, rotateX: 30, rotateY: -14, scale: 0.8 }, { opacity: 1, x: 0, rotateX: 0, rotateY: 0, scale: 1 }, 0)
          .fromTo("[data-stage='1']", { opacity: 0.2, y: 64, rotateX: 30, scale: 0.8 }, { opacity: 1, y: 0, rotateX: 0, scale: 1 }, 0.33)
          .fromTo("[data-stage='2']", { opacity: 0.2, x: 72, rotateX: 30, rotateY: 14, scale: 0.8 }, { opacity: 1, x: 0, rotateX: 0, rotateY: 0, scale: 1 }, 0.66);
      });
    }, root);

    return () => ctx.revert();
  }, []);

  const currentDeals = dealsByRegion[activeRegion] || FALLBACK_DEALS.IN;
  const top3Hero = currentDeals.slice(0, 3);
  const currentLoadout = t.loadoutModes[activeLoadout];

  return (
    <div ref={rootRef} className="lp-arena">
      <div
        aria-hidden="true"
        className="lp-scroll-progress pointer-events-none fixed inset-x-0 top-0 z-50 h-[2px] origin-left bg-gradient-to-r from-[var(--gp-accent)] via-[var(--gp-accent-2)] to-cyan-400"
      />
      <CyberBackdrop />

      <header className="lp-topbar">
        <div ref={headerRef} className="lp-topbar-inner">
          <Link to="/" onClick={registerLogoTap} className="lp-brand-link" title="GamePulse">
            <GamePulseLogo size={38} />
          </Link>

          <nav className="lp-topbar-nav" aria-label="Primary">
            <a href="#deals" onClick={(e) => scrollToSection(e, "#deals")} className="lp-nav-link">{t.navDeals}</a>
            <a href="#arsenal" onClick={(e) => scrollToSection(e, "#arsenal")} className="lp-nav-link">{t.navArsenal}</a>
            <a href="#platforms" onClick={(e) => scrollToSection(e, "#platforms")} className="lp-nav-link">{t.navPlatforms}</a>
            <a href="#radar" onClick={(e) => scrollToSection(e, "#radar")} className="lp-nav-link">{t.navRadar}</a>
          </nav>

          <div className="lp-topbar-actions">
            <LanguageSwitch />
            <ThemeToggle />
            {session ? (
              <BlindsButton to="/dashboard" variant="primary" className="rounded-xl px-3 py-2 text-[11px] font-bold uppercase tracking-wider sm:px-4 sm:py-2.5 sm:text-xs">
                {t.dashboardBtn}
              </BlindsButton>
            ) : (
              <>
                <Link to="/login" className="lp-signin-link">{t.signIn}</Link>
                <BlindsButton to="/signup" variant="primary" className="rounded-xl px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
                  {t.deployRadar}
                </BlindsButton>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* ASYMMETRIC GAMING HERO WITH DYNAMIC REGIONAL TOP-3 */}
        <section className="lp-hero-split">
          <div className="lp-hero-left">
            <div data-hero="tag" className="lp-hud-tag font-mono-num">
              <span className="lp-live-dot" />
              <TypewriterText text={t.heroTag} triggerKey={lang} duration={0.5} />
            </div>

            <h1 className="font-display lp-display-title">
              <span className="lp-mask"><span data-hero="line" className="block">{t.heroLine1}</span></span>
              <span className="lp-mask"><span data-hero="line" className="block lp-neon-gradient">{t.heroLine2}</span></span>
            </h1>

            <p data-hero="sub" className="lp-lead">{t.heroLead}</p>

            <div data-hero="cta" className="lp-hero-buttons">
              {session ? (
                <BlindsButton to="/dashboard" variant="primary" className="rounded-xl px-6 py-3.5 text-sm font-bold uppercase tracking-wider">
                  {t.heroCtaAuth}
                </BlindsButton>
              ) : (
                <>
                  <BlindsButton to="/signup" variant="primary" className="rounded-xl px-6 py-3.5 text-sm font-bold uppercase tracking-wider">
                    {t.heroCtaGuest}
                  </BlindsButton>
                  <BlindsButton to="/login" variant="ghost" className="rounded-xl px-6 py-3.5 text-sm font-bold uppercase tracking-wider">
                    {t.signIn}
                  </BlindsButton>
                </>
              )}
            </div>

            <div className="lp-hero-kpis">
              {[
                { val: "42+", label: t.kpiRegions },
                { val: "6H", label: t.kpiScan },
                { val: "3", label: t.kpiModes },
                { val: "0%", label: t.kpiFake },
              ].map((kpi) => (
                <div key={kpi.label} data-hero="stat" className="lp-kpi-box">
                  <strong className="font-mono-num">{kpi.val}</strong>
                  <span className="font-mono-num">{kpi.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lp-hero-right" aria-label={`Top 3 regional deals in ${activeRegion}`}>
            {top3Hero.map((item, idx) => (
              <TiltCard
                key={`hero-slot-${idx}`}
                data-deck-card
                maxTilt={7}
                className={`lp-deck-card ${idx === 0 ? "lp-deck-main" : ""}`}
              >
                <div className="lp-deck-head">
                  <span className={`font-mono-num ${item.discountPercent >= 50 ? "lp-badge-hot" : "lp-badge-deal"}`}>
                    {item.discountPercent > 0 ? `-${item.discountPercent}% // ${t.topLabel} #${idx + 1}` : `${t.topLabel} #${idx + 1} // ${t.steamTag}`}
                  </span>
                  <span className="font-mono-num lp-region-tag">
                    {activeRegion} · {item.currency} · {dealsSource === "live" ? t.liveTag : t.radarTag}
                  </span>
                </div>
                <h2 className="font-display">
                  <TypewriterText text={localizeGameTitle(item.title, lang)} triggerKey={`${lang}-${activeRegion}-${item.id}`} duration={0.35} />
                </h2>
                <p className="lp-deck-sub">{t.editionSteam} · {t.multiStoreReady}</p>
                <div className="lp-deck-prices">
                  <AnimatedPrice value={item.price} currency={item.currency} className="lp-price-now" />
                  {item.originalPrice && (
                    <span className="font-mono-num lp-price-was">
                      <AnimatedPrice value={item.originalPrice} currency={item.currency} />
                    </span>
                  )}
                </div>
                {idx === 0 && (
                  <div className="lp-hp-bar">
                    <div className="lp-hp-fill" style={{ width: `${Math.max(15, item.discountPercent || 35)}%` }} />
                  </div>
                )}
              </TiltCard>
            ))}
          </div>
        </section>

        {/* DUAL-TRACK EDGE-FADED CYBER RIBBON MARQUEE */}
        <section
          id="currencies"
          className="lp-ticker-bar"
          aria-label="Supported currencies and storefront telemetry"
          onMouseEnter={() => {
            marqueeTlRef.current.forEach((tl) => gsap.to(tl, { timeScale: 0.18, duration: 0.45, ease: "power2.out" }));
          }}
          onMouseLeave={() => {
            marqueeTlRef.current.forEach((tl) => gsap.to(tl, { timeScale: 1, duration: 0.55, ease: "power2.out" }));
          }}
        >
          <div className="lp-ticker-track lp-ticker-track--top">
            {[0, 1].map((dup) => (
              <div key={dup} className="lp-ticker-group" aria-hidden={dup === 1}>
                {[...t.currencyTicker, ...t.currencyTicker].map((item, i) => (
                  <span key={`top-${dup}-${item}-${i}`} className="font-mono-num lp-ticker-item">
                    <span className="lp-ticker-dot" aria-hidden="true" />
                    {item}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <div className="lp-ticker-track lp-ticker-track--bottom mt-2">
            {[0, 1].map((dup) => (
              <div key={dup} className="lp-ticker-group" aria-hidden={dup === 1}>
                {[...TELEMETRY_TICKER, ...TELEMETRY_TICKER].map((item, i) => (
                  <span
                    key={`bot-${dup}-${item}-${i}`}
                    className="font-mono-num lp-ticker-item lp-ticker-item--accent"
                  >
                    // {item}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </section>

        {/* INTERACTIVE REGIONAL DEAL MATRIX WITH TYPEWRITER + COUNTER TABS */}
        <section id="deals" className="lp-section">
          <div className="lp-matrix-header">
            <div>
              <p className="font-mono-num lp-kicker">{t.matrixKicker}</p>
              <h2 className="font-display lp-section-title">{t.matrixTitle}</h2>
              <p className="lp-section-desc">{t.matrixDesc}</p>
            </div>
            <div ref={regionRailRef} className="lp-sliding-tabs" role="tablist" aria-label="Preview storefront region">
              <span ref={regionPillRef} className="lp-tab-pill" aria-hidden="true" />
              {matrixRegionTabs.map((tab) => (
                <button
                  key={tab.code}
                  type="button"
                  role="tab"
                  data-region-tab={tab.code}
                  aria-selected={activeRegion === tab.code}
                  onClick={() => handleRegionSwitch(tab.code)}
                  className={`font-mono-num lp-sliding-tab ${activeRegion === tab.code ? "is-active" : ""}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div ref={matrixRef} className="lp-deals-grid">
            {currentDeals.map((game, slotIdx) => (
              <TiltCard key={`matrix-slot-${slotIdx}`} maxTilt={6} className="lp-deal-card">
                <div className="lp-deal-top">
                  <span className="font-mono-num lp-deal-genre">{t.steamTag} · {activeRegion}</span>
                  <span className={`font-mono-num lp-deal-status ${game.discountPercent >= 40 ? "is-hit" : ""}`}>
                    {game.discountPercent > 0 ? `-${game.discountPercent}% ${t.offTag}` : t.trackableTag}
                  </span>
                </div>
                <h3 className="font-display">
                  <TypewriterText text={localizeGameTitle(game.title, lang)} triggerKey={`${lang}-${activeRegion}-${game.id}`} duration={0.4} />
                </h3>
                <p className="lp-deal-edition">{t.editionSteam}</p>
                <div className="lp-deal-price-row">
                  <AnimatedPrice value={game.price} currency={game.currency} />
                  {game.originalPrice && (
                    <span className="font-mono-num lp-deal-orig">
                      <AnimatedPrice value={game.originalPrice} currency={game.currency} />
                    </span>
                  )}
                </div>
                <div className="lp-deal-footer font-mono-num">
                  <span>{t.currencyLabel}</span>
                  <strong>{localizeCurrency(game.currency, lang)}</strong>
                </div>
              </TiltCard>
            ))}
          </div>
        </section>

        {/* EPIC GAMES STORE INTEGRATION & LIVE FREE DROPS WITH 3D GSAP */}
        <section id="epic" className="lp-section lp-epic-section" style={{ perspective: 1200 }}>
          <div className="lp-epic-shell relative overflow-hidden rounded-3xl border border-cyan-400/25 bg-[var(--gp-surface)] p-6 sm:p-8">
            <div
              aria-hidden="true"
              className="lp-epic-beam pointer-events-none absolute top-0 left-0 h-[2px] w-1/3 bg-gradient-to-r from-transparent via-cyan-400 to-emerald-400"
            />
            <div className="lp-matrix-header mb-6">
              <div>
                <p className="font-mono-num lp-kicker text-cyan-400">
                  {lang === "hi" ? "स्टेज 3 // एपिक गेम्स स्टोर लाइव" : "STAGE 3 // EPIC GAMES STORE LIVE"}
                </p>
                <h2 className="font-display lp-section-title">
                  {lang === "hi" ? "एपिक मुफ़्त ड्रॉप्स और क्रॉस-स्टोर रडार।" : "Epic Free Drops & Cross-Store Radar."}
                </h2>
                <p className="lp-section-desc">
                  {lang === "hi"
                    ? "साप्ताहिक मुफ़्त गेम्स पकड़ें, स्टीम बनाम एपिक की कीमतों की तुलना करें, और एक साथ दोनों स्टोर ट्रैक करें।"
                    : "Catch weekly Epic Games Store freebies, compare Steam vs. Epic side-by-side, and track both storefronts from one alert engine."}
                </p>
              </div>
              <span className="font-mono-num rounded-full border border-cyan-400/40 bg-cyan-400/10 px-3.5 py-1.5 text-[11px] font-bold tracking-wider text-cyan-300">
                ● STEAM + EPIC LIVE
              </span>
            </div>

            {(epicFree.currentFree.length > 0 || epicFree.upcomingFree.length > 0) && (
              <div className="mb-6 grid gap-4 md:grid-cols-2">
                {epicFree.currentFree.map((item) => (
                  <TiltCard
                    key={item.id}
                    data-epic-card
                    data-epic-float
                    maxTilt={5}
                    className="group flex items-center gap-4 rounded-2xl border border-emerald-400/35 bg-[var(--gp-bg-elevated)] p-4 transition hover:border-emerald-300"
                  >
                    {item.coverImageUrl ? (
                      <img
                        src={item.coverImageUrl}
                        alt={item.title}
                        className="h-16 w-28 shrink-0 rounded-xl border border-white/10 object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-28 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-black/40 font-mono-num text-xs font-bold text-emerald-300">
                        EPIC
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-emerald-300">
                          FREE NOW · 100% OFF
                        </span>
                        {item.endDate && (
                          <span className="font-mono-num text-[10px] text-[var(--gp-muted)]">
                            Until {formatShortDate(item.endDate)}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 truncate font-display text-base font-bold text-[var(--gp-text)]">
                        {item.title}
                      </h3>
                      <a
                        href={item.storeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 font-mono-num text-xs font-semibold text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
                      >
                        Claim on Epic ↗
                      </a>
                    </div>
                  </TiltCard>
                ))}

                {epicFree.upcomingFree.map((item) => (
                  <TiltCard
                    key={item.id}
                    data-epic-card
                    data-epic-float
                    maxTilt={5}
                    className="group flex items-center gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] p-4 transition hover:border-cyan-400/40"
                  >
                    {item.coverImageUrl ? (
                      <img
                        src={item.coverImageUrl}
                        alt={item.title}
                        className="h-16 w-28 shrink-0 rounded-xl border border-white/10 object-cover opacity-85"
                      />
                    ) : (
                      <div className="flex h-16 w-28 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-black/40 font-mono-num text-xs font-bold text-cyan-300">
                        EPIC
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono-num text-[10px] font-bold text-cyan-300">
                          COMING FREE
                        </span>
                        {item.startDate && (
                          <span className="font-mono-num text-[10px] text-[var(--gp-muted)]">
                            From {formatShortDate(item.startDate)}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 truncate font-display text-base font-bold text-[var(--gp-text)]">
                        {item.title}
                      </h3>
                      <a
                        href={item.storeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 font-mono-num text-xs text-[var(--gp-muted)] underline underline-offset-2 hover:text-cyan-300"
                      >
                        Preview on Epic ↗
                      </a>
                    </div>
                  </TiltCard>
                ))}
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-3">
              <TiltCard data-epic-card maxTilt={5} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] p-5">
                <span className="font-mono-num text-[10px] font-bold tracking-widest text-cyan-400">01 // CROSS-STORE</span>
                <h3 className="mt-2 font-display text-lg font-bold text-[var(--gp-text)]">Steam vs. Epic Compare</h3>
                <p className="mt-1.5 text-xs leading-5 text-[var(--gp-muted)]">
                  Compare any game side-by-side across Steam and Epic Games Store with native currencies kept strictly separate.
                </p>
              </TiltCard>
              <TiltCard data-epic-card maxTilt={5} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] p-5">
                <span className="font-mono-num text-[10px] font-bold tracking-widest text-emerald-400">02 // STEAM + EPIC</span>
                <h3 className="mt-2 font-display text-lg font-bold text-[var(--gp-text)]">Multi-Store Alerts</h3>
                <p className="mt-1.5 text-xs leading-5 text-[var(--gp-muted)]">
                  Arm Target Price, Minimum Discount, or Early Deal alerts on Steam, Epic, or both storefronts from a single card.
                </p>
              </TiltCard>
              <TiltCard data-epic-card maxTilt={5} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] p-5">
                <span className="font-mono-num text-[10px] font-bold tracking-widest text-amber-300">03 // FASTEST MEDIA</span>
                <h3 className="mt-2 font-display text-lg font-bold text-[var(--gp-text)]">Store-Routed Trailers & OST</h3>
                <p className="mt-1.5 text-xs leading-5 text-[var(--gp-muted)]">
                  Fetches media from whichever store you track—and races Steam + Epic feeds via Promise.any when both are armed.
                </p>
              </TiltCard>
            </div>
          </div>
        </section>

        {/* 3D BENTO TELEMETRY ARSENAL WITH TYPEWRITER TABS */}
        <section id="arsenal" className="lp-section">
          <div className="lp-section-head-left">
            <p className="font-mono-num lp-kicker">{t.arsenalKicker}</p>
            <h2 className="font-display lp-section-title">{t.arsenalTitle}</h2>
          </div>

          <div className="lp-bento-grid">
            <TiltCard data-bento maxTilt={4} className="lp-bento-card lp-bento-wide overflow-hidden">
              <div ref={loadoutScanRef} aria-hidden="true" style={{ opacity: 0 }} className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[var(--gp-accent-2)] to-transparent shadow-[0_0_18px_var(--gp-accent-2)]" />
              <div ref={loadoutCardRef}>
                <div ref={loadoutRailRef} className="lp-sliding-tabs mb-5" role="tablist" aria-label="Loadout modes">
                  <span ref={loadoutPillRef} className="lp-tab-pill" aria-hidden="true" />
                  {Object.entries(t.loadoutModes).map(([key, mode]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      data-loadout-tab={key}
                      aria-selected={activeLoadout === key}
                      onClick={() => handleLoadoutSwitch(key)}
                      className={`font-mono-num lp-sliding-tab ${activeLoadout === key ? "is-active" : ""}`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
                <div>
                  <span className="font-mono-num lp-stage-code">
                    <TypewriterText text={currentLoadout.metric} triggerKey={`${lang}-${activeLoadout}`} duration={0.35} />
                  </span>
                  <h3 className="font-display text-2xl font-bold">
                    <TypewriterText text={currentLoadout.headline} triggerKey={`${lang}-${activeLoadout}`} duration={0.45} />
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-[var(--gp-muted)]">{currentLoadout.copy}</p>
                </div>
              </div>
            </TiltCard>

            <TiltCard data-bento maxTilt={5} className="lp-bento-card">
              <span className="font-mono-num lp-stage-code">{t.antiSpamCode}</span>
              <h3 className="font-display text-xl font-bold">{t.antiSpamTitle}</h3>
              <p className="mt-2 text-sm leading-6 text-[var(--gp-muted)]">{t.antiSpamDesc}</p>
            </TiltCard>

            <TiltCard data-bento maxTilt={5} className="lp-bento-card">
              <span className="font-mono-num lp-stage-code">{t.resendCode}</span>
              <h3 className="font-display text-xl font-bold">{t.resendTitle}</h3>
              <p className="mt-2 text-sm leading-6 text-[var(--gp-muted)]">{t.resendDesc}</p>
            </TiltCard>

            <TiltCard data-bento maxTilt={4} className="lp-bento-card lp-bento-wide">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono-num lp-stage-code mb-0">{t.capTitle}</span>
                <span className="font-mono-num text-[11px] text-[var(--gp-accent)]">{t.capVerified}</span>
              </div>
              <div className="lp-cap-grid grid gap-2.5 sm:grid-cols-2 font-mono-num text-xs">
                {t.capChips.map((chip) => (
                  <div key={chip} className="lp-cap-chip rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-3.5 py-2.5">
                    {chip}
                  </div>
                ))}
              </div>
            </TiltCard>
          </div>
        </section>

        {/* PLATFORM EXPANSION ROADMAP (STEAM LIVE + XBOX / PS / EPIC READY) */}
        <section id="platforms" className="lp-section">
          <div className="lp-section-head-left">
            <p className="font-mono-num lp-kicker">{t.platformsKicker}</p>
            <h2 className="font-display lp-section-title">{t.platformsTitle}</h2>
          </div>

          <div className="lp-platforms-grid">
            {t.platforms.map((plat) => (
              <TiltCard key={plat.code} data-platform maxTilt={5} className={`lp-stage-card ${plat.active ? "border-[var(--gp-accent)]" : ""}`}>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="font-mono-num lp-stage-code mb-0">{plat.code}</span>
                  <span className={`font-mono-num text-[10px] font-bold ${plat.active ? "text-[var(--gp-accent)]" : "text-[var(--gp-muted)]"}`}>
                    {plat.status}
                  </span>
                </div>
                <h3 className="font-display">{plat.name}</h3>
                <p>{plat.desc}</p>
              </TiltCard>
            ))}
          </div>
        </section>

        {/* PINNED TACTICAL RADAR */}
        <section id="radar" className="lp-section lp-radar-pinned">
          <div className="lp-radar-head">
            <svg viewBox="0 0 80 80" className="lp-reticle-spin h-14 w-14" aria-hidden="true">
              <circle cx="40" cy="40" r="34" fill="none" stroke="var(--gp-accent)" strokeWidth="2" strokeDasharray="12 8" />
              <circle className="lp-reticle-inner" cx="40" cy="40" r="18" fill="none" stroke="var(--gp-accent-2)" strokeWidth="2" strokeDasharray="8 6" />
              <circle cx="40" cy="6" r="3.5" fill="var(--gp-accent-3)" />
            </svg>
            <p className="font-mono-num lp-kicker">{t.radarKicker}</p>
            <h2 className="font-display lp-section-title">{t.radarTitle}</h2>
          </div>

          <div className="lp-radar-track" aria-hidden="true">
            <div className="lp-radar-beam" />
          </div>

          <div className="lp-stages-grid">
            {t.radarStages.map((stage, idx) => (
              <TiltCard key={stage.code} data-stage={idx} maxTilt={5} className="lp-stage-card">
                <span className="font-mono-num lp-stage-code">{stage.code}</span>
                <h3 className="font-display">{stage.title}</h3>
                <p>{stage.detail}</p>
              </TiltCard>
            ))}
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="lp-cta-wrap">
          <TiltCard as="div" maxTilt={3} className="lp-cta-panel">
            <p className="font-mono-num lp-kicker">{t.ctaKicker}</p>
            <h2 className="font-display lp-cta-heading">{t.ctaTitle}</h2>
            <p className="lp-cta-copy">{t.ctaCopy}</p>
            <BlindsButton to={session ? "/dashboard" : "/signup"} variant="volt" className="rounded-xl px-7 py-4 text-sm font-bold uppercase tracking-wider">
              {session ? t.ctaBtnAuth : t.ctaBtnGuest}
            </BlindsButton>
          </TiltCard>
        </section>
      </main>

      <footer className="lp-arena-footer relative z-10">
        <div className="lp-arena-footer-inner">
          <GamePulseLogo size={32} />
          <p className="font-mono-num text-xs text-[var(--gp-muted)]">
            {t.madeBy}{" "}
            <a
              href="https://adityasharma.site"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[var(--gp-accent)] underline-offset-4 hover:underline"
            >
              {t.authorName}
            </a>
            {" "}· {t.footerTagline}
          </p>
        </div>
      </footer>
    </div>
  );
}

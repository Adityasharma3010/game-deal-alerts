import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import GamePulseLogo from "../components/GamePulseLogo";
import CyberBackdrop from "../components/CyberBackdrop";
import {
  BlindsButton,
  LanguageSwitch,
  ThemeToggle,
  TiltCard,
  TypewriterText,
} from "../components/MotionPrimitives";
import { useLanguage } from "../context/LanguageContext";
import { localizeCurrency, localizeGameTitle } from "../i18n/translations";
import { formatShortDate, formatStoreName } from "../services/stores";
import { getRegion, SUPPORTED_REGIONS } from "../services/regions";
import { supabase } from "../lib/supabase";
import "./LandingPage.css";

gsap.registerPlugin(ScrollTrigger);

const HERO_REGIONS = ["IN", "US", "DE", "GB", "CA", "AU"];

const ALERT_RULES_DATA = [
  {
    id: "target",
    code: "RULE_01 // TARGET_LOCK",
    title: "Exact Target Price",
    titleHi: "सटीक टारगेट प्राइस",
    badge: "4 STOREFRONTS",
    example: "Cyberpunk 2077 Ultimate · ≤ ₹999 (IN) or ≤ $24.99 (US)",
    desc: "Arm a hard regional price ceiling. GamePulse checks native storefront currency without fake exchange conversions and dispatches immediately when crossed.",
    descHi: "अपनी क्षेत्रीय करेंसी में सटीक कीमत तय करें। कीमत नीचे आते ही तुरंत अलर्ट मिलता है।",
  },
  {
    id: "discount",
    code: "RULE_02 // DISCOUNT_FLOOR",
    title: "Minimum Discount %",
    titleHi: "न्यूनतम छूट %",
    badge: "EDITION-SAFE",
    example: "Resident Evil Requiem · ≥ 70% OFF",
    desc: "Trigger on percentage drop across Steam packages or Epic offers. DLCs, soundtracks, and upgrades are filtered out so your rule only watches the real edition.",
    descHi: "तय छूट प्रतिशत पर अलर्ट पाएं। DLC और साउंडट्रैक को फ़िल्टर कर सही एडिशन ट्रैक होता है।",
  },
  {
    id: "early",
    code: "RULE_03 // EARLY_PING",
    title: "Smaller Deal Early Ping",
    titleHi: "अर्ली डील पिंग",
    badge: "DUAL-THRESHOLD",
    example: "Main Target: 60% OFF · Early Ping: 15% OFF",
    desc: "Run a secondary early-warning rule alongside your deep-discount target so you catch rare launch or mid-week sales without lowering your main threshold.",
    descHi: "मुख्य टारगेट बदले बिना छोटे डिस्काउंट पर भी पहले सूचना पाएं।",
  },
  {
    id: "listing",
    code: "RULE_04 // FIRST_LISTING",
    title: "First Verified Listing",
    titleHi: "पहली सत्यापित लिस्टिंग",
    badge: "UPCOMING GAMES",
    example: "Marvel's Iron Man · ANANTA · Pre-order Launch",
    desc: "Track unpriced upcoming Steam & Epic titles right now. The moment a store publishes a verified regional price, GamePulse locks it and alerts you.",
    descHi: "आने वाले अनप्राइस्ड गेम्स को अभी ट्रैक करें—कीमत आते ही तुरंत अलर्ट मिलेगा।",
  },
];

const PIPELINE_STAGES = [
  {
    step: "01 // 4-STORE SCAN",
    title: "Steam + Epic + Xbox + PS 6h Sweep",
    desc: "Automated GitHub Actions & Vercel workers sweep active Steam packages, Epic Games offers, Xbox Display Catalog, and PlayStation Store listings every 6 hours with retry resilience.",
  },
  {
    step: "02 // CURRENCY GUARD",
    title: "Native Region Isolation",
    desc: "Every snapshot validates expected regional currency (INR, USD, EUR, GBP, CAD, AUD) and rejects mismatched currencies before writing history.",
  },
  {
    step: "03 // RESEND DISPATCH",
    title: "Idempotent Alert Delivery",
    desc: "SQL rules evaluate target, discount, early ping, and first-listing triggers, creating persistent alert events and dispatching Resend emails.",
  },
];

const ROADMAP_DECK = [
  {
    store: "Steam Store",
    status: "LIVE",
    tone: "steam",
    detail: "Package-level edition lock, 42+ regions, HLS trailers, screenshots & full price history.",
  },
  {
    store: "Epic Games Store",
    status: "LIVE",
    tone: "epic",
    detail: "Weekly Free Drops, cross-store comparison, Store Content HLS trailers & 6h monitoring.",
  },
  {
    store: "Xbox / Microsoft",
    status: "LIVE",
    tone: "xbox",
    detail: "Native regional INR/USD/EUR/GBP pricing, edition dropdown grouping, 1080p HLS trailers & 6h monitoring.",
  },
  {
    store: "PlayStation Store",
    status: "LIVE",
    tone: "ps",
    detail: "PS4/PS5 catalog, native regional pricing, direct MP4 trailers, PS Plus toggle & zero-storage tab-only PSN pricing.",
  },
];

import type { Session } from "@supabase/supabase-js";

interface DealCardItem {
  id: string;
  store: string;
  title: string;
  coverImageUrl?: string | null;
  currentPrice?: number | null;
  originalPrice?: number | null;
  discountPercent?: number;
  currency?: string;
  storeUrl?: string;
  isFreeDrop?: boolean;
  steamAppId?: string | number;
}

interface SubscriptionGameItem {
  id?: string;
  title: string;
  coverImageUrl?: string | null;
  storeUrl?: string;
  platform?: string;
  addedDate?: string | null;
  leavingDate?: string | null;
  leaveDate?: string | null;
  note?: string | null;
  dateLabel?: string | null;
  platforms?: string | null;
  url?: string | null;
  badge?: string | null;
  tier?: string | null;
  originalPrice?: number | null;
  currency?: string;
}

interface FreeGameItem {
  id?: string;
  title: string;
  coverImageUrl?: string | null;
  originalPrice?: number | null;
  currency?: string;
  storeUrl?: string;
  startDate?: string | null;
  endDate?: string | null;
}

interface PublicCommunityDeal {
  id: string;
  title: string;
  store: string;
  region_code: string;
  currency: string;
  price: number;
  original_price: number | null;
  discount_percent: number;
  deal_url: string;
  note: string | null;
  created_at: string;
  voteCount: number;
}

const TIMEZONE_TO_REGION: Record<string, string> = {
  "Asia/Kolkata": "IN",
  "Asia/Calcutta": "IN",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "Europe/London": "GB",
  "Europe/Berlin": "DE",
  "America/Toronto": "CA",
  "Australia/Sydney": "AU",
};

const LANG_TO_REGION: Record<string, string> = {
  "en-IN": "IN",
  "hi-IN": "IN",
  "en-GB": "GB",
  "de-DE": "DE",
  "en-CA": "CA",
  "en-AU": "AU",
  "en-US": "US",
};

function detectDefaultRegion() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TIMEZONE_TO_REGION[tz]) return TIMEZONE_TO_REGION[tz];
    const navLang = navigator.language || navigator.languages?.[0];
    if (navLang && LANG_TO_REGION[navLang]) return LANG_TO_REGION[navLang];
  } catch {
    // ignore
  }
  return "IN";
}

function formatMoney(amount: number | string | null | undefined, currency = "INR"): string {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return "—";
  if (Number(amount) === 0) return "FREE";
  try {
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: currency === "INR" ? 0 : 2,
    }).format(Number(amount));
  } catch {
    return `${currency} ${amount}`;
  }
}

export default function LandingPage({ session }: { session: Session | null }) {
  const { lang } = useLanguage();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const heroDeckRef = useRef<HTMLDivElement | null>(null);
  const portalRef = useRef<HTMLDivElement | null>(null);
  const tourSectionRef = useRef<HTMLElement | null>(null);
  const tourTrackRef = useRef<HTMLDivElement | null>(null);
  const ctaRef = useRef<HTMLDivElement | null>(null);
  const userSelectedRegionRef = useRef(false);

  const [detectedRegion, setDetectedRegion] = useState(detectDefaultRegion);
  const [region, setRegion] = useState(detectedRegion);
  const [storeFilter, setStoreFilter] = useState("all"); // all | steam | epic
  const [heroStoreTab, setHeroStoreTab] = useState("dual"); // dual | steam | epic
  const [activeAlertId, setActiveAlertId] = useState("target");
  const [intelRange, setIntelRange] = useState("90D");

  const selectRegion = useCallback((cc: string) => {
    userSelectedRegionRef.current = true;
    setRegion(cc);
  }, []);

  // Refine auto-detected region via Vercel IP header so VPN switches update region on live site
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/region", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const code = String(data?.regionCode || "").toUpperCase();
        if (!code || !getRegion(code) || userSelectedRegionRef.current) return;
        setDetectedRegion(code);
        setRegion(code);
      })
      .catch(() => { /* keep browser timezone fallback */ });
    return () => controller.abort();
  }, []);

  // Live Steam + Epic + Xbox data
  const [steamDeals, setSteamDeals] = useState<DealCardItem[]>([]);
  const [epicDeals, setEpicDeals] = useState<DealCardItem[]>([]);
  const [xboxDeals, setXboxDeals] = useState<DealCardItem[]>([]);
  const [psDeals, setPsDeals] = useState<DealCardItem[]>([]);
  const [psPlusMonthly, setPsPlusMonthly] = useState<{
    monthLabel: string | null;
    announcementUrl: string | null;
    games: SubscriptionGameItem[];
    catalog: SubscriptionGameItem[];
    catalogMonthLabel: string | null;
    catalogUrl: string | null;
  }>({ monthLabel: null, announcementUrl: null, games: [], catalog: [], catalogMonthLabel: null, catalogUrl: null });
  const [xboxGamePass, setXboxGamePass] = useState<{
    monthLabel: string | null;
    announcementUrl: string | null;
    games: SubscriptionGameItem[];
    leaving: SubscriptionGameItem[];
  }>({ monthLabel: null, announcementUrl: null, games: [], leaving: [] });
  const [gpPaused, setGpPaused] = useState(false);
  const [psPaused, setPsPaused] = useState(false);
  const [steamFreeGames, setSteamFreeGames] = useState<FreeGameItem[]>([]);
  const [communityDeals, setCommunityDeals] = useState<PublicCommunityDeal[]>([]);
  const [epicFree, setEpicFree] = useState<{ freeNow: FreeGameItem[]; upcoming: FreeGameItem[] }>({ freeNow: [], upcoming: [] });
  const [loadedRegion, setLoadedRegion] = useState<string | null>(null);
  const loadingFeed = loadedRegion !== region;

  // Interactive Steam vs Epic vs Xbox Compare
  const [compareQuery, setCompareQuery] = useState("Cyberpunk 2077");
  const [compareInput, setCompareInput] = useState("Cyberpunk 2077");
  const [compareData, setCompareData] = useState<{
    steam: DealCardItem[];
    epic: DealCardItem[];
    xbox: DealCardItem[];
    ps: DealCardItem[];
    loading: boolean;
  }>({ steam: [], epic: [], xbox: [], ps: [], loading: true });

  const regionInfo = useMemo(() => getRegion(region) || getRegion("IN")!, [region]);

  const heroRegionPills = useMemo(() => {
    if (HERO_REGIONS.includes(region)) return HERO_REGIONS;
    return [region, ...HERO_REGIONS.filter((code) => code !== "IN")];
  }, [region]);

  const feedRegionPills = useMemo(() => {
    const base = SUPPORTED_REGIONS.slice(0, 4);
    if (base.some((r) => r.code === region)) return base;
    const active = getRegion(region);
    if (!active) return base;
    return [active, ...base.filter((r) => r.code !== "IN")];
  }, [region]);

  // Lenis Smooth Scroll synced directly to GSAP ticker + ScrollTrigger
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return undefined;
    }
    const lenis = new Lenis({
      duration: 1.25,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
    });
    lenisRef.current = lenis;
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenisRef.current = null;
      lenis.destroy();
    };
  }, []);

  // Fetch public top-voted community deals (read-only via anon RLS)
  useEffect(() => {
    let active = true;
    Promise.all([
      supabase
        .from("community_deals")
        .select("id, title, store, region_code, currency, price, original_price, discount_percent, deal_url, note, created_at")
        .order("created_at", { ascending: false })
        .limit(12),
      supabase.from("community_deal_votes").select("deal_id"),
    ])
      .then(([dealsRes, votesRes]) => {
        if (!active || dealsRes.error || !dealsRes.data?.length) return;
        const counts = new Map();
        for (const v of votesRes.data || []) {
          counts.set(v.deal_id, (counts.get(v.deal_id) || 0) + 1);
        }
        const ranked = dealsRes.data
          .map((d) => ({ ...d, voteCount: counts.get(d.id) || 0 }))
          .sort((a, b) => b.voteCount - a.voteCount || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
          .slice(0, 6);
        setCommunityDeals(ranked as PublicCommunityDeal[]);
      })
      .catch(() => { /* keep landing page clean if unavailable */ });
    return () => { active = false; };
  }, []);

  // Rockstar / GTA 6-grade scrubbed 3D fan-in for Community Deals spotlight
  useLayoutEffect(() => {
    if (
      !communityDeals.length ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return undefined;
    }
    const ctx = gsap.context(() => {
      gsap.from(".lp-community-card", {
        y: 64,
        rotateX: 22,
        scale: 0.88,
        clipPath: "inset(14% 0% 0% 0% round 20px)",
        opacity: 0,
        duration: 0.85,
        stagger: 0.1,
        ease: "expo.out",
        clearProps: "transform,clipPath,opacity",
        scrollTrigger: {
          trigger: "#community-spotlight",
          start: "top 82%",
          once: true,
        },
      });
    }, rootRef);
    return () => ctx.revert();
  }, [communityDeals.length]);

  // Fetch live Steam deals, Epic Free Drops, and live Epic catalog offers for the selected region
  useEffect(() => {
    const controller = new AbortController();

    const steamReq = fetch(`/api/top-deals?cc=${encodeURIComponent(region)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { deals: [] }))
      .catch(() => ({ deals: [] }));

    const epicFreeReq = fetch(`/api/epic-free-games?cc=${encodeURIComponent(region)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { currentFree: [], upcomingFree: [] }))
      .catch(() => ({ currentFree: [], upcomingFree: [] }));

    const epicDealsReq = Promise.all(
      ["Alan Wake 2", "Cyberpunk 2077", "Control", "Hogwarts Legacy"].map((q) =>
        fetch(`/api/epic-search?q=${encodeURIComponent(q)}&cc=${encodeURIComponent(region)}`, {
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : { games: [] }))
          .then((d) => (d.games?.[0] ? { ...d.games[0], regionCode: d.regionCode || region } : null))
          .catch(() => null),
      ),
    );

    const xboxDealsReq = Promise.all(
      ["Cyberpunk 2077", "Alan Wake 2", "Grand Theft Auto VI"].map((q) =>
        fetch(`/api/xbox-search?q=${encodeURIComponent(q)}&cc=${encodeURIComponent(region)}`, {
          signal: controller.signal,
        })
          .then((r) => (r.ok ? r.json() : { games: [] }))
          .then((d) => d.games?.[0] || null)
          .catch(() => null),
      ),
    );

    const psDealsReq = fetch(`/api/xbox-search?store=ps&mode=deals&cc=${encodeURIComponent(region)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { games: [] }))
      .catch(() => ({ games: [] }));

    const psMonthlyReq = fetch(`/api/xbox-search?store=ps&mode=monthly&cc=${encodeURIComponent(region)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { games: [] }))
      .catch(() => ({ games: [] }));

    const gamePassReq = fetch(`/api/xbox-search?mode=gamepass`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { games: [] }))
      .catch(() => ({ games: [] }));

    const steamFreeReq = fetch(`/api/xbox-search?mode=steam-free&cc=${encodeURIComponent(region)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { games: [] }))
      .catch(() => ({ games: [] }));

    Promise.all([steamReq, epicFreeReq, epicDealsReq, xboxDealsReq, psDealsReq, psMonthlyReq, gamePassReq, steamFreeReq]).then(
      ([steamJson, freeJson, epicList, xboxList, psJson, psMonthlyJson, gamePassJson, steamFreeJson]) => {
      if (controller.signal.aborted) return;
      setSteamDeals(
        (steamJson?.deals || []).slice(0, 6).map((d: Record<string, unknown>) => ({
          id: String(d.id || `steam-${d.steamAppId}`),
          store: "steam",
          title: String(d.title || d.name || "Steam Deal"),
          coverImageUrl: (d.headerImage || d.coverImageUrl) as string | null,
          currentPrice: (d.price ?? d.finalPrice ?? d.currentPrice ?? null) as number | null,
          originalPrice: (d.originalPrice ?? null) as number | null,
          discountPercent: Number(d.discountPercent) || 0,
          currency: String(d.currency || regionInfo.currency),
          storeUrl: String(d.url || d.storeUrl || `https://store.steampowered.com/app/${d.steamAppId}/`),
        })),
      );
      setEpicFree({
        freeNow: freeJson?.currentFree || freeJson?.freeNow || [],
        upcoming: freeJson?.upcomingFree || freeJson?.upcoming || [],
      });
      setEpicDeals(
        epicList.filter(Boolean).map((g: DealCardItem) => ({
          id: `epic-${g.id}`,
          store: "epic",
          title: g.title,
          coverImageUrl: g.coverImageUrl,
          currentPrice: g.currentPrice,
          originalPrice: g.originalPrice,
          discountPercent: g.discountPercent || 0,
          currency: g.currency || "USD",
          storeUrl: g.storeUrl,
        })),
      );
      setXboxDeals(
        xboxList.filter(Boolean).map((g: DealCardItem) => ({
          id: `xbox-${g.id}`,
          store: "xbox",
          title: g.title,
          coverImageUrl: g.coverImageUrl,
          currentPrice: g.currentPrice,
          originalPrice: g.originalPrice,
          discountPercent: g.discountPercent || 0,
          currency: g.currency || regionInfo.currency,
          storeUrl: g.storeUrl,
        })),
      );
      setPsDeals(
        (psJson?.games || []).map((g: DealCardItem) => ({
          id: `ps-${g.id}`,
          store: "ps",
          title: g.title,
          coverImageUrl: g.coverImageUrl,
          currentPrice: g.currentPrice,
          originalPrice: g.originalPrice,
          discountPercent: g.discountPercent || 0,
          currency: g.currency || regionInfo.currency,
          storeUrl: g.storeUrl,
        })),
      );
      setPsPlusMonthly({
        monthLabel: psMonthlyJson?.monthLabel || null,
        announcementUrl: psMonthlyJson?.announcementUrl || null,
        games: psMonthlyJson?.games || [],
        catalog: psMonthlyJson?.catalog || [],
        catalogMonthLabel: psMonthlyJson?.catalogMonthLabel || null,
        catalogUrl: psMonthlyJson?.catalogUrl || null,
      });
      setXboxGamePass({
        monthLabel: gamePassJson?.monthLabel || null,
        announcementUrl: gamePassJson?.announcementUrl || null,
        games: gamePassJson?.games || [],
        leaving: gamePassJson?.leaving || [],
      });
      setSteamFreeGames(steamFreeJson?.games || []);
      setLoadedRegion(region);
    });

    return () => controller.abort();
  }, [region, regionInfo.currency]);

  // Interactive Steam vs Epic Compare fetch
  useEffect(() => {
    const clean = String(compareQuery || "").trim();
    if (clean.length < 2) return undefined;
    const controller = new AbortController();
    Promise.all([
      fetch(`/api/steam-search?q=${encodeURIComponent(clean)}&cc=${encodeURIComponent(region)}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : { games: [] }))
        .then(async (steamRes) => {
          const top = steamRes?.games?.[0];
          if (!top?.steamAppId) return [];
          const det = await fetch(
            `/api/steam-details?appid=${encodeURIComponent(top.steamAppId)}&cc=${encodeURIComponent(region)}`,
            { signal: controller.signal },
          )
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
          const ed = det?.editions?.[0];
          return [
            {
              ...top,
              currentPrice: ed?.currentPrice ?? null,
              originalPrice: ed?.originalPrice ?? null,
              discountPercent: ed?.discountPercent ?? 0,
              currency: ed?.currency || regionInfo.currency,
            },
          ];
        })
        .catch(() => []),
      fetch(`/api/epic-search?q=${encodeURIComponent(clean)}&cc=${encodeURIComponent(region)}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : { games: [] }))
        .catch(() => ({ games: [] })),
      fetch(`/api/xbox-search?q=${encodeURIComponent(clean)}&cc=${encodeURIComponent(region)}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : { games: [] }))
        .catch(() => ({ games: [] })),
      fetch(`/api/xbox-search?store=ps&q=${encodeURIComponent(clean)}&cc=${encodeURIComponent(region)}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : { games: [] }))
        .catch(() => ({ games: [] })),
    ]).then(([steamList, epicRes, xboxRes, psRes]) => {
      if (controller.signal.aborted) return;
      setCompareData({
        steam: steamList,
        epic: (epicRes?.games || []).slice(0, 2),
        xbox: (xboxRes?.games || []).slice(0, 2),
        ps: (psRes?.games || []).slice(0, 2),
        loading: false,
      });
    });
    return () => controller.abort();
  }, [compareQuery, region, regionInfo.currency]);

  const triggerCompare = useCallback((term: string) => {
    const clean = String(term || "").trim();
    if (clean.length < 2) return;
    setCompareData((prev) => ({ ...prev, loading: true }));
    setCompareQuery(clean);
  }, []);

  // Multi-game Hero Telemetry list (up to 6 live games across Steam + Epic + Xbox + PS)
  const heroGamesList = useMemo(() => {
    const freeCards = (epicFree.freeNow || []).map((g) => ({
      id: `hero-free-${g.id}`,
      store: "epic",
      title: g.title,
      coverImageUrl: g.coverImageUrl,
      currentPrice: 0,
      discountPercent: 100,
      currency: g.currency || regionInfo.currency,
      isFreeDrop: true,
    }));
    const epicPool = [...freeCards, ...epicDeals];
    if (heroStoreTab === "steam") return steamDeals.slice(0, 5);
    if (heroStoreTab === "epic") return epicPool.slice(0, 5);
    if (heroStoreTab === "xbox") return xboxDeals.slice(0, 5);
    if (heroStoreTab === "ps") return psDeals.slice(0, 5);

    const mixed = [];
    const maxLen = Math.max(steamDeals.length, epicPool.length, xboxDeals.length, psDeals.length);
    for (let i = 0; i < maxLen && mixed.length < 6; i += 1) {
      if (steamDeals[i] && mixed.length < 6) mixed.push(steamDeals[i]);
      if (epicPool[i] && mixed.length < 6) mixed.push(epicPool[i]);
      if (xboxDeals[i] && mixed.length < 6) mixed.push(xboxDeals[i]);
      if (psDeals[i] && mixed.length < 6) mixed.push(psDeals[i]);
    }
    return mixed;
  }, [steamDeals, epicDeals, xboxDeals, psDeals, epicFree.freeNow, heroStoreTab, regionInfo.currency]);

  // Interleave Steam + Epic + Xbox + PlayStation deals for the 4-Store Radar grid
  const visibleFeed = useMemo(() => {
    const freeCards = (epicFree.freeNow || []).map((g) => ({
      id: `epic-free-${g.id}`,
      store: "epic",
      title: g.title,
      coverImageUrl: g.coverImageUrl,
      currentPrice: 0,
      originalPrice: g.originalPrice,
      discountPercent: 100,
      currency: g.currency || regionInfo.currency,
      storeUrl: g.storeUrl,
      isFreeDrop: true,
    }));
    const epicCombined = [...freeCards, ...epicDeals].slice(0, 6);
    if (storeFilter === "steam") return steamDeals.slice(0, 6);
    if (storeFilter === "epic") return epicCombined.slice(0, 6);
    if (storeFilter === "xbox") return xboxDeals.slice(0, 6);
    if (storeFilter === "ps") return psDeals.slice(0, 6);

    const mixed = [];
    const maxLen = Math.max(steamDeals.length, epicCombined.length, xboxDeals.length, psDeals.length);
    for (let i = 0; i < maxLen && mixed.length < 6; i += 1) {
      if (steamDeals[i] && mixed.length < 6) mixed.push(steamDeals[i]);
      if (epicCombined[i] && mixed.length < 6) mixed.push(epicCombined[i]);
      if (xboxDeals[i] && mixed.length < 6) mixed.push(xboxDeals[i]);
      if (psDeals[i] && mixed.length < 6) mixed.push(psDeals[i]);
    }
    return mixed;
  }, [steamDeals, epicDeals, xboxDeals, psDeals, epicFree.freeNow, storeFilter, regionInfo.currency]);

  const activeAlert = useMemo(
    () => ALERT_RULES_DATA.find((a) => a.id === activeAlertId) || ALERT_RULES_DATA[0],
    [activeAlertId],
  );

  // Rockstar / GTA 6-Grade GSAP Choreography
  useLayoutEffect(() => {
    if (
      !rootRef.current ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return undefined;
    }

    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      // 1. Hero Mount Kinetic Sequence + Leonida Pinned Cinema Zoom-Out
      const heroTl = gsap.timeline({ defaults: { ease: "power4.out" } });
      heroTl
        .from(".lp-hero-stagger", {
          y: 42,
          opacity: 0,
          rotateX: 20,
          duration: 0.9,
          stagger: 0.08,
          clearProps: "transform",
        })
        .from(
          ".lp-hero-deck",
          {
            clipPath: "inset(100% 0% 0% 0% round 26px)",
            y: 50,
            scale: 0.9,
            opacity: 0,
            duration: 1.05,
            ease: "expo.out",
          },
          "-=0.7",
        );

      mm.add("(min-width: 1024px)", () => {
        const heroScrub = gsap.timeline({
          scrollTrigger: {
            trigger: ".lp-hero",
            start: "top top",
            end: "+=520",
            pin: true,
            scrub: 1,
          },
        });
        heroScrub
          .fromTo(".lp-hero-cinema-bg", { scale: 1.28 }, { scale: 0.96, borderRadius: "32px", ease: "none" }, 0)
          .to(".lp-hero-copy", { y: -64, opacity: 0.3, ease: "none" }, 0)
          .to(".lp-hero-deck", { y: -28, rotateX: -6, scale: 1.03, ease: "none" }, 0);
      });

      // Leonida Watermark Numerals Parallax Scrub
      gsap.utils.toArray<HTMLElement>(".lp-watermark").forEach((el) => {
        gsap.fromTo(
          el,
          { yPercent: -22 },
          {
            yPercent: 22,
            ease: "none",
            scrollTrigger: {
              trigger: el.parentElement,
              start: "top bottom",
              end: "bottom top",
              scrub: 1,
            },
          },
        );
      });

      // Leonida Inner-Image Zoom-Scrub inside Masked Frames
      gsap.utils.toArray<HTMLElement>(".lp-leonida-img").forEach((img) => {
        gsap.fromTo(
          img,
          { scale: 1.24 },
          {
            scale: 1,
            ease: "none",
            scrollTrigger: {
              trigger: img,
              start: "top bottom",
              end: "bottom top",
              scrub: 1,
            },
          },
        );
      });

      // 2. Leonida Scrubbed Iris-Mask Manifesto Portal (desktop only so mobile/tablet never clips text)
      mm.add("(min-width: 1024px)", () => {
        if (!portalRef.current) return;
        gsap.fromTo(
          portalRef.current,
          { clipPath: "inset(10% 14% 10% 14% round 40px)", scale: 0.9 },
          {
            clipPath: "inset(0% 0% 0% 0% round 28px)",
            scale: 1,
            ease: "none",
            scrollTrigger: {
              trigger: ".lp-portal-section",
              start: "top 85%",
              end: "center center",
              scrub: 1,
            },
          },
        );
      });

      // 3. Pinned Rockstar-Style Horizontal App Tour on Desktop (>=1024px)
      mm.add("(min-width: 1024px)", () => {
        if (!tourSectionRef.current || !tourTrackRef.current) return;
        const getScrollDistance = () => {
          const track = tourTrackRef.current;
          const viewport = track?.parentElement;
          if (!track || !viewport) return 0;
          return Math.max(0, track.scrollWidth - viewport.clientWidth + 16);
        };

        gsap.to(tourTrackRef.current, {
          x: () => -getScrollDistance(),
          ease: "none",
          scrollTrigger: {
            trigger: tourSectionRef.current,
            start: "top 68px",
            pin: true,
            pinSpacing: true,
            anticipatePin: 1,
            scrub: 0.6,
            invalidateOnRefresh: true,
            end: () => `+=${Math.max(900, getScrollDistance())}`,
          },
        });
      });

      // 4. Dual-Store Feed 3D Z-Space Card Explosion
      gsap.from(".lp-feed-card", {
        z: -240,
        rotateY: 52,
        rotateX: 20,
        scale: 0.78,
        opacity: 0,
        duration: 0.95,
        stagger: { amount: 0.45, from: "center" },
        ease: "back.out(1.45)",
        clearProps: "transform",
        scrollTrigger: {
          trigger: "#dual-feed",
          start: "top 78%",
          once: true,
        },
      });

      // 5. Compare & Free Drops Opposing Laser ClipPath Wipe
      gsap.from(".lp-compare-left", {
        x: -95,
        clipPath: "inset(0 100% 0 0 round 22px)",
        opacity: 0,
        duration: 1.0,
        ease: "expo.out",
        clearProps: "clipPath,transform",
        scrollTrigger: {
          trigger: "#compare",
          start: "top 78%",
          once: true,
        },
      });
      gsap.from(".lp-compare-right", {
        x: 95,
        clipPath: "inset(0 0 0 100% round 22px)",
        opacity: 0,
        duration: 1.0,
        ease: "expo.out",
        clearProps: "clipPath,transform",
        scrollTrigger: {
          trigger: "#compare",
          start: "top 78%",
          once: true,
        },
      });

      // 6. Alert Matrix & Price Intel SVG Draw-In
      gsap.from(".lp-alert-bento", {
        scale: 0.94,
        duration: 0.55,
        stagger: 0.08,
        ease: "power3.out",
        clearProps: "transform",
        scrollTrigger: {
          trigger: "#alerts",
          start: "top 85%",
          once: true,
        },
      });

      const sparkPath = rootRef.current?.querySelector<SVGGeometryElement>(".lp-sparkline-path");
      if (sparkPath && typeof sparkPath.getTotalLength === "function") {
        const len = sparkPath.getTotalLength();
        gsap.set(sparkPath, { strokeDasharray: len, strokeDashoffset: len });
        gsap.to(sparkPath, {
          strokeDashoffset: 0,
          duration: 1.5,
          ease: "power2.out",
          scrollTrigger: {
            trigger: "#intel",
            start: "top 80%",
            once: true,
          },
        });
      }

      // 7. Overdrive Counter-Rotating Radar Rings (720° / -1080°)
      gsap.to(".lp-radar-ring--outer", {
        rotation: 720,
        ease: "none",
        scrollTrigger: {
          trigger: "#pipeline",
          start: "top bottom",
          end: "bottom top",
          scrub: true,
        },
      });
      gsap.to(".lp-radar-ring--inner", {
        rotation: -1080,
        ease: "none",
        scrollTrigger: {
          trigger: "#pipeline",
          start: "top bottom",
          end: "bottom top",
          scrub: true,
        },
      });

      // 8. Stacked-Deck 4-Storefront Roadmap Fan-Out
      gsap.from(".lp-roadmap-card", {
        x: (idx) => (idx - 1.5) * -95,
        rotation: (idx) => (idx - 1.5) * -10,
        scale: 0.84,
        opacity: 0,
        duration: 0.95,
        stagger: 0.08,
        ease: "back.out(1.45)",
        clearProps: "transform",
        scrollTrigger: {
          trigger: "#roadmap",
          start: "top 80%",
          once: true,
        },
      });

      // 9. Warp-Gate Final CTA Zoom
      if (ctaRef.current) {
        gsap.from(ctaRef.current, {
          scale: 0.84,
          rotateX: 16,
          opacity: 0,
          duration: 0.95,
          ease: "expo.out",
          clearProps: "transform",
          scrollTrigger: {
            trigger: ctaRef.current,
            start: "top 85%",
            once: true,
          },
        });
      }
    }, rootRef);

    return () => {
      mm.revert();
      ctx.revert();
    };
  }, []);

  useEffect(() => {
    if (!loadingFeed) {
      ScrollTrigger.refresh();
    }
  }, [loadingFeed]);

  const scrollToSection = useCallback((e: React.MouseEvent<HTMLElement>, selector: string) => {
    e.preventDefault();
    if (lenisRef.current) {
      lenisRef.current.scrollTo(selector, { offset: -68, duration: 1.25 });
      return;
    }
    const target = document.querySelector(selector);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  // Zero-warning 3D mouse-tilt handlers using event.currentTarget
  const handleTiltMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = e.currentTarget;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    gsap.to(el, {
      rotateY: nx * 9,
      rotateX: -ny * 8,
      transformPerspective: 1000,
      duration: 0.35,
      ease: "power2.out",
      overwrite: "auto",
    });
  };

  const handleTiltLeave = (e: React.MouseEvent<HTMLElement>) => {
    const el = e.currentTarget;
    if (!el) return;
    gsap.to(el, {
      rotateY: 0,
      rotateX: 0,
      duration: 0.55,
      ease: "power3.out",
      overwrite: "auto",
    });
  };

  const sparkPoints =
    intelRange === "30D"
      ? "0,74 36,74 72,62 108,62 144,30 180,30 216,44 252,18 288,18"
      : intelRange === "1Y"
        ? "0,22 36,22 72,48 108,16 144,58 180,40 216,66 252,14 288,18"
        : "0,66 36,52 72,52 108,34 144,68 180,26 216,54 252,16 288,18";

  return (
    <div ref={rootRef} className="lp-root">
      <CyberBackdrop />

      {/* Top Command Nav */}
      <header className="lp-header">
        <div className="lp-container lp-nav-inner">
          <div className="flex items-center gap-3">
            <GamePulseLogo size={32} />
            <span className="lp-header-store-pill lp-store-pill lp-store-pill--live">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#00ff88]" />
              STEAM + EPIC + XBOX + PS
            </span>
          </div>

          <nav className="lp-nav-links" aria-label="Landing sections">
            <a href="#app-tour" onClick={(e) => scrollToSection(e, "#app-tour")} className="lp-nav-link">
              {lang === "hi" ? "टूर" : "Tour"}
            </a>
            <a href="#dual-feed" onClick={(e) => scrollToSection(e, "#dual-feed")} className="lp-nav-link">
              {lang === "hi" ? "डील्स" : "Feed"}
            </a>
            <a href="#compare" onClick={(e) => scrollToSection(e, "#compare")} className="lp-nav-link">
              {lang === "hi" ? "तुलना" : "Compare"}
            </a>
            <a href="#xbox-spotlight" onClick={(e) => scrollToSection(e, "#xbox-spotlight")} className="lp-nav-link">
              Xbox
            </a>
            <a href="#ps-spotlight" onClick={(e) => scrollToSection(e, "#ps-spotlight")} className="lp-nav-link">
              PS
            </a>
            <a href="#alerts" onClick={(e) => scrollToSection(e, "#alerts")} className="lp-nav-link">
              {lang === "hi" ? "अलर्ट" : "Alerts"}
            </a>
            <a href="#pipeline" onClick={(e) => scrollToSection(e, "#pipeline")} className="lp-nav-link">
              {lang === "hi" ? "रोडमैप" : "Pipeline"}
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <LanguageSwitch />
            <ThemeToggle />
            <BlindsButton as={Link} to="/dashboard" variant="primary" className="px-3.5 py-2 text-[11px] sm:px-5 sm:py-2.5 sm:text-xs">
              {session ? (lang === "hi" ? "डैशबोर्ड" : "Dashboard") : lang === "hi" ? "रडार खोलें" : "Enter Radar"}
            </BlindsButton>
          </div>
        </div>
      </header>

      {/* SECTION 1 — KINETIC SPLIT-REACTOR HERO WITH MULTI-GAME LIVE DECK */}
      <section className="lp-hero">
        <div className="lp-hero-cinema-bg" aria-hidden="true" />
        <div className="lp-container lp-hero-grid">
          <div className="lp-hero-copy">
            <div className="lp-hero-stagger flex flex-wrap items-center gap-2">
              <span className="lp-store-pill lp-store-pill--steam">STEAM PACKAGES</span>
              <span className="lp-store-pill lp-store-pill--epic">EPIC GAMES STORE</span>
              <span className="lp-store-pill lp-store-pill--xbox">XBOX / MICROSOFT</span>
              <span className="lp-store-pill lp-store-pill--ps">PLAYSTATION STORE</span>
              <span className="lp-store-pill lp-store-pill--live">
                AUTO-REGION: {region} · {regionInfo.currency}
              </span>
            </div>

            <h1 className="lp-hero-stagger lp-hero-title mt-5">
              {lang === "hi" ? (
                <>
                  हर एडिशन ट्रैक करें।{" "}
                  <span className="lp-gradient-text">दोनों स्टोर पर जीतें।</span>
                </>
              ) : (
                <>
                  Track Every Edition.{" "}
                  <span className="lp-gradient-text">Beat Every Storefront.</span>
                </>
              )}
            </h1>

            <p className="lp-hero-stagger mt-5 max-w-xl text-base leading-relaxed text-[var(--gp-muted)] sm:text-lg">
              {lang === "hi"
                ? "GamePulse आपका व्यक्तिगत Steam, Epic Games, Xbox और PlayStation प्राइस इंटेलिजेंस रडार है — सटीक क्षेत्रीय कीमतें, 4 स्वतंत्र अलर्ट नियम, ट्रेलर, OST और फ्री ड्रॉप्स एक साथ।"
                : "Your personal Steam, Epic Games, Xbox & PlayStation price intelligence platform. Lock exact editions, track native regional currencies without fake conversions, preview trailers + OSTs on hover, and fire 4 independent alert rules."}
            </p>

            <div className="lp-hero-stagger mt-7 flex flex-wrap items-center gap-4">
              <BlindsButton as={Link} to="/dashboard" variant="primary" className="px-8 py-4 text-sm font-bold">
                {session
                  ? lang === "hi"
                    ? "मेरा रडार खोलें"
                    : "Open My Radar"
                  : lang === "hi"
                    ? "फ्री ट्रैकिंग शुरू करें"
                    : "Launch 4-Store Radar"}
              </BlindsButton>
              <a
                href="#app-tour"
                onClick={(e) => scrollToSection(e, "#app-tour")}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface)] px-6 py-4 font-mono-num text-xs font-bold uppercase tracking-wider text-[var(--gp-text)] transition hover:border-[var(--gp-accent)]"
              >
                {lang === "hi" ? "ऐप टूर देखें ↓" : "Tour the Platform ↓"}
              </a>
            </div>

            <div className="lp-hero-stagger mt-8 grid grid-cols-1 gap-3 sm:grid-cols-3 max-w-lg">
              <div className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)]/80 p-3.5">
                <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">
                  Storefronts
                </p>
                <p className="mt-1 font-display text-base font-extrabold text-[var(--gp-accent)] xl:text-lg">
                  Steam · Epic · Xbox · PS
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)]/80 p-3.5">
                <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">
                  Alert Rules
                </p>
                <p className="mt-1 font-display text-base font-extrabold text-[#c084fc] xl:text-lg">
                  4 Independent
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)]/80 p-3.5">
                <p className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--gp-muted)]">
                  Price Sweep
                </p>
                <p className="mt-1 font-display text-base font-extrabold text-[#00ff88] xl:text-lg">
                  Every 6h
                </p>
              </div>
            </div>
          </div>

          {/* Interactive 3D Multi-Game Telemetry Deck (6 live games across Steam + Epic) */}
          <div
            ref={heroDeckRef}
            onMouseMove={handleTiltMove}
            onMouseLeave={handleTiltLeave}
            className="lp-hero-deck"
          >
            <div className="lp-scanline" aria-hidden="true" />
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--gp-border)] pb-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "dual", label: "ALL (6)" },
                  { id: "steam", label: "STEAM" },
                  { id: "epic", label: "EPIC" },
                  { id: "xbox", label: "XBOX" },
                  { id: "ps", label: "PS" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHeroStoreTab(tab.id)}
                    className={`lp-tab-btn ${
                      heroStoreTab === tab.id
                        ? tab.id === "epic"
                          ? "lp-tab-btn--epic-active"
                          : tab.id === "xbox"
                            ? "lp-tab-btn--xbox-active"
                            : tab.id === "ps"
                              ? "lp-tab-btn--ps-active"
                              : "lp-tab-btn--active"
                        : ""
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                {heroRegionPills.map((cc) => (
                  <button
                    key={cc}
                    type="button"
                    onClick={() => selectRegion(cc)}
                    className={`rounded-lg px-2.5 py-1.5 font-mono-num text-xs font-bold transition ${
                      region === cc
                        ? "bg-[var(--gp-accent)]/20 text-[var(--gp-accent)] border border-[var(--gp-accent)]/50"
                        : "text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                    }`}
                  >
                    {cc}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative z-10 mt-3.5 space-y-2.5">
              {loadingFeed && heroGamesList.length === 0
                ? Array.from({ length: 4 }).map((_, idx) => (
                    <div
                      key={`hsk-${idx}`}
                      className="h-14 animate-pulse rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)]/70"
                    />
                  ))
                : heroGamesList.map((g) => (
                    <div key={g.id} className="lp-hero-game-row">
                      {g.coverImageUrl && (
                        <img
                          src={g.coverImageUrl}
                          alt={g.title}
                          className="h-11 w-18 shrink-0 rounded-lg object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`font-mono-num text-[9px] font-extrabold uppercase ${
                              g.store === "epic"
                                ? "text-[#c084fc]"
                                : g.store === "xbox"
                                  ? "text-emerald-400"
                                  : g.store === "ps"
                                    ? "text-indigo-300"
                                    : "text-[#00f0ff]"
                            }`}
                          >
                            {g.store === "epic" ? "EPIC" : g.store === "xbox" ? "XBOX" : g.store === "ps" ? "PS" : "STEAM"}
                          </span>
                          {g.isFreeDrop && (
                            <span className="font-mono-num text-[9px] font-extrabold text-[#00ff88]">
                              · FREE DROP
                            </span>
                          )}
                        </div>
                        <p className="truncate font-display text-sm font-bold">
                          {localizeGameTitle(g.title, lang)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {(g.discountPercent ?? 0) > 0 && (
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono-num text-[11px] font-extrabold ${
                              g.store === "epic"
                                ? "bg-[#a855f7]/20 text-[#c084fc]"
                                : "bg-[#00ff88]/15 text-[#00ff88]"
                            }`}
                          >
                            -{g.discountPercent}%
                          </span>
                        )}
                        <span
                          className={`font-mono-num text-sm font-extrabold ${
                            g.store === "epic" ? "text-[#c084fc]" : "text-[var(--gp-accent)]"
                          }`}
                        >
                          {formatMoney(g.currentPrice, g.currency)}
                        </span>
                      </div>
                    </div>
                  ))}
            </div>

            <div className="relative z-10 mt-3 flex items-center justify-between rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg)]/70 px-3.5 py-2 font-mono-num text-[11px] text-[var(--gp-muted)]">
              <span>
                Region: {region} ({localizeCurrency(regionInfo.currency, lang)})
                {region === detectedRegion ? " · Auto-Detected" : ""}
              </span>
              <span className="text-[var(--gp-accent-2)]">● Live Telemetry</span>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2 — LEONIDA SCRUBBED IRIS-MASK MANIFESTO PORTAL */}
      <section className="lp-portal-section" aria-label="GamePulse Core Architecture">
        <div className="lp-container">
          <div ref={portalRef} className="lp-portal-frame">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="lp-section-kicker">4-STORE ARCHITECTURE // NO COMPROMISES</span>
              <span className="lp-store-pill lp-store-pill--live">42+ NATIVE CURRENCIES</span>
            </div>
            <h2 className="mt-3 font-display text-2xl font-extrabold sm:text-4xl">
              Built for Gamers Who Refuse Fake Discounts.
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { tag: "01 // STEAM + EPIC + XBOX + PS", title: "Quad-Storefront Lock", desc: "Track Steam packages, Epic offers, Xbox Store, and PlayStation Store listings in one unified watchlist." },
                { tag: "02 // NATIVE CURRENCY", title: "Zero Fake Conversions", desc: "INR, USD, EUR, GBP, CAD & AUD stay strictly isolated per region." },
                { tag: "03 // EDITION GUARD", title: "No Accidental DLCs", desc: "Distinguishes Standard, Deluxe & Ultimate editions from upgrades and OSTs." },
                { tag: "04 // 6H AUTOMATION", title: "Resend Deal Dispatches", desc: "Idempotent SQL rule checks every 6 hours with instant email delivery." },
              ].map((pillar) => (
                <div
                  key={pillar.tag}
                  className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg)]/80 p-4"
                >
                  <span className="font-mono-num text-[10px] font-bold text-[var(--gp-accent)]">
                    {pillar.tag}
                  </span>
                  <h3 className="mt-1.5 font-display text-base font-bold">{pillar.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--gp-muted)]">{pillar.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3 — PINNED ROCKSTAR-STYLE HORIZONTAL APP TOUR */}
      <section id="app-tour" ref={tourSectionRef} className="lp-tour-section">
        <span className="lp-watermark" aria-hidden="true">01</span>
        <div className="lp-container">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="lp-section-kicker">INSIDE GAMEPULSE // INTERACTIVE APP TOUR</p>
              <h2 className="lp-section-title">
                Every Module Inside Your Radar.
              </h2>
            </div>
            <span className="lp-store-pill lp-store-pill--live">
              SCROLL TO EXPLORE 4 CHAPTERS →
            </span>
          </div>

          <div className="lp-tour-viewport">
            <div ref={tourTrackRef} className="lp-tour-track">
              {/* Slide 1: My Games Hover Cards */}
              <div className="lp-tour-slide">
                <div className="flex items-center justify-between">
                  <span className="lp-store-pill lp-store-pill--steam">01 // MY GAMES</span>
                  <span className="font-mono-num text-[11px] text-[#00ff88]">
                    HLS TRAILERS + SPOTIFY OST
                  </span>
                </div>
                <h3 className="mt-3 font-display text-2xl font-extrabold">
                  Cinematic Watchlist Cards
                </h3>
                <p className="mt-2 text-sm text-[var(--gp-muted)]">
                  Hover any Steam or Epic card in My Games to stream HD HLS trailers, cycle screenshots, or switch to verified Spotify/iTunes/Deezer OST previews—plus instant `Steam ↗`, `Epic ↗`, Pause/Resume, and Eject GSAP actions.
                </p>
                <div className="mt-5 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg)]/85 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="lp-store-pill lp-store-pill--epic">4 STORES · IN</span>
                      <span className="lp-store-pill lp-store-pill--live">ACTIVE</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="lp-store-pill lp-store-pill--steam">TRAILER</span>
                      <span className="lp-store-pill lp-store-pill--epic">OST</span>
                    </div>
                  </div>
                  <div className="mt-4 flex items-baseline justify-between">
                    <div>
                      <p className="font-display text-lg font-bold">CONTROL Resonant</p>
                      <p className="font-mono-num text-xs text-[var(--gp-muted)]">
                        Digital Deluxe Edition · Target ≤ ₹1,499
                      </p>
                    </div>
                    <div className="flex gap-2 font-mono-num text-xs font-bold text-[var(--gp-accent)]">
                      <span>Steam ↗</span>
                      <span>Epic ↗</span>
                      <span>ARM ⚙</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Slide 2: Overview & Cross-Store Compare */}
              <div className="lp-tour-slide">
                <div className="flex items-center justify-between">
                  <span className="lp-store-pill lp-store-pill--epic">02 // OVERVIEW</span>
                  <span className="font-mono-num text-[11px] text-[#c084fc]">
                    STEAM VS EPIC + FREE DROPS
                  </span>
                </div>
                <h3 className="mt-3 font-display text-2xl font-extrabold">
                  4-Storefront Intelligence Hub
                </h3>
                <p className="mt-2 text-sm text-[var(--gp-muted)]">
                  Compare Steam, Epic, Xbox & PlayStation prices side-by-side without mixing currencies, claim weekly 100% OFF Epic Free Drops before they expire, and track regional top deals across 42+ currencies.
                </p>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#00f0ff]/35 bg-[var(--gp-bg)]/85 p-3.5">
                    <span className="font-mono-num text-[10px] font-bold text-[#00f0ff]">STEAM · IN</span>
                    <p className="mt-1 font-display text-sm font-bold">Cyberpunk 2077</p>
                    <p className="font-mono-num text-base font-extrabold text-[var(--gp-accent)]">₹2,999</p>
                  </div>
                  <div className="rounded-xl border border-[#a855f7]/35 bg-[var(--gp-bg)]/85 p-3.5">
                    <span className="font-mono-num text-[10px] font-bold text-[#c084fc]">EPIC · USD</span>
                    <p className="mt-1 font-display text-sm font-bold">Phantom Liberty</p>
                    <p className="font-mono-num text-base font-extrabold text-[#c084fc]">$17.99</p>
                  </div>
                </div>
              </div>

              {/* Slide 3: Price History & Deal Verdicts */}
              <div className="lp-tour-slide">
                <div className="flex items-center justify-between">
                  <span className="lp-store-pill lp-store-pill--steam">03 // PRICE HISTORY</span>
                  <span className="font-mono-num text-[11px] text-[#00ff88]">
                    ALL-TIME LOW VERDICTS
                  </span>
                </div>
                <h3 className="mt-3 font-display text-2xl font-extrabold">
                  Real Historical Verdicts
                </h3>
                <p className="mt-2 text-sm text-[var(--gp-muted)]">
                  Every 6h check records verified price snapshots in Supabase. Inspect 7D, 30D, 90D, 6M, 1Y, and All-Time charts per edition and region—never mixing INR, USD, EUR, or GBP.
                </p>
                <div className="mt-5 grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg)]/85 p-3">
                    <p className="font-mono-num text-[10px] text-[var(--gp-muted)]">LOWEST</p>
                    <p className="mt-1 font-mono-num text-base font-extrabold text-[#00ff88]">₹999</p>
                  </div>
                  <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg)]/85 p-3">
                    <p className="font-mono-num text-[10px] text-[var(--gp-muted)]">HIGHEST</p>
                    <p className="mt-1 font-mono-num text-base font-extrabold">₹2,999</p>
                  </div>
                  <div className="rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg)]/85 p-3">
                    <p className="font-mono-num text-[10px] text-[var(--gp-muted)]">VERDICT</p>
                    <p className="mt-1 font-mono-num text-xs font-extrabold text-[#00f0ff]">BUY NOW</p>
                  </div>
                </div>
              </div>

              {/* Slide 4: Alert Activity & Resend Email Dispatch */}
              <div className="lp-tour-slide">
                <div className="flex items-center justify-between">
                  <span className="lp-store-pill lp-store-pill--live">04 // ALERT DISPATCH</span>
                  <span className="font-mono-num text-[11px] text-[#00ff88]">
                    RESEND EMAIL + IN-APP LOG
                  </span>
                </div>
                <h3 className="mt-3 font-display text-2xl font-extrabold">
                  Zero-Duplicate Email & HUD Alerts
                </h3>
                <p className="mt-2 text-sm text-[var(--gp-muted)]">
                  Triggered Steam & Epic alerts persist in Alert Activity even if email retries are needed—delivering crisp Resend dispatches with previous price, new price, discount %, and direct store link.
                </p>
                <div className="mt-5 rounded-2xl border border-[#00ff88]/35 bg-[var(--gp-bg)]/85 p-4">
                  <div className="flex items-center justify-between font-mono-num text-[10px]">
                    <span className="font-bold text-[#00ff88]">GAMEPULSE DEAL ALERT // DELIVERED</span>
                    <span className="text-[var(--gp-muted)]">RESEND API</span>
                  </div>
                  <p className="mt-2 font-display text-base font-bold">
                    Cyberpunk 2077 Ultimate Edition · Steam · IN
                  </p>
                  <p className="mt-1 font-mono-num text-xs text-[var(--gp-accent)]">
                    Dropped to ₹999 (66% OFF · Saved ₹2,000) — Target reached!
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4 — LIVE DUAL-STORE RADAR (STEAM + EPIC GAMES) */}
      <section id="dual-feed" className="lp-section">
        <span className="lp-watermark" aria-hidden="true">02</span>
        <div className="lp-container">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="lp-section-kicker">01 // LIVE 4-STORE FEED</p>
              <h2 className="lp-section-title">
                <TypewriterText
                  text={lang === "hi" ? "स्टीम, एपिक, एक्सबॉक्स और प्लेस्टेशन — लाइव डील्स" : "Steam, Epic, Xbox & PlayStation, Live in One Feed."}
                  triggerKey={lang}
                />
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: "all", label: "ALL STORES" },
                { id: "steam", label: "STEAM" },
                { id: "epic", label: "EPIC" },
                { id: "xbox", label: "XBOX" },
                { id: "ps", label: "PS" },
              ].map((sf) => (
                <button
                  key={sf.id}
                  type="button"
                  onClick={() => setStoreFilter(sf.id)}
                  className={`lp-tab-btn ${
                    storeFilter === sf.id
                      ? sf.id === "epic"
                        ? "lp-tab-btn--epic-active"
                        : sf.id === "xbox"
                          ? "lp-tab-btn--xbox-active"
                          : sf.id === "ps"
                            ? "lp-tab-btn--ps-active"
                            : "lp-tab-btn--active"
                      : ""
                  }`}
                >
                  {sf.label}
                </button>
              ))}
              <div className="h-5 w-px bg-[var(--gp-border)] mx-1 hidden sm:block" />
              {feedRegionPills.map((r) => (
                <button
                  key={r.code}
                  type="button"
                  onClick={() => selectRegion(r.code)}
                  className={`lp-tab-btn ${region === r.code ? "lp-tab-btn--active" : ""}`}
                >
                  {r.code} · {r.currency}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {loadingFeed
              ? Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={`sk-${idx}`}
                    className="h-64 animate-pulse rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)]/70"
                  />
                ))
              : visibleFeed.map((deal) => (
                  <TiltCard
                    key={deal.id}
                    className={`lp-feed-card lp-deal-card ${
                      deal.store === "epic" ? "lp-deal-card--epic" : ""
                    }`}
                  >
                    <div className="relative h-40 w-full overflow-hidden bg-black/40">
                      {deal.coverImageUrl && (
                        <img
                          src={deal.coverImageUrl}
                          alt={deal.title}
                          loading="lazy"
                          className="lp-leonida-img h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                      <div className="absolute top-3 left-3 flex items-center gap-1.5">
                        <span
                          className={`lp-store-pill ${
                            deal.store === "epic"
                              ? "lp-store-pill--epic"
                              : deal.store === "xbox"
                                ? "lp-store-pill--xbox"
                                : deal.store === "ps"
                                  ? "lp-store-pill--ps"
                                  : "lp-store-pill--steam"
                          }`}
                        >
                          {deal.store === "epic" ? "EPIC GAMES" : deal.store === "xbox" ? "XBOX STORE" : deal.store === "ps" ? "PS STORE" : "STEAM"}
                        </span>
                        {deal.isFreeDrop && (
                          <span className="lp-store-pill lp-store-pill--live">FREE DROP</span>
                        )}
                      </div>
                      {(deal.discountPercent ?? 0) > 0 && (
                        <span className="absolute top-3 right-3 rounded-lg bg-[#00ff88] px-2.5 py-1 font-mono-num text-xs font-extrabold text-[#041019]">
                          -{deal.discountPercent}%
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <h3 className="font-display truncate text-base font-bold">
                          {localizeGameTitle(deal.title, lang)}
                        </h3>
                        <div className="mt-2 flex items-baseline gap-2.5">
                          <span className="font-mono-num text-lg font-extrabold text-[var(--gp-accent)]">
                            {formatMoney(deal.currentPrice, deal.currency)}
                          </span>
                          {deal.originalPrice != null && deal.currentPrice != null && deal.originalPrice > deal.currentPrice && (
                            <span className="font-mono-num text-xs text-[var(--gp-muted)] line-through">
                              {formatMoney(deal.originalPrice, deal.currency)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-[var(--gp-border)] pt-3">
                        <a
                          href={deal.storeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono-num text-[11px] font-bold text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                        >
                          {deal.store === "epic" ? "Epic Store ↗" : deal.store === "xbox" ? "Xbox Store ↗" : deal.store === "ps" ? "PS Store ↗" : "Steam Store ↗"}
                        </a>
                        <Link
                          to="/dashboard"
                          className="font-mono-num text-[11px] font-bold text-[var(--gp-accent)] hover:underline"
                        >
                          Track Edition →
                        </Link>
                      </div>
                    </div>
                  </TiltCard>
                ))}
          </div>
        </div>
      </section>

      {/* SECTION 5 — STEAM VS EPIC LIVE COMPARE & EPIC WEEKLY FREE DROPS */}
      <section id="compare" className="lp-section">
        <span className="lp-watermark" aria-hidden="true">03</span>
        <div className="lp-container grid gap-6 lg:grid-cols-2">
          {/* Left: Live Cross-Storefront Compare */}
          <div className="lp-compare-left lp-panel p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="lp-section-kicker">02 // CROSS-STOREFRONT COMPARE</p>
                <h3 className="mt-1 font-display text-2xl font-extrabold">
                  Steam · Epic · Xbox · PlayStation Duel
                </h3>
              </div>
              <span className="lp-store-pill lp-store-pill--live">LIVE API</span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                triggerCompare(compareInput);
              }}
              className="mt-4 flex gap-2"
            >
              <input
                type="text"
                value={compareInput}
                onChange={(e) => setCompareInput(e.target.value)}
                placeholder="Search any title (e.g. Cyberpunk 2077, Control)..."
                className="flex-1 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg)] px-3.5 py-2.5 text-sm text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
              />
              <BlindsButton type="submit" variant="primary" className="px-6 py-2.5 text-xs font-bold">
                Compare
              </BlindsButton>
            </form>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {["Cyberpunk 2077", "Alan Wake 2", "Control", "Hogwarts Legacy"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setCompareInput(preset);
                    triggerCompare(preset);
                  }}
                  className="rounded-lg border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-2.5 py-1 font-mono-num text-[10px] font-bold text-[var(--gp-muted)] hover:border-[var(--gp-accent)] hover:text-[var(--gp-text)]"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#00f0ff]/30 bg-[var(--gp-bg-elevated)] p-4">
                <span className="lp-store-pill lp-store-pill--steam">STEAM · {region}</span>
                {compareData.loading ? (
                  <p className="mt-3 text-xs text-[var(--gp-muted)]">Scanning Steam...</p>
                ) : compareData.steam[0] ? (
                  <div className="mt-3">
                    <p className="font-display text-sm font-bold truncate">
                      {compareData.steam[0].title}
                    </p>
                    <p className="mt-1 font-mono-num text-base font-extrabold text-[var(--gp-accent)]">
                      {compareData.steam[0].currentPrice !== null
                        ? formatMoney(
                            compareData.steam[0].currentPrice,
                            compareData.steam[0].currency || regionInfo.currency,
                          )
                        : "Upcoming / TBA"}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[var(--gp-muted)]">No Steam listing found.</p>
                )}
              </div>

              <div className="rounded-2xl border border-[#a855f7]/35 bg-[var(--gp-bg-elevated)] p-4">
                <span className="lp-store-pill lp-store-pill--epic">EPIC GAMES</span>
                {compareData.loading ? (
                  <p className="mt-3 text-xs text-[var(--gp-muted)]">Scanning Epic...</p>
                ) : compareData.epic[0] ? (
                  <div className="mt-3">
                    <p className="font-display text-sm font-bold truncate">
                      {compareData.epic[0].title}
                    </p>
                    <p className="mt-1 font-mono-num text-base font-extrabold text-[#c084fc]">
                      {formatMoney(
                        compareData.epic[0].currentPrice,
                        compareData.epic[0].currency || "USD",
                      )}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[var(--gp-muted)]">No Epic listing found.</p>
                )}
              </div>

              <div className="rounded-2xl border border-emerald-400/35 bg-[var(--gp-bg-elevated)] p-4">
                <span className="lp-store-pill lp-store-pill--xbox">XBOX · {region}</span>
                {compareData.loading ? (
                  <p className="mt-3 text-xs text-[var(--gp-muted)]">Scanning Xbox...</p>
                ) : compareData.xbox?.[0] ? (
                  <div className="mt-3">
                    <p className="font-display text-sm font-bold truncate">
                      {compareData.xbox[0].title}
                    </p>
                    <p className="mt-1 font-mono-num text-base font-extrabold text-emerald-400">
                      {formatMoney(
                        compareData.xbox[0].currentPrice,
                        compareData.xbox[0].currency || regionInfo.currency,
                      )}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[var(--gp-muted)]">No Xbox listing found.</p>
                )}
              </div>

              <div className="rounded-2xl border border-indigo-400/35 bg-[var(--gp-bg-elevated)] p-4">
                <span className="lp-store-pill lp-store-pill--ps">PS STORE · {region}</span>
                {compareData.loading ? (
                  <p className="mt-3 text-xs text-[var(--gp-muted)]">Scanning PlayStation...</p>
                ) : compareData.ps?.[0] ? (
                  <div className="mt-3">
                    <p className="font-display text-sm font-bold truncate">
                      {compareData.ps[0].title}
                    </p>
                    <p className="mt-1 font-mono-num text-base font-extrabold text-indigo-300">
                      {compareData.ps[0].currentPrice !== null && compareData.ps[0].currentPrice !== undefined
                        ? formatMoney(
                            compareData.ps[0].currentPrice,
                            compareData.ps[0].currency || regionInfo.currency,
                          )
                        : "TBA"}
                    </p>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[var(--gp-muted)]">No PlayStation listing found.</p>
                )}
              </div>
            </div>
          </div>

          {/* Right: Steam 100% OFF (above) + Epic Weekly Free Drops */}
          <div className="lp-compare-right space-y-6">
            {steamFreeGames.length > 0 && (
              <div className="lp-panel p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="lp-section-kicker" style={{ color: "#00f0ff" }}>
                      03A // STEAM 100% OFF · LIMITED TIME
                    </p>
                    <h3 className="mt-1 font-display text-2xl font-extrabold">
                      Free to Keep on Steam
                    </h3>
                  </div>
                  <span className="lp-store-pill lp-store-pill--steam">STEAM FREE</span>
                </div>
                <div className="mt-4 space-y-3">
                  {steamFreeGames.slice(0, 3).map((game) => (
                    <a
                      key={game.id}
                      href={game.storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-3.5 rounded-2xl border border-[#00f0ff]/30 bg-[var(--gp-bg-elevated)] p-3 transition hover:border-[#00f0ff]"
                    >
                      {game.coverImageUrl && (
                        <img
                          src={game.coverImageUrl}
                          alt={game.title}
                          loading="lazy"
                          className="h-16 w-24 shrink-0 rounded-xl object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="font-mono-num text-[10px] font-extrabold text-[#00f0ff]">
                          WAS PAID · 100% OFF NOW
                        </span>
                        <p className="mt-0.5 truncate font-display text-sm font-bold">
                          {game.title}
                        </p>
                        <p className="text-xs text-[var(--gp-muted)]">
                          Claim on Steam ↗
                        </p>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="lp-panel p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="lp-section-kicker" style={{ color: "#c084fc" }}>
                  03 // EPIC FREE VAULT
                </p>
                <h3 className="mt-1 font-display text-2xl font-extrabold">
                  Weekly 100% OFF Drops
                </h3>
              </div>
              <span className="lp-store-pill lp-store-pill--epic">EPIC STORE</span>
            </div>

            <div className="mt-5 space-y-3">
              {epicFree.freeNow.length === 0 && epicFree.upcoming.length === 0 ? (
                <p className="text-sm text-[var(--gp-muted)]">
                  Fetching live Epic Games Store free promotions...
                </p>
              ) : (
                <>
                  {epicFree.freeNow.slice(0, 2).map((drop) => (
                    <a
                      key={drop.id}
                      href={drop.storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-3.5 rounded-2xl border border-[#00ff88]/30 bg-[var(--gp-bg-elevated)] p-3 transition hover:border-[#00ff88]"
                    >
                      {drop.coverImageUrl && (
                        <img
                          src={drop.coverImageUrl}
                          alt={drop.title}
                          className="h-16 w-24 shrink-0 rounded-xl object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="font-mono-num text-[10px] font-extrabold text-[#00ff88]">
                          FREE NOW {drop.endDate ? `· ENDS ${formatShortDate(drop.endDate).toUpperCase()}` : ""}
                        </span>
                        <p className="mt-0.5 truncate font-display text-sm font-bold">
                          {drop.title}
                        </p>
                        <p className="text-xs text-[var(--gp-muted)]">
                          Claim on Epic Games Store ↗
                        </p>
                      </div>
                    </a>
                  ))}
                  {epicFree.upcoming.slice(0, 1).map((drop) => (
                    <div
                      key={drop.id}
                      className="flex items-center gap-3.5 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg)]/70 p-3"
                    >
                      {drop.coverImageUrl && (
                        <img
                          src={drop.coverImageUrl}
                          alt={drop.title}
                          className="h-14 w-20 shrink-0 rounded-xl object-cover opacity-80"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="font-mono-num text-[10px] font-bold text-[#c084fc]">
                          UPCOMING {drop.startDate ? `· ${formatShortDate(drop.startDate).toUpperCase()}` : ""}
                        </span>
                        <p className="mt-0.5 truncate font-display text-sm font-bold">
                          {drop.title}
                        </p>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5B — DEDICATED XBOX / MICROSOFT STORE SPOTLIGHT */}
      <section id="xbox-spotlight" className="lp-section">
        <span className="lp-watermark" aria-hidden="true">XB</span>
        <div className="lp-container space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="lp-section-kicker" style={{ color: "#34d399" }}>
                03B // XBOX &amp; MICROSOFT STORE
              </p>
              <h2 className="lp-section-title">Console &amp; PC Tracking on Xbox.</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--gp-muted)]">
                Powered directly by Microsoft&apos;s Display Catalog API with smart title matching, edition grouping, native regional pricing, and 1080p HLS trailers.
              </p>
            </div>
            <span className="lp-store-pill lp-store-pill--xbox">XBOX LIVE API</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                kicker: "01 // CATALOG",
                title: "Native Regional Pricing",
                desc: "Pulls real INR, USD, GBP, EUR, CAD & AUD prices directly from Microsoft's Display Catalog without fake conversions.",
              },
              {
                kicker: "02 // SMART SEARCH",
                title: "Roman & Arabic Numerals",
                desc: "Type \"gta 6\" or \"Final Fantasy 16\" — algorithmic 2–39 numeral conversion & edition fan-out find Standard, Deluxe & Ultimate.",
              },
              {
                kicker: "03 // MEDIA ENGINE",
                title: "1080p HLS Trailers",
                desc: "Hover any tracked Xbox card to stream official Microsoft Store trailers and high-res screenshots with verified OST themes.",
              },
              {
                kicker: "04 // MULTI-STORE",
                title: "Unified Card Merge",
                desc: "Track the same game edition on Xbox + PlayStation + Steam together under one card with independent store alert rules.",
              },
            ].map((item) => (
              <div key={item.kicker} className="lp-panel p-5">
                <span className="font-mono-num text-[10px] font-bold tracking-[0.18em] text-emerald-400">
                  {item.kicker}
                </span>
                <h3 className="mt-2 font-display text-lg font-bold">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--gp-muted)]">{item.desc}</p>
              </div>
            ))}
          </div>

          {/* UNIFIED DUAL-LANE XBOX GAME PASS ARCADE SHOWCASE */}
          <div id="xbox-gamepass" className="lp-panel p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="lp-section-kicker" style={{ color: "#34d399" }}>
                  03B // XBOX GAME PASS · DUAL-LANE ARCADE
                </p>
                <h3 className="mt-1 font-display text-2xl font-extrabold">
                  {xboxGamePass.monthLabel
                    ? `${xboxGamePass.monthLabel} Game Pass Lineup`
                    : "Xbox Game Pass Monthly Lineup"}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {xboxGamePass.games.length > 0 && (
                  <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    +{xboxGamePass.games.length} Added
                  </span>
                )}
                {xboxGamePass.leaving?.length > 0 && (
                  <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    {xboxGamePass.leaving.length} Leaving
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setGpPaused((p) => !p)}
                  className="rounded-full border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-3 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-text-soft)] transition hover:border-emerald-400/60 hover:text-white"
                >
                  {gpPaused ? "▶ Resume" : "⏸ Pause"}
                </button>
                {xboxGamePass.announcementUrl && (
                  <a
                    href={xboxGamePass.announcementUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="lp-store-pill lp-store-pill--xbox hover:border-emerald-300"
                  >
                    XBOX WIRE ↗
                  </a>
                )}
              </div>
            </div>

            <div className="mt-5 space-y-5">
              <div>
                <p className="lp-marquee-lane-label text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Joining This Month
                </p>
                {xboxGamePass.games.length === 0 ? (
                  <p className="text-sm text-[var(--gp-muted)]">
                    Fetching this month&apos;s Xbox Game Pass additions from Xbox Wire...
                  </p>
                ) : (
                  <div className={`lp-marquee-viewport ${gpPaused ? "lp-marquee-viewport--paused" : ""}`}>
                    <div className="lp-marquee-track">
                      {[...xboxGamePass.games, ...xboxGamePass.games].map((game, idx) => (
                        <a
                          key={`${game.id}-${idx}`}
                          href={game.storeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="lp-marquee-card lp-marquee-card--xbox"
                        >
                          {game.coverImageUrl ? (
                            <img
                              src={game.coverImageUrl}
                              alt={game.title}
                              loading="lazy"
                              className="lp-marquee-card__img"
                            />
                          ) : (
                            <div className="lp-marquee-card__fallback" aria-hidden="true">
                              {game.title.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="lp-marquee-card__vignette" aria-hidden="true" />
                          <span className="lp-marquee-card__badge">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            {game.dateLabel ? game.dateLabel.toUpperCase() : "NEW"}
                          </span>
                          <div className="lp-marquee-card__content">
                            <p className="truncate font-display text-sm font-extrabold text-white">
                              {game.title}
                            </p>
                            <p className="mt-0.5 truncate font-mono-num text-[10px] text-slate-300/85">
                              {game.platforms || "Xbox Game Pass ↗"}
                            </p>
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {xboxGamePass.leaving?.length > 0 && (
                <div>
                  <p className="lp-marquee-lane-label text-amber-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    Leaving Soon · Play or Save Before Removal
                  </p>
                  <div className={`lp-marquee-viewport ${gpPaused ? "lp-marquee-viewport--paused" : ""}`}>
                    <div className="lp-marquee-track lp-marquee-track--reverse">
                      {[...xboxGamePass.leaving, ...xboxGamePass.leaving].map((game, idx) => (
                        <a
                          key={`${game.id}-${idx}`}
                          href={game.storeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="lp-marquee-card lp-marquee-card--leaving"
                        >
                          {game.coverImageUrl ? (
                            <img
                              src={game.coverImageUrl}
                              alt={game.title}
                              loading="lazy"
                              className="lp-marquee-card__img"
                            />
                          ) : (
                            <div className="lp-marquee-card__fallback" aria-hidden="true">
                              {game.title.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="lp-marquee-card__vignette" aria-hidden="true" />
                          <span className="lp-marquee-card__badge">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                            {game.leaveDate ? `LEAVING ${game.leaveDate.toUpperCase()}` : "LEAVING SOON"}
                          </span>
                          <div className="lp-marquee-card__content">
                            <p className="truncate font-display text-sm font-extrabold text-white">
                              {game.title}
                            </p>
                            <p className="mt-0.5 truncate font-mono-num text-[10px] text-slate-300/85">
                              {game.platforms || "Save before it leaves ↗"}
                            </p>
                          </div>
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5C — DEDICATED PLAYSTATION STORE SPOTLIGHT */}
      <section id="ps-spotlight" className="lp-section">
        <span className="lp-watermark" aria-hidden="true">PS</span>
        <div className="lp-container space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="lp-section-kicker" style={{ color: "#a5b4fc" }}>
                03C // PLAYSTATION STORE (PS4 &amp; PS5)
              </p>
              <h2 className="lp-section-title">PlayStation Deals With Privacy First.</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--gp-muted)]">
                Built for Sony&apos;s PS4/PS5 catalog and modern dynamic pricing — public prices work out of the box with zero login, plus an optional session-only PSN connector for your exact account price.
              </p>
            </div>
            <span className="lp-store-pill lp-store-pill--ps">PS4 / PS5 LIVE</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                kicker: "01 // CATALOG",
                title: "PS4 & PS5 Edition Lock",
                desc: "Groups Standard, Digital Deluxe, Director's Cut & Ultimate editions cleanly with native regional currency support.",
              },
              {
                kicker: "02 // MEDIA",
                title: "Direct MP4 Trailers",
                desc: "Streams official PlayStation Store MP4 trailers and concept artwork on hover with strict title matching.",
              },
              {
                kicker: "03 // DYNAMIC PRICING",
                title: "Zero-Storage PSN Session",
                desc: "Optional tab-only npsso connector fetches your logged-in price in memory — never saved to our database and wiped on tab close.",
              },
              {
                kicker: "04 // TRANSPARENCY",
                title: "PS Plus & Public Badges",
                desc: "Toggle PS Plus reward pricing in Settings and see clear My Price vs. Public* badges with direct PS Store links.",
              },
            ].map((item) => (
              <div key={item.kicker} className="lp-panel p-5">
                <span className="font-mono-num text-[10px] font-bold tracking-[0.18em] text-indigo-300">
                  {item.kicker}
                </span>
                <h3 className="mt-2 font-display text-lg font-bold">{item.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[var(--gp-muted)]">{item.desc}</p>
              </div>
            ))}
          </div>

          {/* LIVE PS PLUS MONTHLY FREE-TO-KEEP GAMES */}
          <div id="ps-plus-monthly" className="lp-panel p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="lp-section-kicker" style={{ color: "#a5b4fc" }}>
                  03D // PS PLUS ESSENTIAL · FREE TO KEEP
                </p>
                <h3 className="mt-1 font-display text-2xl font-extrabold">
                  {psPlusMonthly.monthLabel
                    ? `${psPlusMonthly.monthLabel} Monthly Games`
                    : "PS Plus Monthly Free Games"}
                </h3>
              </div>
              {psPlusMonthly.announcementUrl && (
                <a
                  href={psPlusMonthly.announcementUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="lp-store-pill lp-store-pill--ps hover:border-indigo-300"
                >
                  PS BLOG ↗
                </a>
              )}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {psPlusMonthly.games.length === 0 ? (
                <p className="text-sm text-[var(--gp-muted)]">
                  Fetching this month&apos;s PlayStation Plus Essential lineup from PlayStation Blog...
                </p>
              ) : (
                psPlusMonthly.games.map((game) => (
                  <a
                    key={game.id}
                    href={game.storeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3.5 rounded-2xl border border-indigo-400/30 bg-[var(--gp-bg-elevated)] p-3.5 transition hover:border-indigo-300"
                  >
                    {game.coverImageUrl ? (
                      <img
                        src={game.coverImageUrl}
                        alt={game.title}
                        loading="lazy"
                        className="h-16 w-24 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl border border-indigo-400/25 bg-indigo-400/10 font-mono-num text-[10px] font-extrabold text-indigo-300">
                        PS PLUS
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="font-mono-num text-[10px] font-extrabold text-indigo-300">
                        FREE TO KEEP · PS PLUS
                      </span>
                      <p className="mt-0.5 truncate font-display text-sm font-bold">
                        {game.title}
                      </p>
                      <p className="text-xs text-[var(--gp-muted)]">
                        {game.originalPrice
                          ? `Worth ${formatMoney(game.originalPrice, game.currency)} · Claim on PS Store ↗`
                          : "Claim on PS Store ↗"}
                      </p>
                    </div>
                  </a>
                ))
              )}
            </div>
          </div>

          {/* LIVE PS PLUS EXTRA & PREMIUM GAME CATALOG MARQUEE */}
          {psPlusMonthly.catalog?.length > 0 && (
            <div id="ps-plus-catalog" className="lp-panel p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="lp-section-kicker" style={{ color: "#a5b4fc" }}>
                    03E // PS PLUS EXTRA &amp; PREMIUM · GAME CATALOG
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-extrabold">
                    {psPlusMonthly.catalogMonthLabel
                      ? `${psPlusMonthly.catalogMonthLabel} Game Catalog Additions`
                      : "New in Game Catalog"}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPsPaused((p) => !p)}
                    className="rounded-full border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-3 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-text-soft)] transition hover:border-indigo-400/60 hover:text-white"
                  >
                    {psPaused ? "▶ Resume" : "⏸ Pause"}
                  </button>
                  {psPlusMonthly.catalogUrl && (
                    <a
                      href={psPlusMonthly.catalogUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="lp-store-pill lp-store-pill--ps hover:border-indigo-300"
                    >
                      {psPlusMonthly.catalog.length} GAMES · BLOG ↗
                    </a>
                  )}
                </div>
              </div>

              <div className="mt-5">
                <div className={`lp-marquee-viewport ${psPaused ? "lp-marquee-viewport--paused" : ""}`}>
                  <div className="lp-marquee-track lp-marquee-track--fast">
                    {[...psPlusMonthly.catalog, ...psPlusMonthly.catalog].map((game, idx) => (
                      <a
                        key={`${game.id}-${idx}`}
                        href={game.storeUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="lp-marquee-card lp-marquee-card--ps"
                      >
                        {game.coverImageUrl ? (
                          <img
                            src={game.coverImageUrl}
                            alt={game.title}
                            loading="lazy"
                            className="lp-marquee-card__img"
                          />
                        ) : (
                          <div className="lp-marquee-card__fallback" aria-hidden="true">
                            {game.title.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="lp-marquee-card__vignette" aria-hidden="true" />
                        <span className="lp-marquee-card__badge">
                          <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
                          {game.tier?.toUpperCase() || "EXTRA / PREMIUM"}
                        </span>
                        <div className="lp-marquee-card__content">
                          <p className="truncate font-display text-sm font-extrabold text-white">
                            {game.title}
                          </p>
                          <p className="mt-0.5 truncate font-mono-num text-[10px] text-slate-300/85">
                            {game.platforms || "PlayStation Store ↗"}
                          </p>
                        </div>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 6 — 4-RULE ALERT MATRIX & PRICE INTELLIGENCE */}
      <section id="alerts" className="lp-section">
        <span className="lp-watermark" aria-hidden="true">04</span>
        <div className="lp-container grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <p className="lp-section-kicker">04 // PRECISION ALERT ENGINE</p>
            <h2 className="lp-section-title">Four Rules. Zero Noise.</h2>

            <div className="grid gap-3 sm:grid-cols-2">
              {ALERT_RULES_DATA.map((rule) => {
                const active = rule.id === activeAlertId;
                return (
                  <button
                    key={rule.id}
                    type="button"
                    onClick={() => setActiveAlertId(rule.id)}
                    className={`lp-alert-bento text-left rounded-2xl border p-4 transition ${
                      active
                        ? "border-[var(--gp-accent)] bg-[var(--gp-accent)]/10 shadow-[0_0_24px_rgba(0,240,255,0.16)]"
                        : "border-[var(--gp-border)] bg-[var(--gp-surface)]/85 hover:border-[var(--gp-accent)]/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[10px] font-bold text-[var(--gp-accent)]">
                        {rule.code}
                      </span>
                      <span className="rounded-md border border-[var(--gp-border)] px-2 py-0.5 font-mono-num text-[9px] font-bold text-[var(--gp-muted)]">
                        {rule.badge}
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold">
                      {lang === "hi" ? rule.titleHi : rule.title}
                    </h3>
                    <p className="mt-1 font-mono-num text-[11px] text-[var(--gp-muted)]">
                      {rule.example}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="lp-panel p-4">
              <p className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-accent-2)]">
                ACTIVE MODULE // {activeAlert.title}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--gp-muted)]">
                {lang === "hi" ? activeAlert.descHi : activeAlert.desc}
              </p>
            </div>
          </div>

          {/* Price Intelligence Sparkline */}
          <div id="intel" className="lg:col-span-5 lp-panel p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="lp-section-kicker">05 // PRICE INTELLIGENCE</p>
                <div className="flex gap-1">
                  {["30D", "90D", "1Y"].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setIntelRange(r)}
                      className={`rounded-md px-2 py-0.5 font-mono-num text-[10px] font-bold ${
                        intelRange === r
                          ? "bg-[var(--gp-accent)] text-[#041019]"
                          : "text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <h3 className="mt-1 font-display text-xl font-extrabold">
                Historical Verdicts & Currency Isolation
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--gp-muted)]">
                Real Steam & Epic price snapshots power All-Time Low badges, sale-frequency insights, and clean charts that never mix INR, USD, EUR, or GBP.
              </p>
            </div>

            <div className="mt-5 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg)]/80 p-4">
              <div className="flex items-center justify-between font-mono-num text-[11px]">
                <span className="font-bold text-[#00ff88]">● VERDICT: ALL-TIME LOW</span>
                <span className="text-[var(--gp-muted)]">{intelRange} SNAPSHOTS</span>
              </div>
              <svg viewBox="0 0 288 86" className="mt-3 h-24 w-full overflow-visible">
                <defs>
                  <linearGradient id="lpSparkGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#00f0ff" />
                    <stop offset="55%" stopColor="#00ff88" />
                    <stop offset="100%" stopColor="#a855f7" />
                  </linearGradient>
                </defs>
                <polyline
                  className="lp-sparkline-path"
                  fill="none"
                  stroke="url(#lpSparkGrad)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={sparkPoints}
                />
                <circle cx="288" cy="18" r="5" fill="#00ff88" />
              </svg>
              <div className="mt-2 flex justify-between font-mono-num text-[10px] text-[var(--gp-muted)]">
                <span>HIGHEST: ₹2,999</span>
                <span>LOWEST: ₹999</span>
                <span>AVG: ₹1,749</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 7 — 6H RADAR PIPELINE & 4-STOREFRONT ROADMAP */}
      <section id="pipeline" className="lp-section">
        <div className="lp-container space-y-10">
          <div className="lp-radar-stage">
            <div className="lp-radar-ring lp-radar-ring--outer" aria-hidden="true" />
            <div className="lp-radar-ring lp-radar-ring--inner" aria-hidden="true" />

            <div className="relative z-10 text-center max-w-2xl mx-auto">
              <p className="lp-section-kicker">06 // AUTONOMOUS 6H MONITORING</p>
              <h2 className="lp-section-title">
                Always Watching. Never Guessing.
              </h2>
            </div>

            <div className="relative z-10 mt-8 grid gap-4 md:grid-cols-3">
              {PIPELINE_STAGES.map((stage) => (
                <div
                  key={stage.step}
                  className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg)]/85 p-5 backdrop-blur-md"
                >
                  <span className="font-mono-num text-[10px] font-bold text-[var(--gp-accent)]">
                    {stage.step}
                  </span>
                  <h3 className="mt-2 font-display text-lg font-bold">{stage.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--gp-muted)]">
                    {stage.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div id="roadmap">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="lp-section-kicker">07 // MULTI-STORE ARCHITECTURE</p>
                <h2 className="lp-section-title">Built Beyond One Storefront</h2>
              </div>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {ROADMAP_DECK.map((item) => (
                <div key={item.store} className="lp-roadmap-card lp-panel p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`lp-store-pill ${
                        item.tone === "steam"
                          ? "lp-store-pill--steam"
                          : item.tone === "epic"
                            ? "lp-store-pill--epic"
                            : item.tone === "xbox"
                              ? "lp-store-pill--xbox"
                              : item.tone === "ps"
                                ? "lp-store-pill--ps"
                                : ""
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <h3 className="mt-3 font-display text-lg font-bold">{item.store}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--gp-muted)]">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 7B — LIVE COMMUNITY DEALS SPOTLIGHT (auto-appears once deals are posted) */}
      {communityDeals.length > 0 && (
        <section id="community-spotlight" className="lp-section">
          <span className="lp-watermark" aria-hidden="true">08</span>
          <div className="lp-container space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="lp-section-kicker" style={{ color: "#fbbf24" }}>
                  08 // COMMUNITY RADAR
                </p>
                <h2 className="lp-section-title">Spotted by Gamers. Upvoted Live.</h2>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--gp-muted)]">
                  Top deals submitted by the GamePulse community across Steam, Epic, Xbox &amp; PlayStation.
                </p>
              </div>
              <Link
                to="/community"
                className="lp-store-pill lp-store-pill--live hover:brightness-110"
              >
                VIEW ALL &amp; SUBMIT ↗
              </Link>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" style={{ perspective: 1200 }}>
              {communityDeals.map((deal) => (
                <TiltCard
                  key={deal.id}
                  maxTilt={4}
                  style={{ clipPath: "polygon(0 0, calc(100% - 20px) 0, 100% 20px, 100% 100%, 0 100%)" }}
                  className="lp-community-card lp-panel flex flex-col justify-between gap-4 p-5"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`lp-store-pill ${
                          deal.store === "epic"
                            ? "lp-store-pill--epic"
                            : deal.store === "xbox"
                              ? "lp-store-pill--xbox"
                              : deal.store === "ps"
                                ? "lp-store-pill--ps"
                                : "lp-store-pill--steam"
                        }`}
                      >
                        {formatStoreName(deal.store)} · {deal.region_code}
                      </span>
                      {deal.discount_percent > 0 && (
                        <span className="rounded-md bg-[#00ff88]/20 px-2 py-0.5 font-mono-num text-[10px] font-extrabold text-[#00ff88]">
                          -{deal.discount_percent}%
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-lg font-extrabold text-[var(--gp-text)]">
                      {deal.title}
                    </h3>
                    {deal.note && (
                      <p className="line-clamp-2 text-xs leading-5 text-[var(--gp-muted)]">
                        {deal.note}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--gp-border)] pt-3">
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
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg border border-amber-400/35 bg-amber-400/10 px-2 py-1 font-mono-num text-[10px] font-bold text-amber-300">
                        ▲ {deal.voteCount}
                      </span>
                      <a
                        href={deal.deal_url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-[var(--gp-accent)] px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase text-[#041019] transition hover:brightness-110"
                      >
                        Deal ↗
                      </a>
                    </div>
                  </div>
                </TiltCard>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 8 — WARP-GATE FINAL CTA */}
      <section className="lp-section pt-6">
        <div className="lp-container">
          <div
            ref={ctaRef}
            onMouseMove={handleTiltMove}
            onMouseLeave={handleTiltLeave}
            className="lp-cta-panel"
          >
            <p className="lp-section-kicker">READY FOR LAUNCH // STEAM + EPIC + XBOX + PLAYSTATION</p>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-5xl">
              Lock your next game deal.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[var(--gp-muted)] sm:text-base">
              Track the exact Steam, Epic, Xbox & PlayStation editions you want, preview trailers & OST themes on hover, inspect regional price history, and get notified the moment your target hits.
            </p>
            <div className="mt-8 flex justify-center">
              <BlindsButton as={Link} to="/dashboard" variant="primary" className="px-9 py-4 text-sm font-bold">
                {session ? "Open Dashboard" : "Enter Dashboard"}
              </BlindsButton>
            </div>
          </div>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-container flex flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
          <div className="flex flex-col items-center gap-2 sm:flex-row sm:gap-2.5">
            <GamePulseLogo size={24} />
            <span className="text-xs sm:text-sm">GamePulse · Steam, Epic Games, Xbox & PlayStation Deal Intelligence</span>
          </div>
          <span className="font-mono-num text-[11px]">
            Native Regional Pricing · 6h Automated Scans · Resend Alerts
          </span>
        </div>
      </footer>
    </div>
  );
}

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import gsap from "gsap";
import Hls from "hls.js";
import {
  formatAlertStatus,
  getMyTrackedGames,
  removeTrackedGame,
  setTrackedGamePaused,
} from "../services/games";
import { getMyPriceHistory } from "../services/stores";
import {
  assignGameWishlist,
  createWishlist,
  deleteWishlist,
  getMyWishlists,
  getWishlistColorMeta,
  toggleWishlistSharing,
  WISHLIST_COLORS,
} from "../services/wishlists";
import AddGameModal from "../components/AddGameModal";
import EditGameAlertsModal from "../components/EditGameAlertsModal";
import GamePagination from "../components/GamePagination";
import HudSkeleton from "../components/HudSkeleton";
import Select from "../components/Select";
import { TiltCard, TypewriterText } from "../components/MotionPrimitives";
import { useLanguage } from "../context/LanguageContext";
import { localizeGameTitle } from "../i18n/translations";

import type { TrackedAlertRule, TrackedGame, Wishlist } from "../types/domain";
import type { LanguageCode } from "../i18n/translations";

interface TrailerItem {
  hlsUrl?: string | null;
  trailerUrl?: string | null;
  trailerPoster?: string | null;
}

interface MediaPayload {
  trailers?: TrailerItem[];
  hlsUrl?: string | null;
  trailerUrl?: string | null;
  trailerPoster?: string | null;
  screenshots?: string[];
  epicUrl?: string | null;
}

interface ThemeTrack {
  previewUrl?: string | null;
  trackName?: string | null;
  artistName?: string | null;
}

interface ThemePayload {
  tracks?: ThemeTrack[];
  previewUrl?: string | null;
  trackName?: string | null;
  artistName?: string | null;
}

interface PriceSnapshot {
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
    product_url?: string | null;
    product_title?: string | null;
    edition?: string | null;
    last_checked_at?: string | null;
    game?: { id?: string; title?: string | null; cover_image_url?: string | null } | null;
  } | null;
}

const GAMES_PAGE_SIZE = 6;
const mediaCache = new Map<string, MediaPayload>();
const themeCache = new Map<string, ThemePayload>();

function ThemeAudioPlayer({
  src,
  playing,
  shouldLoop = true,
  onBlocked,
  onPlayingChange,
  onEnded,
  onError,
}: {
  src?: string | null;
  playing: boolean;
  shouldLoop?: boolean;
  onBlocked?: (blocked: boolean) => void;
  onPlayingChange?: (playing: boolean) => void;
  onEnded?: () => void;
  onError?: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !src) {
      onPlayingChange?.(false);
      return undefined;
    }
    if (playing) {
      audio.volume = 0.35;
      const promise = audio.play();
      if (promise?.catch) {
        promise.catch((err: { name?: string }) => {
          onPlayingChange?.(false);
          if (err?.name === "NotAllowedError") onBlocked?.(true);
        });
      }
    } else {
      audio.pause();
      onPlayingChange?.(false);
    }
    return () => {
      audio.pause();
      onPlayingChange?.(false);
    };
  }, [src, playing, onBlocked, onPlayingChange]);

  if (!src) return null;
  return (
    <audio
      ref={audioRef}
      src={src}
      loop={shouldLoop}
      preload="auto"
      onPlay={() => onPlayingChange?.(true)}
      onPause={() => onPlayingChange?.(false)}
      onEnded={() => onEnded?.()}
      onError={() => {
        onPlayingChange?.(false);
        onError?.();
      }}
    />
  );
}

function SteamTrailerVideo({
  trailers,
  hlsUrl,
  trailerUrl,
  poster,
  soundOn = true,
  onBlocked,
}: {
  trailers?: TrailerItem[];
  hlsUrl?: string | null;
  trailerUrl?: string | null;
  poster?: string | null;
  soundOn?: boolean;
  onBlocked?: (blocked: boolean) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const soundOnRef = useRef(soundOn);
  const onBlockedRef = useRef(onBlocked);
  const [trailerIdx, setTrailerIdx] = useState(0);

  const list: TrailerItem[] = trailers?.length
    ? trailers
    : hlsUrl || trailerUrl
      ? [{ hlsUrl, trailerUrl, trailerPoster: poster }]
      : [];
  const activeTrailer = list.length ? list[trailerIdx % list.length] : null;
  const activeHls = activeTrailer?.hlsUrl || null;
  const activeMp4 = activeTrailer?.trailerUrl || null;
  const activePoster = activeTrailer?.trailerPoster || poster || undefined;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    let hls: Hls | undefined;

    const startPlayback = async () => {
      const wantSound = soundOnRef.current;
      video.volume = 0.32;
      video.muted = !wantSound;
      try {
        await video.play();
      } catch (err) {
        if (wantSound && (err as { name?: string })?.name === "NotAllowedError") {
          onBlockedRef.current?.(true);
        }
        // Only fall back to muted playback when unmuted play was rejected;
        // once frames are playing we still attempt unmute if wantSound is true.
        video.muted = true;
        video.play().catch(() => {});
      }
    };

    if (activeHls) {
      if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, startLevel: 0 });
        hls.loadSource(activeHls);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, startPlayback);
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = activeHls;
        startPlayback();
      }
    } else if (activeMp4) {
      video.src = activeMp4;
      startPlayback();
    }

    return () => {
      if (hls) hls.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [activeHls, activeMp4]);

  useEffect(() => {
    soundOnRef.current = soundOn;
    onBlockedRef.current = onBlocked;
    const video = videoRef.current;
    if (!video) return;
    video.volume = 0.32;
    video.muted = !soundOn;
    if (soundOn) {
      video.play().catch((err: { name?: string }) => {
        if (err?.name === "NotAllowedError") {
          onBlocked?.(true);
          video.muted = true;
        }
      });
    }
  }, [soundOn, onBlocked]);

  return (
    <video
      ref={videoRef}
      poster={activePoster}
      muted={!soundOn}
      autoPlay
      loop={list.length <= 1}
      onPlaying={() => {
        const video = videoRef.current;
        if (video && soundOnRef.current && video.muted) {
          video.muted = false;
          video.volume = 0.32;
        }
      }}
      onEnded={() => {
        if (list.length > 1) {
          setTrailerIdx((prev) => (prev + 1) % list.length);
        }
      }}
      playsInline
      className="absolute inset-0 h-full w-full object-cover object-center"
    />
  );
}

function formatRelativeTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return null;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function GameCard({
  game,
  snapshot,
  wishlists = [],
  onAssignWishlist,
  onEdit,
  onRemove,
  onTogglePause,
  removing,
  togglingPause,
  lang = "en",
}: {
  game: TrackedGame;
  snapshot: PriceSnapshot | null;
  wishlists?: Wishlist[];
  onAssignWishlist?: (trackedId: string, nextWishlistId: string | null) => void | Promise<void>;
  onEdit: (game: TrackedGame) => void;
  onRemove: (game: TrackedGame, element: HTMLElement | null) => void;
  onTogglePause?: (game: TrackedGame, pause: boolean) => void | Promise<void>;
  removing: boolean;
  togglingPause: boolean;
  lang?: LanguageCode;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [ostMuted, setOstMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const hasSteamRule = game.rules.some((rule) => rule.store === "steam" || rule.store === "both");
  const hasEpicRule = game.rules.some((rule) => rule.store === "epic");
  const hasXboxRule = game.rules.some((rule) => rule.store === "xbox");
  const hasPsRule = game.rules.some((rule) => rule.store === "ps");
  const activeMediaStores = [
    hasSteamRule && game.steamAppId ? "steam" : null,
    hasEpicRule ? "epic" : null,
    hasXboxRule ? "xbox" : null,
    hasPsRule ? "ps" : null,
  ].filter(Boolean);
  const mediaMode = activeMediaStores.length > 1 ? "multi" : activeMediaStores[0] || "steam";
  const mediaCacheKey = `${mediaMode}:${game.steamAppId || game.title}`;

  const [media, setMedia] = useState<MediaPayload | null>(() => mediaCache.get(mediaCacheKey) || null);
  const [themeAudio, setThemeAudio] = useState<ThemePayload | null>(() => (game.title ? themeCache.get(game.title) || null : null));
  const [shotIdx, setShotIdx] = useState(0);
  const [ostTrackIdx, setOstTrackIdx] = useState(0);
  const [ostActuallyPlaying, setOstActuallyPlaying] = useState(false);

  const ostTracks: ThemeTrack[] = themeAudio?.tracks?.length
    ? themeAudio.tracks
    : themeAudio?.previewUrl
      ? [{ previewUrl: themeAudio.previewUrl, trackName: themeAudio.trackName, artistName: themeAudio.artistName }]
      : [];
  const activeOst = ostTracks.length ? ostTracks[ostTrackIdx % ostTracks.length] : null;

  const hasTrailer = Boolean(media?.hlsUrl || media?.trailerUrl);
  const shouldPlayOst = hovered && !ostMuted && (!hasTrailer || !soundOn);

  useEffect(() => {
    const onUnlock = () => setAudioBlocked(false);
    window.addEventListener("gp-audio-unlock", onUnlock);
    return () => window.removeEventListener("gp-audio-unlock", onUnlock);
  }, []);

  const handleAudioBlocked = useCallback((blocked: boolean) => {
    setAudioBlocked(blocked);
    if (blocked) {
      window.dispatchEvent(new CustomEvent("gp-audio-blocked"));
    }
  }, []);

  const epicProductUrl =
    game.storeUrls?.epic ||
    (snapshot?.store_product?.product_url?.includes("epicgames.com")
      ? snapshot.store_product.product_url
      : "");
  const xboxProductUrl =
    game.storeUrls?.xbox ||
    (snapshot?.store_product?.product_url?.includes("xbox.com")
      ? snapshot.store_product.product_url
      : "");
  const psProductUrl =
    game.storeUrls?.ps ||
    (snapshot?.store_product?.product_url?.includes("playstation.com")
      ? snapshot.store_product.product_url
      : "");

  useEffect(() => {
    if ((!hovered && game.coverImageUrl) || media) return undefined;
    let active = true;

    const fetchSteamMedia = () =>
      game.steamAppId
        ? fetch(`/api/steam-media?appId=${encodeURIComponent(game.steamAppId)}`).then((res) =>
            res.ok ? res.json() : Promise.reject(new Error("steam-media-failed")),
          )
        : Promise.reject(new Error("no-steam-app"));

    const fetchEpicMedia = () =>
      game.title
        ? fetch(
            `/api/epic-media?title=${encodeURIComponent(game.title)}${
              epicProductUrl ? `&url=${encodeURIComponent(epicProductUrl)}` : ""
            }`,
          ).then((res) =>
            res.ok ? res.json() : Promise.reject(new Error("epic-media-failed")),
          )
        : Promise.reject(new Error("no-epic-title"));

    const fetchXboxMedia = () =>
      game.title
        ? fetch(
            `/api/xbox-search?mode=media&title=${encodeURIComponent(game.title)}&cc=${encodeURIComponent(
              String(game.gmgRegionCode || "IN").toUpperCase(),
            )}${xboxProductUrl ? `&url=${encodeURIComponent(xboxProductUrl)}` : ""}`,
          ).then((res) =>
            res.ok ? res.json() : Promise.reject(new Error("xbox-media-failed")),
          )
        : Promise.reject(new Error("no-xbox-title"));

    const fetchPsMedia = () =>
      game.title
        ? fetch(
            `/api/xbox-search?store=ps&mode=media&title=${encodeURIComponent(game.title)}&cc=${encodeURIComponent(
              String(game.gmgRegionCode || "IN").toUpperCase(),
            )}${psProductUrl ? `&url=${encodeURIComponent(psProductUrl)}` : ""}`,
          ).then((res) =>
            res.ok ? res.json() : Promise.reject(new Error("ps-media-failed")),
          )
        : Promise.reject(new Error("no-ps-title"));

    const ensureNonEmpty = (promise: Promise<MediaPayload>) =>
      promise.then((p) =>
        p?.hlsUrl || p?.trailerUrl || p?.screenshots?.length ? p : Promise.reject(new Error("empty")),
      );

    const request =
      mediaMode === "multi"
        ? Promise.any([
            ...(hasSteamRule && game.steamAppId ? [ensureNonEmpty(fetchSteamMedia())] : []),
            ...(hasEpicRule ? [ensureNonEmpty(fetchEpicMedia())] : []),
            ...(hasXboxRule ? [ensureNonEmpty(fetchXboxMedia())] : []),
            ...(hasPsRule ? [ensureNonEmpty(fetchPsMedia())] : []),
          ])
        : mediaMode === "epic"
          ? fetchEpicMedia()
          : mediaMode === "xbox"
            ? fetchXboxMedia()
            : mediaMode === "ps"
              ? fetchPsMedia()
              : fetchSteamMedia();

    request
      .then((payload) => {
        if (!active || !payload) return;
        mediaCache.set(mediaCacheKey, payload);
        setMedia(payload);
      })
      .catch(() => { /* fallback to static artwork */ });
    return () => { active = false; };
  }, [hovered, media, mediaMode, mediaCacheKey, game.coverImageUrl, game.steamAppId, game.title, game.gmgRegionCode, epicProductUrl, xboxProductUrl, psProductUrl, hasSteamRule, hasEpicRule, hasXboxRule, hasPsRule]);

  useEffect(() => {
    if (!hovered || !game.title || themeAudio) return undefined;
    let active = true;
    fetch(`/api/game-theme?title=${encodeURIComponent(game.title)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active || !payload) return;
        themeCache.set(game.title, payload);
        setThemeAudio(payload);
      })
      .catch(() => { /* ignore theme lookup errors */ });
    return () => { active = false; };
  }, [hovered, game.title, themeAudio]);

  useEffect(() => {
    const hasTrailer = Boolean(media?.hlsUrl || media?.trailerUrl);
    if (!hovered || hasTrailer || !media?.screenshots?.length) return undefined;
    const timer = setInterval(() => {
      setShotIdx((prev) => (prev + 1) % (media.screenshots?.length || 1));
    }, 2000);
    return () => clearInterval(timer);
  }, [hovered, media]);
  const rulesSignature = game.rules
    .map(
      (rule) =>
        `${rule.id || rule.type}:${rule.enabled}:${rule.targetPrice ?? ""}:${rule.minimumDiscount ?? ""}`,
    )
    .join("|");
  const activeRules = (() => {
    const byType = new Map<string, TrackedAlertRule>();
    for (const rule of game.rules) {
      if (!rule.enabled) continue;
      const existing = byType.get(rule.type);
      // Prefer Steam/both rules over any legacy GMG rule so only one target/discount appears per type
      if (!existing || (existing.store === "gmg" && rule.store !== "gmg")) {
        byType.set(rule.type, rule);
      }
    }
    return [...byType.values()];
  })();
  const regionCode = String(game.gmgRegionCode || "IN").toUpperCase();
  const activeStores = [
    hasSteamRule ? "STEAM" : null,
    hasEpicRule ? "EPIC" : null,
    hasXboxRule ? "XBOX" : null,
    hasPsRule ? "PS" : null,
  ].filter(Boolean);
  const storeBadgeLabel =
    activeStores.length >= 3
      ? "MULTI-STORE"
      : activeStores.length > 0
        ? activeStores.join(" + ")
        : "STEAM";
  const isActive = formatAlertStatus(game.rules) === "Active";
  const price = (value: number | string | null | undefined, currency = "INR") =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(Number(value));

  // Fade the card in without animating its transform. The card's lift-on-hover
  // transform belongs to CSS, so GSAP must not compete with it during hover.
  useLayoutEffect(() => {
    if (
      !cardRef.current ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return undefined;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        cardRef.current,
        { autoAlpha: 0 },
        {
          autoAlpha: 1,
          duration: 0.32,
          ease: "power2.out",
          clearProps: "opacity,visibility",
        },
      );
    }, cardRef);
    return () => ctx.revert();
  }, []);

  useLayoutEffect(() => {
    if (
      !cardRef.current ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const chips = cardRef.current.querySelectorAll("[data-alert-chip]");
    if (!chips.length) return;
    gsap.fromTo(
      chips,
      { autoAlpha: 0, y: 6, scale: 0.98 },
      {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        duration: 0.26,
        stagger: 0.045,
        ease: "power2.out",
        overwrite: "auto",
        clearProps: "all",
      },
    );
  }, [rulesSignature]);

  // Keep hover effects in GSAP instead of mixing CSS transform transitions
  // with image scaling. The artwork never scales outside its hero container.
  const animateHover = (hovered: boolean) => {
    const card = cardRef.current;
    if (!card || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;

    const highlight = card.querySelector("[data-card-highlight]");
    const ambientGlow = card.querySelector("[data-card-ambient-glow]");
    const lightSweep = card.querySelector("[data-card-light-sweep]");

    // Keep the card and artwork completely stationary. Only animate decorative
    // overlays and the card's paint properties to avoid transform/filter flashes.
    gsap.killTweensOf([card, highlight, ambientGlow, lightSweep].filter(Boolean));
    gsap.to(card, {
      borderColor: hovered ? "rgba(52, 211, 153, 0.72)" : "rgba(255, 255, 255, 0.09)",
      boxShadow: hovered
        ? "0 20px 48px rgba(0, 0, 0, 0.34), 0 0 0 1px rgba(52, 211, 153, 0.18), 0 0 30px rgba(16, 185, 129, 0.14), inset 0 1px 0 rgba(167, 243, 208, 0.10)"
        : "0 0 0 rgba(0, 0, 0, 0)",
      duration: hovered ? 0.34 : 0.38,
      ease: hovered ? "power3.out" : "power2.inOut",
      overwrite: "auto",
    });

    if (highlight) {
      gsap.to(highlight, {
        autoAlpha: hovered ? 1 : 0,
        duration: hovered ? 0.2 : 0.16,
        ease: "power1.out",
        overwrite: "auto",
      });
    }

    if (ambientGlow) {
      gsap.to(ambientGlow, {
        autoAlpha: hovered ? 1 : 0,
        duration: hovered ? 0.32 : 0.24,
        ease: "power2.out",
        overwrite: "auto",
      });
    }

    if (lightSweep) {
      if (hovered) {
        gsap.fromTo(
          lightSweep,
          { xPercent: -180, autoAlpha: 0 },
          {
            xPercent: 380,
            autoAlpha: 0.9,
            duration: 0.78,
            ease: "power2.inOut",
            overwrite: "auto",
            onComplete: () => gsap.set(lightSweep, { autoAlpha: 0 }),
          },
        );
      } else {
        gsap.to(lightSweep, {
          autoAlpha: 0,
          duration: 0.12,
          overwrite: "auto",
        });
      }
    }
  };

  const thresholdLabel = (rule: TrackedAlertRule) => {
    if (rule.type === "target_price")
      return `TARGET ${price(rule.targetPrice, rule.currency || "INR")}`;
    if (rule.type === "minimum_discount")
      return `${Number(rule.minimumDiscount)}%+ OFF`;
    if (rule.type === "smaller_deal")
      return `EARLY ${Number(rule.minimumDiscount)}%+`;
    if (rule.type === "first_listing") return "NEW LISTING";
    return "CUSTOM ALERT";
  };

  const displayPoster = game.coverImageUrl || media?.trailerPoster || media?.screenshots?.[0] || null;

  return (
    <TiltCard
      as="article"
      maxTilt={3}
      style={{ clipPath: "polygon(0 0, calc(100% - 22px) 0, 100% 22px, 100% 100%, 0 100%)" }}
      className="group relative h-[320px] overflow-hidden rounded-3xl border border-[var(--gp-border)] bg-[var(--gp-surface)] transition-colors hover:border-[var(--gp-accent)]"
    >
      <div
        ref={cardRef}
        data-game-card
        onMouseEnter={() => {
          setHovered(true);
          animateHover(true);
        }}
        onMouseLeave={() => {
          setHovered(false);
          setShotIdx(0);
          setOstActuallyPlaying(false);
          if (ostTracks.length > 1) {
            setOstTrackIdx((prev) => (prev + 1) % ostTracks.length);
          }
          animateHover(false);
        }}
        className="relative flex h-full flex-col justify-between"
      >
        {/* Full-Bleed Cinematic Poster / Hover Trailer & Screenshot Stage */}
        {displayPoster ? (
          <img
            src={displayPoster}
            alt={`${game.title} artwork`}
            loading="lazy"
            data-card-artwork
            className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        ) : null}

        {/* Hover Screenshot Carousel Fallback (when no trailer exists) */}
        {hovered && !(media?.hlsUrl || media?.trailerUrl) && media?.screenshots?.[shotIdx] && (
          <img
            src={media.screenshots[shotIdx]}
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-500"
          />
        )}

        {/* Hover Steam HLS / MP4 Trailer Video (with background theme audio when unblocked) */}
        {hovered && media && (Boolean(media.trailers?.length) || media.hlsUrl || media.trailerUrl) && (
          <SteamTrailerVideo
            trailers={media.trailers}
            hlsUrl={media.hlsUrl}
            trailerUrl={media.trailerUrl}
            poster={media.trailerPoster || game.coverImageUrl}
            soundOn={soundOn && !audioBlocked}
            onBlocked={handleAudioBlocked}
          />
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07060d]/90 via-[#07060d]/35 to-black/20 transition-opacity duration-300 group-hover:opacity-0"
        />

        {/* Background OST Theme Preview (plays full preview track then advances/loops) */}
        <ThemeAudioPlayer
          src={activeOst?.previewUrl}
          playing={shouldPlayOst && !audioBlocked}
          shouldLoop={ostTracks.length <= 1}
          onBlocked={handleAudioBlocked}
          onPlayingChange={setOstActuallyPlaying}
          onEnded={() => {
            if (ostTracks.length > 1) {
              setOstTrackIdx((prev) => (prev + 1) % ostTracks.length);
            }
          }}
          onError={() => {
            if (ostTracks.length > 1) {
              setOstTrackIdx((prev) => (prev + 1) % ostTracks.length);
            }
          }}
        />

        {/* Top Floating HUD Strip */}
        <div className="relative z-10 flex items-center justify-between gap-2 p-4">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              style={{ color: "#ffffff" }}
              className="shrink-0 whitespace-nowrap rounded-lg border border-white/15 bg-black/75 px-2.5 py-1 font-mono-num text-[10px] font-bold backdrop-blur-md"
            >
              {storeBadgeLabel} · {regionCode}
            </span>
            <span
              style={isActive ? undefined : { color: "#e2e8f0" }}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-wider backdrop-blur-md ${
                isActive
                  ? "border-[var(--gp-accent)] bg-black/80 text-[var(--gp-accent)]"
                  : "border-white/25 bg-black/75"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${isActive ? "animate-pulse bg-[var(--gp-accent-2)]" : "bg-slate-300"}`} />
              {isActive ? (lang === "hi" ? "सक्रिय" : "ACTIVE") : (lang === "hi" ? "स्टैंडबाय" : "STANDBY")}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {hovered && shouldPlayOst && !audioBlocked && ostActuallyPlaying && activeOst?.previewUrl ? (
              <span
                title={activeOst.trackName ? `${activeOst.trackName}${activeOst.artistName ? ` — ${activeOst.artistName}` : ""}` : "Game OST"}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--gp-accent-2)] bg-black/85 px-2.5 py-0.5 font-mono-num text-[9px] font-bold uppercase tracking-wider text-[var(--gp-accent-2)] backdrop-blur-md"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--gp-accent-2)]" />
                OST
              </span>
            ) : hovered && (media?.hlsUrl || media?.trailerUrl || (media?.screenshots?.length ?? 0) > 0) ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--gp-accent)] bg-black/85 px-2.5 py-0.5 font-mono-num text-[9px] font-bold uppercase tracking-wider text-[var(--gp-accent)] backdrop-blur-md">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--gp-accent-2)]" />
                {media?.hlsUrl || media?.trailerUrl ? (lang === "hi" ? "ट्रेलर" : "TRAILER") : (lang === "hi" ? "प्रीव्यू" : "PREVIEW")}
              </span>
            ) : null}
            {hovered && hasTrailer && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setAudioBlocked(false);
                  window.dispatchEvent(new CustomEvent("gp-audio-unlock"));
                  setSoundOn((prev) => !prev);
                }}
                style={{ color: "#ffffff" }}
                title={
                  activeOst?.previewUrl
                    ? soundOn
                      ? "Mute trailer (switches to OST theme)"
                      : "Unmute trailer audio"
                    : soundOn
                      ? "Mute trailer audio"
                      : "Unmute trailer audio"
                }
                aria-label={soundOn ? "Mute trailer audio" : "Unmute trailer audio"}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-black/80 text-xs backdrop-blur-md transition hover:border-[var(--gp-accent)]"
              >
                {soundOn ? "🔊" : activeOst?.previewUrl ? "🎵" : "🔇"}
              </button>
            )}
            {hovered && !hasTrailer && activeOst?.previewUrl && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setAudioBlocked(false);
                  window.dispatchEvent(new CustomEvent("gp-audio-unlock"));
                  setOstMuted((prev) => !prev);
                }}
                style={{ color: "#ffffff" }}
                title={ostMuted ? "Play OST theme" : "Mute OST theme"}
                aria-label={ostMuted ? "Play OST theme" : "Mute OST theme"}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-black/80 text-xs backdrop-blur-md transition hover:border-[var(--gp-accent)]"
              >
                {ostMuted ? "🔇" : "🎵"}
              </button>
            )}
            {game.rules.length > 0 && (
              <button
                type="button"
                disabled={togglingPause || removing}
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePause?.(game, isActive);
                }}
                style={{ color: "#ffffff" }}
                title={isActive ? (lang === "hi" ? "अलर्ट रोकें" : "Pause alerts") : (lang === "hi" ? "अलर्ट चालू करें" : "Resume alerts")}
                aria-label={isActive ? `Pause alerts for ${game.title}` : `Resume alerts for ${game.title}`}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-black/80 font-mono-num text-[11px] backdrop-blur-md transition hover:border-[var(--gp-accent)] disabled:opacity-40"
              >
                {togglingPause ? "…" : isActive ? "⏸" : "▶"}
              </button>
            )}
            <button
              type="button"
              disabled={removing}
              onClick={() => onRemove(game, cardRef.current?.closest("article") || cardRef.current)}
              style={{ color: "#ffffff" }}
              title={lang === "hi" ? "गेम हटाएं" : "Eject cartridge"}
              aria-label={lang === "hi" ? `${game.title} हटाएं` : `Eject ${game.title}`}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-black/80 font-mono-num text-xs backdrop-blur-md transition hover:border-red-400 hover:bg-red-500/80 disabled:opacity-40"
            >
              ⏏
            </button>
          </div>
        </div>

        {/* Bottom Floating Glass HUD Overlay (Click to configure — zero buttons) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => onEdit(game)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onEdit(game);
            }
          }}
          className="relative z-10 m-3 mt-auto cursor-pointer rounded-2xl border border-white/15 bg-black/80 p-4 backdrop-blur-xl transition hover:border-[var(--gp-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--gp-accent)]"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3 style={{ color: "#ffffff" }} className="font-display truncate text-base font-bold">
              <TypewriterText text={localizeGameTitle(game.title, lang)} triggerKey={`${lang}-${game.id}`} duration={0.28} />
            </h3>
            <div className="flex shrink-0 items-center gap-2">
              {game.steamAppId && (
                <a
                  href={`https://store.steampowered.com/app/${game.steamAppId}/`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  style={{ color: "#cbd5e1" }}
                  title="Open on Steam Store"
                  className="font-mono-num text-[10px] font-semibold underline decoration-white/25 underline-offset-2 transition hover:text-white"
                >
                  Steam ↗
                </a>
              )}
              {hasEpicRule && (
                <a
                  href={
                    epicProductUrl ||
                    media?.epicUrl ||
                    `https://store.epicgames.com/en-US/browse?q=${encodeURIComponent(game.title)}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  style={{ color: "#cbd5e1" }}
                  title="Open on Epic Games Store"
                  className="font-mono-num text-[10px] font-semibold underline decoration-white/25 underline-offset-2 transition hover:text-white"
                >
                  Epic ↗
                </a>
              )}
              {hasXboxRule && (
                <a
                  href={
                    xboxProductUrl ||
                    `https://www.xbox.com/en-${regionCode.toLowerCase()}/search?q=${encodeURIComponent(game.title)}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  style={{ color: "#cbd5e1" }}
                  title="Open on Xbox / Microsoft Store"
                  className="font-mono-num text-[10px] font-semibold underline decoration-white/25 underline-offset-2 transition hover:text-white"
                >
                  Xbox ↗
                </a>
              )}
              {hasPsRule && (
                <a
                  href={
                    psProductUrl ||
                    `https://store.playstation.com/en-${regionCode.toLowerCase()}/search/${encodeURIComponent(game.title)}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  style={{ color: "#cbd5e1" }}
                  title="Public price — Sony dynamic pricing may differ when signed in. Click to check your account price on PlayStation Store."
                  className="font-mono-num text-[10px] font-semibold underline decoration-white/25 underline-offset-2 transition hover:text-white"
                >
                  PS Price ↗
                </a>
              )}
              {!game.steamAppId && !hasEpicRule && !hasXboxRule && !hasPsRule && snapshot?.store_product?.product_url && (
                <a
                  href={snapshot.store_product.product_url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  style={{ color: "#cbd5e1" }}
                  title="Open store page"
                  className="font-mono-num text-[10px] font-semibold underline decoration-white/25 underline-offset-2 transition hover:text-white"
                >
                  Store ↗
                </a>
              )}
              <span className="font-mono-num text-[10px] font-bold text-[var(--gp-accent)]">
                {lang === "hi" ? "टैप ⚙" : "ARM ⚙"}
              </span>
            </div>
          </div>

          <div className="mt-1 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p style={{ color: "#cbd5e1" }} className="truncate text-[11px]">{game.edition}</p>
              <p style={{ color: "#94a3b8" }} className="mt-0.5 truncate font-mono-num text-[10px]">
                {snapshot
                  ? `Checked ${formatRelativeTime(snapshot.store_product?.last_checked_at || snapshot.recorded_at) || "recently"}`
                  : game.steamPackageId
                    ? "Pending first check"
                    : "Upcoming · watching App ID"}
              </p>
            </div>
            {snapshot && snapshot.price !== null && snapshot.price !== undefined && (
              <div className="flex shrink-0 items-baseline gap-1.5 text-right font-mono-num">
                {Number(snapshot.original_price) > Number(snapshot.price) && (
                  <span style={{ color: "#94a3b8" }} className="text-[10px] line-through">
                    {price(snapshot.original_price, snapshot.currency || "INR")}
                  </span>
                )}
                <span style={{ color: "#ffffff" }} className="text-sm font-bold">
                  {price(snapshot.price, snapshot.currency || "INR")}
                </span>
                {Number(snapshot.discount_percent) > 0 && (
                  <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                    -{Number(snapshot.discount_percent)}%
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {wishlists.length > 0 && onAssignWishlist && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/45 px-1.5 py-0.5"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    game.wishlistId
                      ? getWishlistColorMeta(wishlists.find((w) => w.id === game.wishlistId)?.color).dot
                      : "bg-slate-400"
                  }`}
                />
                <select
                  aria-label={`Assign list for ${game.title}`}
                  value={game.wishlistId || ""}
                  onChange={(e) => onAssignWishlist(game.id, e.target.value || null)}
                  className="bg-transparent font-mono-num text-[10px] font-bold text-slate-200 outline-none"
                >
                  <option value="" className="bg-[#0e1118] text-slate-300">
                    No list
                  </option>
                  {wishlists.map((wl) => (
                    <option key={wl.id} value={wl.id} className="bg-[#0e1118] text-white">
                      {wl.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {snapshot && Number(snapshot.original_price) > Number(snapshot.price) && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 font-mono-num text-[10px] font-bold text-emerald-300">
                Save {price(Number(snapshot.original_price) - Number(snapshot.price), snapshot.currency || "INR")}
              </span>
            )}
            {activeRules.length ? (
              activeRules.map((rule) => (
                <span
                  key={rule.id || rule.type}
                  data-alert-chip
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] px-2.5 py-1 font-mono-num text-[11px] font-bold text-[var(--gp-accent)]"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--gp-accent-2)]" />
                  {thresholdLabel(rule)}
                </span>
              ))
            ) : (
              <span style={{ color: "#94a3b8" }} className="font-mono-num text-[11px]">
                {game.rules.length
                  ? (lang === "hi" ? "रोका गया — चालू करने के लिए ▶ दबाएं" : "Paused — press ▶ to resume")
                  : (lang === "hi" ? "स्टैंडबाय — ट्रिगर सेट करने के लिए टैप करें" : "Standby — tap overlay to arm triggers")}
              </span>
            )}
          </div>
        </div>
      </div>
    </TiltCard>
  );
}

export default function MyGames() {
  const { t, lang } = useLanguage();
  const [games, setGames] = useState<TrackedGame[]>([]);
  const [priceSnapshots, setPriceSnapshots] = useState<PriceSnapshot[]>([]);
  const [togglingPauseId, setTogglingPauseId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAddGame, setShowAddGame] = useState(false);
  const [savingAddGame, setSavingAddGame] = useState(false);
  const [editingGame, setEditingGame] = useState<TrackedGame | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [confirmGame, setConfirmGame] = useState<{ game: TrackedGame; element: HTMLElement | null } | null>(null);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [audioPromptVisible, setAudioPromptVisible] = useState(false);
  const audioUnlockedThisLoadRef = useRef(false);

  useEffect(() => {
    const onBlocked = () => {
      if (audioUnlockedThisLoadRef.current) return;
      if (sessionStorage.getItem("gp_audio_pref") === "muted") return;
      setAudioPromptVisible(true);
    };
    const onUnlocked = () => {
      audioUnlockedThisLoadRef.current = true;
      setAudioPromptVisible(false);
    };
    window.addEventListener("gp-audio-blocked", onBlocked);
    window.addEventListener("gp-audio-unlock", onUnlocked);
    return () => {
      window.removeEventListener("gp-audio-blocked", onBlocked);
      window.removeEventListener("gp-audio-unlock", onUnlocked);
    };
  }, []);

  const handleAllowAudio = useCallback(() => {
    sessionStorage.removeItem("gp_audio_pref");
    audioUnlockedThisLoadRef.current = true;
    try {
      const silent = new Audio(
        "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA",
      );
      silent.volume = 0.01;
      silent.play().catch(() => {});
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        ctx.resume().catch(() => {});
      }
    } catch { /* ignore */ }
    setAudioPromptVisible(false);
    window.dispatchEvent(new CustomEvent("gp-audio-unlock"));
  }, []);

  const handleKeepMuted = useCallback(() => {
    sessionStorage.setItem("gp_audio_pref", "muted");
    setAudioPromptVisible(false);
  }, []);
  const refreshInFlightRef = useRef(false);
  const headingRef = useRef<HTMLElement | null>(null);
  const gamesGridRef = useRef<HTMLDivElement | null>(null);
  const noticeRef = useRef<HTMLDivElement | null>(null);
  const actionErrorRef = useRef<HTMLDivElement | null>(null);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [storeFilter, setStoreFilter] = useState("all"); // all | steam | epic | both
  const [statusFilter, setStatusFilter] = useState("all"); // all | active | standby
  const [sortBy, setSortBy] = useState("default"); // default | title | rules
  const [wishlists, setWishlists] = useState<Wishlist[]>([]);
  const [wishlistFilter, setWishlistFilter] = useState("all");
  const [creatingList, setCreatingList] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [newListColor, setNewListColor] = useState("cyan");
  const [listBusy, setListBusy] = useState(false);
  const [shareListId, setShareListId] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = games.filter((game) => {
      if (q) {
        const title = String(game.title || "").toLowerCase();
        const edition = String(game.edition || "").toLowerCase();
        if (!title.includes(q) && !edition.includes(q)) return false;
      }
      const hasSteam = game.rules.some((r) => r.store === "steam" || r.store === "both");
      const hasEpic = game.rules.some((r) => r.store === "epic");
      const hasXbox = game.rules.some((r) => r.store === "xbox");
      const hasPs = game.rules.some((r) => r.store === "ps");
      const storeCount = (hasSteam ? 1 : 0) + (hasEpic ? 1 : 0) + (hasXbox ? 1 : 0) + (hasPs ? 1 : 0);
      if (storeFilter === "steam" && !(hasSteam && storeCount === 1)) return false;
      if (storeFilter === "epic" && !(hasEpic && storeCount === 1)) return false;
      if (storeFilter === "xbox" && !(hasXbox && storeCount === 1)) return false;
      if (storeFilter === "ps" && !(hasPs && storeCount === 1)) return false;
      if (storeFilter === "both" && storeCount < 2) return false;

      const isActive = formatAlertStatus(game.rules) === "Active";
      if (statusFilter === "active" && !isActive) return false;
      if (statusFilter === "standby" && isActive) return false;
      if (wishlistFilter === "unassigned" && game.wishlistId) return false;
      if (wishlistFilter !== "all" && wishlistFilter !== "unassigned" && game.wishlistId !== wishlistFilter) {
        return false;
      }
      return true;
    });

    if (sortBy === "title") {
      return [...list].sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));
    }
    if (sortBy === "rules") {
      return [...list].sort(
        (a, b) =>
          b.rules.filter((r) => r.enabled).length - a.rules.filter((r) => r.enabled).length,
      );
    }
    return list;
  }, [games, searchQuery, storeFilter, statusFilter, wishlistFilter, sortBy]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    storeFilter !== "all" ||
    statusFilter !== "all" ||
    wishlistFilter !== "all" ||
    sortBy !== "default";
  const count = games.length;
  const filteredCount = filteredGames.length;
  const totalPages = Math.max(1, Math.ceil(filteredCount / GAMES_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedGames = filteredGames.slice((safePage - 1) * GAMES_PAGE_SIZE, safePage * GAMES_PAGE_SIZE);

  useLayoutEffect(() => {
    const grid = gamesGridRef.current;
    if (!grid || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        grid.children,
        { y: 18, rotateX: -8, autoAlpha: 0 },
        { y: 0, rotateX: 0, autoAlpha: 1, duration: 0.42, stagger: 0.05, ease: "power3.out", clearProps: "transform,opacity,visibility" },
      );
    }, grid);
    return () => ctx.revert();
  }, [safePage]);

  const dismissMessage = useCallback((kind: "error" | "notice") => {
    const node = kind === "error" ? actionErrorRef.current : noticeRef.current;
    const clear = () => (kind === "error" ? setActionError("") : setNotice(""));
    if (
      !node ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      clear();
      return;
    }
    gsap.to(node, {
      autoAlpha: 0,
      y: -6,
      height: 0,
      marginBottom: 0,
      paddingTop: 0,
      paddingBottom: 0,
      duration: 0.2,
      ease: "power1.in",
      onComplete: clear,
    });
  }, []);

  const refreshGames = useCallback(async () => {
    // Avoid overlapping reads when the refresh button is clicked repeatedly.
    if (refreshInFlightRef.current) return null;
    refreshInFlightRef.current = true;
    try {
      const [freshGames, historyRows, freshWishlists] = await Promise.all([
        getMyTrackedGames(),
        getMyPriceHistory(150).catch(() => []),
        getMyWishlists().catch(() => []),
      ]);
      setGames(freshGames);
      setPriceSnapshots(historyRows as unknown as PriceSnapshot[]);
      setWishlists(freshWishlists);
      setError("");
      return freshGames;
    } finally {
      refreshInFlightRef.current = false;
    }
  }, []);

  const handleManualRefresh = useCallback(async () => {
    if (refreshInFlightRef.current) return;
    setRefreshing(true);
    setActionError("");
    setNotice("");
    try {
      await refreshGames();
      setNotice("Your watchlist is up to date.");
    } catch (refreshError) {
      setActionError(
        (refreshError instanceof Error ? refreshError.message : "") ||
          "Couldn't refresh your games. Your current list has been kept.",
      );
    } finally {
      setRefreshing(false);
    }
  }, [refreshGames]);

  useEffect(() => {
    let active = true;
    Promise.all([
      getMyTrackedGames(),
      getMyPriceHistory(150).catch(() => []),
      getMyWishlists().catch(() => []),
    ])
      .then(([rows, historyRows, listRows]) => {
        if (active) {
          setGames(rows);
          setPriceSnapshots(historyRows as unknown as PriceSnapshot[]);
          setWishlists(listRows);
        }
      })
      .catch((loadError: unknown) => {
        if (active)
          setError(
            (loadError instanceof Error ? loadError.message : "") ||
              "We couldn't load your games. Please try again.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useLayoutEffect(() => {
    if (
      !headingRef.current ||
      loading ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return undefined;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        headingRef.current,
        { autoAlpha: 0, y: 8 },
        {
          autoAlpha: 1,
          y: 0,
          duration: 0.35,
          ease: "power2.out",
          clearProps: "all",
        },
      );
    }, headingRef);
    return () => ctx.revert();
  }, [loading]);

  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const node = actionError
      ? actionErrorRef.current
      : notice
        ? noticeRef.current
        : null;
    if (!node) return;
    gsap.fromTo(
      node,
      { autoAlpha: 0, y: -8, height: 0 },
      {
        autoAlpha: 1,
        y: 0,
        height: "auto",
        duration: 0.3,
        ease: "power2.out",
        clearProps: "all",
      },
    );
  }, [notice, actionError]);

  async function handleRemove(game: TrackedGame, element: HTMLElement | null) {
    if (removingId) return;
    setRemovingId(game.id);
    setActionError("");
    setNotice("");
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    try {
      if (element && !reducedMotion) {
        await gsap.to(element, {
          y: -26,
          scale: 0.84,
          rotateX: 18,
          autoAlpha: 0,
          filter: "blur(6px)",
          duration: 0.36,
          ease: "power3.in",
        });
      }
      await removeTrackedGame(game.id);
      setGames((current) => current.filter((item) => item.id !== game.id));
      setNotice(`${game.title} was removed from your collection.`);
      return true;
    } catch (removeError) {
      if (element) gsap.set(element, { clearProps: "all" });
      setActionError(
        (removeError instanceof Error ? removeError.message : "") ||
          "Unable to remove this game. Your collection has not been updated.",
      );
      return false;
    } finally {
      setRemovingId(null);
    }
  }

  async function handleSaved(message: string) {
    try {
      await refreshGames();
      setNotice(message);
      setActionError("");
    } catch (refreshError) {
      setActionError(
        (refreshError instanceof Error ? refreshError.message : "") ||
          "Saved, but the list could not refresh. Reload the page to see the latest data.",
      );
    }
  }

  const handleTogglePause = useCallback(async (game: TrackedGame, pause: boolean) => {
    setTogglingPauseId(game.id);
    setActionError("");
    try {
      await setTrackedGamePaused(game.id, pause);
      setGames((current) =>
        current.map((item) =>
          item.id === game.id
            ? { ...item, rules: item.rules.map((r) => ({ ...r, enabled: !pause })) }
            : item,
        ),
      );
      setNotice(pause ? `Paused alerts for ${game.title}.` : `Resumed alerts for ${game.title}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update alert state.");
    } finally {
      setTogglingPauseId(null);
    }
  }, []);

  const latestSnapshotForGame = useCallback(
    (game: TrackedGame): PriceSnapshot | null => {
      const region = String(game.gmgRegionCode || "IN").toUpperCase();
      const pkg = game.steamPackageId ? String(game.steamPackageId) : "";
      let fallback: PriceSnapshot | null = null;
      for (const row of priceSnapshots) {
        const sp = row.store_product;
        if (!sp?.game?.id || sp.game.id !== game.gameId) continue;
        if (String(sp.region_code || "IN").toUpperCase() !== region) continue;
        if (pkg && String(sp.steam_package_id || "") === pkg) return row;
        if (!fallback) fallback = row;
      }
      return fallback;
    },
    [priceSnapshots],
  );

  return (
    <div className="mx-auto max-w-[1500px] p-5 sm:p-8">
      <section
        ref={headingRef}
        className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.22em] text-emerald-400">
            Your collection
          </p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {t.myGamesHeading}<span className="text-emerald-400">.</span>
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">
            {t.myGamesSub}
          </p>
          {!loading && (
            <p className="mt-3 text-xs text-slate-500">
              <span className="font-semibold text-slate-300">{count}</span>{" "}
              {count === 1 ? "game" : "games"} in your collection
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing || loading}
            aria-label="Refresh My Games"
            title="Refresh My Games"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#10131b] text-slate-300 transition hover:border-emerald-400/30 hover:text-emerald-300 disabled:cursor-wait disabled:opacity-60"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`h-[18px] w-[18px] ${refreshing ? "animate-spin" : ""}`}
              aria-hidden="true"
            >
              <path d="M20 7v5h-5" />
              <path d="M4.8 9a7.5 7.5 0 0 1 12.6-3L20 8M4 17v-5h5" />
              <path d="M19.2 15a7.5 7.5 0 0 1-12.6 3L4 16" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => {
              setActionError("");
              setShowAddGame(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-semibold text-[#07110d] transition hover:bg-emerald-300"
          >
            <span aria-hidden="true">+</span>Add Game
          </button>
        </div>
      </section>

      {actionError && (
        <div
          ref={actionErrorRef}
          role="alert"
          className="mb-4 flex items-start gap-3 rounded-xl border border-red-400/20 bg-red-400/[0.05] px-4 py-3 text-sm text-red-200"
        >
          <span aria-hidden="true">!</span>
          <p>{actionError}</p>
          <button
            type="button"
            onClick={() => dismissMessage("error")}
            className="ml-auto text-red-200/70 transition-colors hover:text-red-100"
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}
      {notice && (
        <div
          ref={noticeRef}
          role="status"
          className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] px-4 py-3 text-sm text-emerald-200"
        >
          <span aria-hidden="true">✓</span>
          <p>{notice}</p>
          <button
            type="button"
            onClick={() => dismissMessage("notice")}
            className="ml-auto text-emerald-200/70 transition-colors hover:text-emerald-100"
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      {loading ? (
        <HudSkeleton variant="my-games" />
      ) : error ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-400/20 bg-[#10131b] p-6"
        >
          <p className="text-sm text-red-300">{error}</p>
          <button
            type="button"
            onClick={async () => {
              setLoading(true);
              setError("");
              try {
                await refreshGames();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Unable to load games.");
              } finally {
                setLoading(false);
              }
            }}
            className="mt-4 rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold hover:border-emerald-400/30"
          >
            Try again
          </button>
        </div>
      ) : games.length === 0 ? (
        <div className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#10131b] px-6 py-14 text-center sm:py-20">
          <div className="pointer-events-none absolute left-1/2 top-0 h-48 w-72 -translate-x-1/2 rounded-full bg-emerald-400/[0.07] blur-3xl" />
          <div className="relative mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.07] text-2xl text-emerald-300">
            ⌁
          </div>
          <h3 className="relative text-lg font-semibold text-slate-100">
            Your collection starts here.
          </h3>
          <p className="relative mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">
            Add a Steam edition, set your price or discount conditions, and keep
            your watchlist organized.
          </p>
          <button
            type="button"
            onClick={() => setShowAddGame(true)}
            className="relative mt-6 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-semibold text-[#07110d] transition hover:bg-emerald-300"
          >
            + Add your first game
          </button>
        </div>
      ) : (
        <section aria-label="Tracked games" className="space-y-4">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Your watchlist
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Manage each game's alert conditions independently.
              </p>
            </div>
            <span className="rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-xs text-slate-400">
              {games.reduce(
                (sum, game) =>
                  sum + game.rules.filter((rule) => rule.enabled).length,
                0,
              )}{" "}
              active alerts
            </span>
          </div>
          {savingAddGame && (
            <div
              role="status"
              className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.045] px-4 py-3 text-sm text-emerald-100"
            >
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-300" />
              <span>Saving your game and alert settings…</span>
              <span className="ml-auto text-xs text-emerald-200/60">
                You can keep browsing
              </span>
            </div>
          )}
          {refreshing && (
            <p
              role="status"
              className="flex items-center gap-2 text-xs text-slate-500"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              Syncing your latest watchlist…
            </p>
          )}
          {/* Watchlist Search, Storefront, Status & Sort Toolbar */}
          <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)]/80 p-3.5 backdrop-blur-md xl:flex-row xl:items-center xl:justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={lang === "hi" ? "गेम या एडिशन खोजें..." : "Search tracked games or editions..."}
                className="w-full min-w-[200px] flex-1 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg)] px-3.5 py-2 text-xs text-[var(--gp-text)] outline-none placeholder:text-[var(--gp-muted)] focus:border-[var(--gp-accent)] sm:max-w-xs"
              />
              <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap sm:whitespace-nowrap">
                {[
                  { id: "all", label: "ALL" },
                  { id: "steam", label: "STEAM" },
                  { id: "epic", label: "EPIC" },
                  { id: "xbox", label: "XBOX" },
                  { id: "ps", label: "PS" },
                  { id: "both", label: "MULTI" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setStoreFilter(opt.id);
                      setPage(1);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                      storeFilter === opt.id
                        ? opt.id === "epic"
                          ? "border-purple-400/60 bg-purple-500/20 text-purple-300"
                          : "border-[var(--gp-accent)] bg-[var(--gp-accent)]/15 text-[var(--gp-accent)]"
                        : "border-[var(--gp-border)] text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap sm:whitespace-nowrap">
                {[
                  { id: "all", label: "ANY STATUS" },
                  { id: "active", label: "ACTIVE" },
                  { id: "standby", label: "STANDBY" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(opt.id);
                      setPage(1);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                      statusFilter === opt.id
                        ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
                        : "border-[var(--gp-border)] text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="w-44">
                <Select
                  value={sortBy}
                  onChange={(nextVal) => {
                    setSortBy(String(nextVal));
                    setPage(1);
                  }}
                  ariaLabel="Sort tracked games"
                  options={[
                    { value: "default", label: "Sort: Recent" },
                    { value: "title", label: "Sort: Title A–Z" },
                    { value: "rules", label: "Sort: Most Rules" },
                  ]}
                />
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setStoreFilter("all");
                    setStatusFilter("all");
                    setWishlistFilter("all");
                    setSortBy("default");
                    setPage(1);
                  }}
                  className="rounded-xl border border-red-400/30 px-2.5 py-1.5 font-mono-num text-[10px] font-bold uppercase text-red-300 transition hover:bg-red-500/10"
                >
                  Clear
                </button>
              )}
              <span className="font-mono-num text-[11px] text-[var(--gp-muted)]">
                {filteredCount}/{count}
              </span>
            </div>
          </div>

          {/* Wishlists & Categories Strip */}
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)]/60 px-3.5 py-2.5">
            <span className="font-mono-num text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--gp-muted)]">
              Lists
            </span>
            <button
              type="button"
              onClick={() => {
                setWishlistFilter("all");
                setPage(1);
              }}
              className={`rounded-lg border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                wishlistFilter === "all"
                  ? "border-[var(--gp-accent)] bg-[var(--gp-accent)]/15 text-[var(--gp-accent)]"
                  : "border-[var(--gp-border)] text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
              }`}
            >
              All ({games.length})
            </button>
            {wishlists.map((wl) => {
              const meta = getWishlistColorMeta(wl.color);
              const itemCount = games.filter((g) => g.wishlistId === wl.id).length;
              const selected = wishlistFilter === wl.id;
              return (
                <div
                  key={wl.id}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider transition ${
                    selected
                      ? meta.ring
                      : "border-[var(--gp-border)] text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setWishlistFilter(wl.id);
                      setPage(1);
                    }}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                    {wl.name} ({itemCount})
                  </button>
                  <button
                    type="button"
                    title={wl.is_public ? `Share settings for "${wl.name}" (Public)` : `Share "${wl.name}"`}
                    aria-label={`Share list ${wl.name}`}
                    onClick={() => {
                      setShareListId((prev) => (prev === wl.id ? null : wl.id));
                    }}
                    className={`ml-0.5 transition ${
                      wl.is_public
                        ? "text-cyan-300 hover:text-cyan-200"
                        : "text-slate-400 hover:text-cyan-300"
                    }`}
                  >
                    <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    title={`Delete list "${wl.name}"`}
                    aria-label={`Delete list ${wl.name}`}
                    onClick={async () => {
                      try {
                        await deleteWishlist(wl.id);
                        setWishlists((prev) => prev.filter((item) => item.id !== wl.id));
                        setGames((prev) =>
                          prev.map((g) => (g.wishlistId === wl.id ? { ...g, wishlistId: null } : g)),
                        );
                        if (wishlistFilter === wl.id) setWishlistFilter("all");
                        if (shareListId === wl.id) setShareListId(null);
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : "Unable to delete list.");
                      }
                    }}
                    className="ml-0.5 text-slate-400 transition hover:text-red-300"
                  >
                    ×
                  </button>
                </div>
              );
            })}
            {!creatingList ? (
              <button
                type="button"
                onClick={() => setCreatingList(true)}
                className="rounded-lg border border-dashed border-[var(--gp-border)] px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--gp-accent)] transition hover:border-[var(--gp-accent)]"
              >
                + New List
              </button>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newListName.trim() || listBusy) return;
                  setListBusy(true);
                  setActionError("");
                  try {
                    const created = await createWishlist({ name: newListName, color: newListColor });
                    setWishlists((prev) => [...prev, created]);
                    setNewListName("");
                    setCreatingList(false);
                  } catch (err) {
                    setActionError(err instanceof Error ? err.message : "Unable to create list.");
                  } finally {
                    setListBusy(false);
                  }
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  maxLength={40}
                  placeholder="e.g. Playing Soon"
                  autoFocus
                  className="w-36 rounded-lg border border-[var(--gp-border)] bg-[var(--gp-bg)] px-2.5 py-1 text-xs text-[var(--gp-text)] outline-none focus:border-[var(--gp-accent)]"
                />
                <div className="flex items-center gap-1">
                  {WISHLIST_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      title={c.label}
                      aria-label={`Color ${c.label}`}
                      onClick={() => setNewListColor(c.id)}
                      className={`h-4 w-4 rounded-full ${c.dot} ${
                        newListColor === c.id ? "ring-2 ring-white ring-offset-1 ring-offset-[#0b0e17]" : "opacity-60 hover:opacity-100"
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  disabled={listBusy || !newListName.trim()}
                  className="rounded-lg bg-[var(--gp-accent)] px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase text-[#041019] disabled:opacity-50"
                >
                  {listBusy ? "…" : "Save"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingList(false);
                    setNewListName("");
                  }}
                  className="font-mono-num text-[10px] text-[var(--gp-muted)] hover:text-white"
                >
                  Cancel
                </button>
              </form>
            )}
          </div>

          {(() => {
            const activeShareList = wishlists.find((w) => w.id === shareListId);
            if (!activeShareList) return null;
            const shareUrl = activeShareList.share_token
              ? `${window.location.origin}/wishlist/${activeShareList.share_token}`
              : "";
            return (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/30 bg-cyan-400/[0.06] px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-[11px] font-bold uppercase tracking-wider text-white">
                      Share “{activeShareList.name}”
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono-num text-[9px] font-bold uppercase tracking-widest ${
                        activeShareList.is_public
                          ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-300"
                          : "border-white/15 bg-white/5 text-slate-300"
                      }`}
                    >
                      {activeShareList.is_public ? "Public Read-Only" : "Private"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    Anyone with the link can view games and latest prices in this list. Your email and alert rules stay private.
                  </p>
                  {activeShareList.is_public && shareUrl && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <code className="max-w-full truncate rounded-lg border border-white/10 bg-[#07090f]/80 px-2.5 py-1 font-mono-num text-[11px] text-cyan-200">
                        {shareUrl}
                      </code>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(shareUrl);
                            setCopiedShareId(activeShareList.id);
                            window.setTimeout(() => setCopiedShareId(null), 2000);
                          } catch {
                            setActionError("Unable to copy link to clipboard.");
                          }
                        }}
                        className="rounded-lg border border-cyan-400/40 bg-cyan-400/15 px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider text-cyan-200 transition hover:bg-cyan-400/25"
                      >
                        {copiedShareId === activeShareList.id ? "Copied!" : "Copy"}
                      </button>
                      <a
                        href={shareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase tracking-wider text-slate-200 transition hover:border-cyan-400/40 hover:text-white"
                      >
                        Preview
                      </a>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={shareBusy}
                    onClick={async () => {
                      setShareBusy(true);
                      setActionError("");
                      try {
                        const updated = await toggleWishlistSharing(
                          activeShareList,
                          !activeShareList.is_public,
                        );
                        setWishlists((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item)),
                        );
                      } catch (err) {
                        setActionError(
                          err instanceof Error ? err.message : "Unable to update share settings.",
                        );
                      } finally {
                        setShareBusy(false);
                      }
                    }}
                    className={`rounded-xl border px-3 py-1.5 font-mono-num text-[10px] font-bold uppercase tracking-wider transition disabled:opacity-50 ${
                      activeShareList.is_public
                        ? "border-amber-400/40 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20"
                        : "border-emerald-400/40 bg-emerald-400/15 text-emerald-200 hover:bg-emerald-400/25"
                    }`}
                  >
                    {shareBusy
                      ? "Saving…"
                      : activeShareList.is_public
                        ? "Make Private"
                        : "Enable Public Link"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareListId(null)}
                    aria-label="Close share panel"
                    className="rounded-lg border border-white/10 px-2 py-1 text-xs text-slate-400 transition hover:text-white"
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })()}

          {paginatedGames.length === 0 ? (
            <div className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)]/70 p-8 text-center">
              <p className="font-display text-sm font-bold text-[var(--gp-text)]">
                {lang === "hi" ? "फ़िल्टर से कोई गेम नहीं मिला।" : "No tracked games match your filters."}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStoreFilter("all");
                  setStatusFilter("all");
                  setSortBy("default");
                  setPage(1);
                }}
                className="mt-3 rounded-xl border border-[var(--gp-accent)]/40 px-3.5 py-1.5 font-mono-num text-xs font-bold text-[var(--gp-accent)] transition hover:bg-[var(--gp-accent)]/10"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div ref={gamesGridRef} style={{ perspective: 1000 }} className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {paginatedGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  snapshot={latestSnapshotForGame(game)}
                  wishlists={wishlists}
                  onAssignWishlist={async (trackedId, nextWishlistId) => {
                    setActionError("");
                    setGames((prev) =>
                      prev.map((item) =>
                        item.id === trackedId ? { ...item, wishlistId: nextWishlistId } : item,
                      ),
                    );
                    try {
                      await assignGameWishlist(trackedId, nextWishlistId);
                    } catch (err) {
                      setActionError(err instanceof Error ? err.message : "Unable to update list.");
                      void refreshGames();
                    }
                  }}
                  lang={lang}
                  onEdit={(selected) => {
                    setActionError("");
                    setEditingGame(selected);
                  }}
                  onRemove={(selected, element) =>
                    setConfirmGame({ game: selected, element })
                  }
                  onTogglePause={handleTogglePause}
                  removing={removingId === game.id}
                  togglingPause={togglingPauseId === game.id}
                />
              ))}
            </div>
          )}
          <GamePagination
            currentPage={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            totalItems={filteredCount}
            pageSize={GAMES_PAGE_SIZE}
            label="ARMORY"
          />
          <p className="px-1 pt-2 text-xs leading-5 text-slate-600">
            Steam price checks require a verified purchase package. Removing a
            tracked entry removes its alert rules; shared catalog and price
            records may remain.
          </p>
        </section>
      )}

      {confirmGame && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !removingId)
              setConfirmGame(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-game-title"
            className="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#11151e] shadow-2xl shadow-black/50"
          >
            <div className="h-1 bg-gradient-to-r from-emerald-400 via-slate-600 to-red-400" />
            <div className="p-6">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-red-400/20 bg-red-400/[0.08] text-red-300">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path
                    d="M3 6h18M8 6V4h8v2m-11 0 1 14h12l1-14M10 10v6m4-6v6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <h3
                id="remove-game-title"
                className="text-lg font-semibold text-slate-100"
              >
                Remove this game?
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                Remove{" "}
                <span className="font-semibold text-slate-200">
                  {confirmGame.game.title}
                </span>{" "}
                — {confirmGame.game.edition} from My Games? Its alert rules and
                tracked-entry alert events will be removed. Shared catalog and
                price history may remain.
              </p>
              {actionError && (
                <p role="alert" className="mt-3 text-xs text-red-300">
                  {actionError}
                </p>
              )}
              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(removingId)}
                  onClick={() => setConfirmGame(null)}
                  className="rounded-lg border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/[0.04] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={Boolean(removingId)}
                  onClick={async () => {
                    const pending = confirmGame;
                    const removed = await handleRemove(
                      pending.game,
                      pending.element,
                    );
                    if (removed) setConfirmGame(null);
                  }}
                  className="rounded-lg bg-red-400 px-4 py-2.5 text-sm font-semibold text-[#1a0808] transition hover:bg-red-300 disabled:opacity-50"
                >
                  {removingId ? "Removing…" : "Remove game"}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
      {editingGame && (
        <EditGameAlertsModal
          game={editingGame}
          onClose={() => setEditingGame(null)}
          onSaved={() => handleSaved("Alert settings updated.")}
        />
      )}
      {showAddGame && (
        <AddGameModal
          onClose={() => setShowAddGame(false)}
          onSavingChange={setSavingAddGame}
          onSaved={() => handleSaved("Game added to your collection.")}
        />
      )}
      {audioPromptVisible && (
        <div
          role="dialog"
          aria-label="Hover audio permission"
          className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-[var(--gp-accent)]/40 bg-[#0b101b]/95 px-4 py-3 text-xs text-slate-100 shadow-2xl backdrop-blur-xl"
        >
          <span className="text-base" aria-hidden="true">🔊</span>
          <span className="whitespace-nowrap font-medium">
            {lang === "hi"
              ? "कार्ड होवर पर ट्रेलर और गेम थीम ऑडियो चालू करें?"
              : "Allow audio on card hover for trailers & game themes?"}
          </span>
          <button
            type="button"
            onClick={handleAllowAudio}
            className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--gp-accent)] px-3 py-1.5 font-mono-num text-[11px] font-bold text-[#06110e] transition hover:brightness-110"
          >
            {lang === "hi" ? "अनुमति दें" : "Allow Audio"}
          </button>
          <button
            type="button"
            onClick={handleKeepMuted}
            className="shrink-0 whitespace-nowrap rounded-lg border border-white/15 px-2.5 py-1.5 font-mono-num text-[11px] text-slate-300 transition hover:bg-white/10"
          >
            {lang === "hi" ? "म्यूट रखें" : "Keep Muted"}
          </button>
        </div>
      )}
    </div>
  );
}

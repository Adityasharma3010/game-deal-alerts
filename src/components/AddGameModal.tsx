import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import gsap from "gsap";
import Select from "./Select";
import { BlindsButton } from "./MotionPrimitives";
import { getMyRegionalPreference, SUPPORTED_REGIONS, getRegion } from "../services/regions";
import {
  searchSteamGames,
  searchEpicGames,
  searchXboxGames,
  searchPlayStationGames,
  getSteamGameDetails,
  saveTrackedGame,
  saveEpicTrackedGame,
  saveXboxTrackedGame,
  savePlayStationTrackedGame,
  updateTrackedGameRules,
} from "../services/games";
import type { AlertRuleInput, StoreId } from "../types/domain";

type StorefrontMode = StoreId | "both";

interface SearchGame {
  id?: string | number;
  steamAppId?: number | string;
  title: string;
  coverImageUrl?: string | null;
  currentPrice?: number | null;
  originalPrice?: number | null;
  currency?: string;
  storeUrl?: string;
}

interface EditionOption {
  id: string;
  label: string;
  packageId?: number | string | null;
  currentPrice?: number | null;
  originalPrice?: number | null;
  currency?: string;
  storeUrl?: string;
}

interface AlertState {
  targetPriceEnabled: boolean;
  targetPrice: string;
  minimumDiscountEnabled: boolean;
  minimumDiscount: string;
  smallerDealEnabled: boolean;
  smallerDealDiscount: string;
  firstListingEnabled: boolean;
}

interface AddGameModalProps {
  onClose: () => void;
  onSaved: () => void | Promise<void>;
  onSavingChange?: (saving: boolean) => void;
}

function defaultTargetPriceForCurrency(currency: string | null | undefined, currentPrice: number | null = null): string {
  const num = Number(currentPrice);
  if (Number.isFinite(num) && num > 0) {
    return (Math.round(num * 0.8 * 100) / 100).toFixed(2);
  }
  const code = String(currency || "INR").toUpperCase();
  if (code === "INR") return "1599.00";
  if (code === "JPY") return "2999";
  if (code === "KRW") return "29900";
  return "19.99";
}

function titlesMatchStore(steamTitle: string, epicTitle: string): boolean {
  const clean = (s: string | null | undefined) =>
    String(s || "")
      .toLowerCase()
      .replace(/[™®©:–—-]/g, " ")
      .replace(/\b(ultimate|deluxe|premium|complete|definitive|enhanced|edition|goty)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const a = clean(steamTitle);
  const b = clean(epicTitle);
  if (!a || !b) return false;
  if (b.includes(a) || a.includes(b)) return true;
  const words = a.split(" ").filter((w) => w.length >= 3);
  return words.length > 0 && words.every((w) => b.includes(w));
}

function baseGameTitle(title: string | null | undefined): string {
  return String(title || "")
    .replace(/\s*[-–—:]\s*(digital\s+)?(standard|deluxe|ultimate|complete|gold|premium|definitive|goty|game of the year|enhanced|director'?s\s+cut|collector'?s|special|anniversary|legendary|launch|founders?)\b.*$/i, "")
    .replace(/\s+(digital\s+)?(standard|deluxe|ultimate|complete|gold|premium|definitive|goty|enhanced|director'?s\s+cut|collector'?s|special)\s+(edition|upgrade|pack|bundle)?$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function groupStoreResults(games: SearchGame[] = []): SearchGame[] {
  const byBase = new Map<string, SearchGame>();
  for (const game of games) {
    const key = baseGameTitle(game?.title) || String(game?.id || "");
    const existing = byBase.get(key);
    if (!existing || String(game.title || "").length < String(existing.title || "").length) {
      byBase.set(key, game);
    }
  }
  return [...byBase.values()];
}

const initialAlert: AlertState = {
  targetPriceEnabled: false,
  targetPrice: "1599.00",
  minimumDiscountEnabled: true,
  minimumDiscount: "10",
  smallerDealEnabled: false,
  smallerDealDiscount: "15",
  firstListingEnabled: false,
};

export default function AddGameModal({ onClose, onSaved, onSavingChange }: AddGameModalProps) {
  const [storefront, setStorefront] = useState<StorefrontMode>("steam");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchGame[]>([]);
  const [selectedGame, setSelectedGame] = useState<SearchGame | null>(null);

  const [edition, setEdition] = useState("");
  const [editions, setEditions] = useState<EditionOption[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const dialogRef = useRef<HTMLElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const startHeightRef = useRef<number | null>(null);
  const closingRef = useRef(false);
  const closedVisuallyRef = useRef(false);
  const allStoreOffersRef = useRef<SearchGame[]>([]);
  const [layoutVersion, setLayoutVersion] = useState(0);

  function transitionLayout(update: () => void) {
    if (dialogRef.current) {
      startHeightRef.current = dialogRef.current.getBoundingClientRect().height;
    }

    update();
    setLayoutVersion((version) => version + 1);
  }

  const [alert, setAlert] = useState<AlertState>(initialAlert);
  const [regionCode, setRegionCode] = useState("IN");
  const [regionLoading, setRegionLoading] = useState(true);
  const targetPriceEditedRef = useRef(false);

  useEffect(() => {
    let active = true;
    getMyRegionalPreference()
      .then((preference) => {
        if (!active) return;
        const nextRegion = preference.regionCode;
        setRegionCode(nextRegion);
        if (!targetPriceEditedRef.current) {
          const cur = getRegion(nextRegion)?.currency || "INR";
          setAlert((prev) => ({ ...prev, targetPrice: defaultTargetPriceForCurrency(cur) }));
        }
      })
      .catch(() => { /* Keep the backward-compatible IN default if the profile cannot be read. */ })
      .finally(() => { if (active) setRegionLoading(false); });
    return () => { active = false; };
  }, []);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const overlay = overlayRef.current;

    if (!dialog || !overlay) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (prefersReducedMotion) {
      startHeightRef.current = null;
      return;
    }

    const context = gsap.context(() => {
      if (layoutVersion === 0) {
        gsap.fromTo(
          overlay,
          { opacity: 0 },
          { opacity: 1, duration: 0.2, ease: "power1.out" },
        );

        gsap.fromTo(
          dialog,
          { opacity: 0, y: 14, scale: 0.985 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.3,
            ease: "power2.out",
          },
        );

        return;
      }

      const startHeight = startHeightRef.current;
      startHeightRef.current = null;

      if (startHeight !== null) {
        gsap.set(dialog, { height: startHeight });

        gsap.to(dialog, {
          height: "auto",
          duration: 0.35,
          ease: "power2.out",
          clearProps: "height",
        });
      }
    });

    return () => context.revert();
  }, [layoutVersion]);

  function animateOpen() {
    closingRef.current = false;
    closedVisuallyRef.current = false;
    const overlay = overlayRef.current;
    const dialog = dialogRef.current;
    if (!overlay || !dialog || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (overlay) gsap.set(overlay, { autoAlpha: 1, clearProps: "all" });
      if (dialog) gsap.set(dialog, { autoAlpha: 1, y: 0, scale: 1, clearProps: "all" });
      return;
    }
    gsap.killTweensOf([overlay, dialog]);
    gsap.set(overlay, { autoAlpha: 1 });
    gsap.fromTo(dialog, { autoAlpha: 0, y: 12, scale: 0.985 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.24, ease: "power2.out", clearProps: "transform" });
    gsap.fromTo(overlay, { opacity: 0 }, { opacity: 1, duration: 0.18, ease: "power1.out" });
  }

  function animateClose({ keepMounted = false } = {}): Promise<void> {
    if (closingRef.current) return Promise.resolve();
    closingRef.current = true;
    const overlay = overlayRef.current;
    const dialog = dialogRef.current;
    const finish = () => {
      closedVisuallyRef.current = true;
      if (!keepMounted) onClose();
    };
    if (!overlay || !dialog || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      gsap.killTweensOf([overlay, dialog]);
      gsap.timeline({ onComplete: () => { finish(); resolve(); } })
        .to(dialog, { autoAlpha: 0, y: 10, scale: 0.985, duration: 0.17, ease: "power1.in" })
        .to(overlay, { autoAlpha: 0, duration: 0.15, ease: "power1.in" }, "<0.025");
    });
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (query.trim().length < 2) {
      transitionLayout(() => {
        setError("Enter at least two characters.");
      });
      return;
    }

    setLoadingSearch(true);
    setError("");
    transitionLayout(() => {
      setSelectedGame(null);
      setResults([]);
      setEditions([]);
      setEdition("");
    });

    try {
      if (storefront === "epic") {
        const epicData = await searchEpicGames(query, regionCode);
        const rawGames = (epicData.games || []) as SearchGame[];
        allStoreOffersRef.current = rawGames;
        transitionLayout(() => {
          setResults(groupStoreResults(rawGames));
          if (epicData.regionCode) setRegionCode(epicData.regionCode);
        });
        if (!rawGames.length) {
          transitionLayout(() => {
            setError("No matching Epic Games Store listings found. Try another search.");
          });
        }
      } else if (storefront === "xbox") {
        const xboxData = await searchXboxGames(query, regionCode);
        const rawGames = (xboxData.games || []) as SearchGame[];
        allStoreOffersRef.current = rawGames;
        transitionLayout(() => {
          setResults(groupStoreResults(rawGames));
          if (xboxData.regionCode) setRegionCode(xboxData.regionCode);
        });
        if (!rawGames.length) {
          transitionLayout(() => {
            setError("No matching Xbox / Microsoft Store listings found. Try another search.");
          });
        }
      } else if (storefront === "ps") {
        const psData = await searchPlayStationGames(query, regionCode);
        const rawGames = (psData.games || []) as SearchGame[];
        allStoreOffersRef.current = rawGames;
        transitionLayout(() => {
          setResults(groupStoreResults(rawGames));
          if (psData.regionCode) setRegionCode(psData.regionCode);
        });
        if (!rawGames.length) {
          transitionLayout(() => {
            setError("No matching PlayStation Store listings found. Try another search.");
          });
        }
      } else {
        const games = (await searchSteamGames(query)) as SearchGame[];

        transitionLayout(() => {
          setResults(games);
        });

        if (!games.length) {
          transitionLayout(() => {
            setError("No matching games found. Try another search.");
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      transitionLayout(() => {
        setError(msg || `Unable to search ${storefront === "epic" ? "Epic Games Store" : storefront === "xbox" ? "Xbox Store" : storefront === "ps" ? "PlayStation Store" : "Steam"} right now.`);
      });
    } finally {
      setLoadingSearch(false);
    }
  }

  async function handleSelectGame(game: SearchGame, targetRegion = regionCode) {
    if (storefront === "epic" || storefront === "xbox" || storefront === "ps") {
      const storePrefix = storefront === "xbox" ? "xbox" : storefront === "ps" ? "ps" : "epic";
      const fallbackCurrency =
        storefront === "epic" ? "USD" : getRegion(regionCode)?.currency || "INR";
      const targetKey = baseGameTitle(game.title);
      const matchingOffers = (allStoreOffersRef.current || []).filter(
        (offer) => baseGameTitle(offer?.title) === targetKey,
      );
      const offers = (matchingOffers.length ? matchingOffers : [game]).sort((a, b) => {
        const lenDiff = String(a.title || "").length - String(b.title || "").length;
        if (lenDiff !== 0) return lenDiff;
        return Number(a.currentPrice || 0) - Number(b.currentPrice || 0);
      });
      const mappedEditions: EditionOption[] = offers.map((offer) => ({
        id: `${storePrefix}-${offer.id}`,
        label: offer.title,
        packageId: null,
        currentPrice: offer.currentPrice ?? null,
        originalPrice: offer.originalPrice ?? null,
        currency: offer.currency || fallbackCurrency,
        storeUrl: offer.storeUrl,
      }));
      const firstEdition = mappedEditions[0];
      transitionLayout(() => {
        setSelectedGame(game);
        setEditions(mappedEditions);
        setEdition(firstEdition.id);
        if (!targetPriceEditedRef.current) {
          setAlert((prev) => ({
            ...prev,
            targetPrice: defaultTargetPriceForCurrency(
              firstEdition.currency || fallbackCurrency,
              firstEdition.currentPrice ?? null,
            ),
          }));
        }
        setError("");
      });
      return;
    }

    transitionLayout(() => {
      setSelectedGame(null);
      setEditions([]);
      setEdition("");
      setLoadingDetails(true);
      setError("");
    });

    try {
      const details = await getSteamGameDetails(game.steamAppId ?? "", targetRegion);

      transitionLayout(() => {
        setSelectedGame({
          ...game,
          title: details.game.title || game.title,
          coverImageUrl: details.game.coverImageUrl || game.coverImageUrl,
        });

        setEditions(details.editions as EditionOption[]);

        // Select the first real option returned by Steam.
        const firstEdition = details.editions[0] as EditionOption | undefined;
        setEdition(firstEdition?.id || "");
        if (!targetPriceEditedRef.current && firstEdition) {
          setAlert((prev) => ({
            ...prev,
            targetPrice: defaultTargetPriceForCurrency(
              firstEdition.currency || details.currency || getRegion(targetRegion)?.currency,
              firstEdition.currentPrice ?? null,
            ),
          }));
        }
        if (firstEdition && !firstEdition.packageId) {
          setAlert((prev) => ({ ...prev, firstListingEnabled: true }));
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      transitionLayout(() => {
        setSelectedGame(null);
        setEditions([]);
        setEdition("");
        setError(msg || "Unable to verify this Steam item.");
      });
    } finally {
      transitionLayout(() => setLoadingDetails(false));
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedGame) {
      transitionLayout(() => setError("Choose a game from the search results first."));
      return;
    }

    const selectedEdition = editions.find((option) => option.id === edition);
    if (!selectedEdition) {
      transitionLayout(() => setError("Choose a Steam edition or listing option first."));
      return;
    }
    if (!getRegion(regionCode)) {
      transitionLayout(() => setError("Choose a supported storefront region."));
      return;
    }

    const selectedAlerts: AlertRuleInput[] = [
      ...(alert.targetPriceEnabled ? [{ type: "target_price" as const, targetPrice: alert.targetPrice }] : []),
      ...(alert.minimumDiscountEnabled ? [{ type: "minimum_discount" as const, minimumDiscount: alert.minimumDiscount }] : []),
      ...(alert.smallerDealEnabled ? [{ type: "smaller_deal" as const, minimumDiscount: alert.smallerDealDiscount }] : []),
      ...(alert.firstListingEnabled ? [{ type: "first_listing" as const }] : []),
    ];
    if (!selectedAlerts.length) {
      transitionLayout(() => setError("Choose at least one alert condition."));
      return;
    }
    if (alert.targetPriceEnabled && !(Number(alert.targetPrice) > 0)) {
      transitionLayout(() => setError("Enter a target price greater than zero."));
      return;
    }
    if (alert.minimumDiscountEnabled && !(Number(alert.minimumDiscount) >= 1 && Number(alert.minimumDiscount) <= 100)) {
      transitionLayout(() => setError("Minimum discount must be between 1 and 100."));
      return;
    }
    if (alert.smallerDealEnabled && !(Number(alert.smallerDealDiscount) >= 1 && Number(alert.smallerDealDiscount) <= 100)) {
      transitionLayout(() => setError("Smaller deal discount must be between 1 and 100."));
      return;
    }

    // Verify Epic Games Store availability BEFORE saving when storefront is "both".
    let epicMatchUrl: string | null = null;
    if (storefront === "both") {
      try {
        const epicData = await searchEpicGames(selectedGame.title, "US");
        const matchedEpic = ((epicData?.games || []) as SearchGame[]).find((g) => titlesMatchStore(selectedGame.title, g.title));
        if (!matchedEpic) {
          transitionLayout(() => {
            setError(`"${selectedGame.title}" was not found on Epic Games Store. Switch to STEAM only to track it.`);
          });
          return;
        }
        epicMatchUrl = matchedEpic.storeUrl || null;
      } catch {
        transitionLayout(() => {
          setError("Could not verify Epic Games Store availability right now. Switch to STEAM or try again.");
        });
        return;
      }
    }

    setSaving(true);
    setError("");
    onSavingChange?.(true);

    // Close visually first, but keep this component mounted while the request runs.
    // If saving fails, the user's selections remain intact and the modal reopens.
    await animateClose({ keepMounted: true });

    try {
      if (storefront === "epic") {
        await saveEpicTrackedGame({
          title: selectedGame.title,
          coverImageUrl: selectedGame.coverImageUrl,
          edition: selectedEdition.label,
          epicProductUrl: selectedEdition.storeUrl || selectedGame.storeUrl || "",
          regionCode: "US",
          currency: selectedEdition.currency || "USD",
          alerts: selectedAlerts,
        });
      } else if (storefront === "xbox") {
        await saveXboxTrackedGame({
          title: selectedGame.title,
          coverImageUrl: selectedGame.coverImageUrl,
          edition: selectedEdition.label,
          xboxProductUrl: selectedEdition.storeUrl || selectedGame.storeUrl || "",
          regionCode,
          currency: selectedEdition.currency || getRegion(regionCode)?.currency || "INR",
          alerts: selectedAlerts,
        });
      } else if (storefront === "ps") {
        await savePlayStationTrackedGame({
          title: selectedGame.title,
          coverImageUrl: selectedGame.coverImageUrl,
          edition: selectedEdition.label,
          psProductUrl: selectedEdition.storeUrl || selectedGame.storeUrl || "",
          regionCode,
          currency: selectedEdition.currency || getRegion(regionCode)?.currency || "INR",
          alerts: selectedAlerts,
        });
      } else {
        const trackedId = await saveTrackedGame({
          steamAppId: selectedGame.steamAppId ?? "",
          title: selectedGame.title,
          coverImageUrl: selectedGame.coverImageUrl,
          edition: selectedEdition.label,
          steamPackageId: selectedEdition.packageId ?? null,
          alerts: selectedAlerts,
          regionCode,
        });
        if (storefront === "both" && trackedId) {
          await updateTrackedGameRules(
            trackedId,
            { steam: selectedAlerts, epic: selectedAlerts },
            epicMatchUrl,
          );
        }
      }

      await onSaved();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(msg.includes("duplicate key")
        ? "This game edition is already in your collection."
        : msg || "Unable to save this game. Your selections are still here—please try again.");
      animateOpen();
    } finally {
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !dialogRef.current) return;
    const options = dialogRef.current.querySelectorAll("[data-alert-option]");
    if (options.length) gsap.fromTo(options, { y: 4 }, { y: 0, duration: 0.2, stagger: 0.035, ease: "power2.out", overwrite: "auto" });
    const fields = dialogRef.current.querySelectorAll("[data-alert-field]");
    if (fields.length) gsap.fromTo(fields, { autoAlpha: 0, y: -5, height: 0 }, { autoAlpha: 1, y: 0, height: "auto", duration: 0.24, stagger: 0.035, ease: "power2.out", overwrite: "auto", clearProps: "all" });
  }, [alert.targetPriceEnabled, alert.minimumDiscountEnabled, alert.firstListingEnabled]);

  const fieldClass = "gp-input";

  const storeTabs: Array<{ id: StoreId; label: string }> = [
    { id: "steam", label: "STEAM" },
    { id: "epic", label: "EPIC GAMES" },
    { id: "xbox", label: "XBOX" },
    { id: "ps", label: "PLAYSTATION" },
  ];

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) animateClose();
      }}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-game-title"
        style={{ clipPath: "polygon(0 0, calc(100% - 26px) 0, 100% 26px, 100% 100%, 0 100%)" }}
        className="my-auto flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--gp-border-strong)] bg-[var(--gp-surface)] shadow-2xl"
      >
        <div
          aria-hidden="true"
          className="h-[2px] w-full shrink-0 bg-gradient-to-r from-[var(--gp-accent)] via-[var(--gp-accent-2)] to-[var(--gp-accent-3)]"
        />
        <header className="sticky top-0 z-20 flex shrink-0 items-start justify-between border-b border-[var(--gp-border)] bg-[var(--gp-surface)] p-5 sm:p-6">
          <div>
            <p className="font-mono-num mb-1 text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--gp-accent)]">
              RADAR TARGET // DEPLOYMENT
            </p>
            <h2 id="add-game-title" className="font-display text-2xl font-bold text-[var(--gp-text)]">
              {storefront === "epic"
                ? "Deploy Epic Target"
                : storefront === "xbox"
                  ? "Deploy Xbox Target"
                  : storefront === "ps"
                    ? "Deploy PlayStation Target"
                    : storefront === "both"
                      ? "Deploy Multi-Store Target"
                      : "Deploy Steam Target"}
            </h2>
            <p className="mt-1 text-xs text-[var(--gp-muted)]">
              {storefront === "epic"
                ? "Scan Epic Games Store, lock a listing, and arm alert triggers."
                : storefront === "xbox"
                  ? "Scan Xbox / Microsoft Store with native regional pricing and arm alert triggers."
                  : storefront === "ps"
                    ? "Scan PlayStation Store (PS4/PS5) with native regional pricing and arm alert triggers."
                    : storefront === "both"
                      ? "Track Steam edition + Epic Games Store together with unified alerts."
                      : "Scan Steam catalog, lock an exact edition, and arm alert triggers."}
            </p>
            <div className="mt-3 grid w-full grid-cols-2 gap-1 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] p-1 sm:inline-flex sm:w-auto sm:flex-nowrap">
              {storeTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (storefront === tab.id) return;
                    targetPriceEditedRef.current = false;
                    transitionLayout(() => {
                      setStorefront(tab.id);
                      setSelectedGame(null);
                      setResults([]);
                      setEditions([]);
                      setEdition("");
                      setError("");
                      const cur = tab.id === "epic" ? "USD" : getRegion(regionCode)?.currency || "INR";
                      setAlert((prev) => ({ ...prev, targetPrice: defaultTargetPriceForCurrency(cur) }));
                    });
                  }}
                  className={`rounded-lg px-3 py-1 font-mono-num text-[10px] font-bold tracking-wider transition ${
                    storefront === tab.id
                      ? "bg-[var(--gp-accent)] text-[#06110e]"
                      : "text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--gp-border-strong)] bg-[var(--gp-surface-2)] font-mono-num text-xs font-bold text-[var(--gp-muted)] transition hover:border-[var(--gp-accent)] hover:text-[var(--gp-accent)] disabled:opacity-50"
            onClick={() => animateClose()}
            disabled={saving}
            aria-label="Close Add Game"
          >
            ✕
          </button>
        </header>

        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="space-y-6 p-5 sm:p-6">
            <form onSubmit={handleSearch} className="flex flex-col gap-2.5 sm:flex-row">
              <input
                className={fieldClass}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={
                  storefront === "epic"
                    ? "Search Epic Games Store (e.g. Cyberpunk 2077)..."
                    : storefront === "xbox"
                      ? "Search Xbox Store (e.g. Grand Theft Auto VI)..."
                      : storefront === "ps"
                        ? "Search PlayStation Store (e.g. Cyberpunk 2077)..."
                      : "Search Steam catalog (e.g. Cyberpunk 2077)..."
                }
                aria-label={
                  storefront === "epic"
                    ? "Search Epic games"
                    : storefront === "xbox"
                      ? "Search Xbox games"
                      : storefront === "ps"
                        ? "Search PlayStation games"
                      : "Search Steam games"
                }
                minLength={2}
                maxLength={100}
              />
              <BlindsButton
                type="submit"
                variant="primary"
                className="shrink-0 rounded-xl px-5 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
                disabled={loadingSearch}
              >
                {loadingSearch
                  ? "SCANNING..."
                  : storefront === "epic"
                    ? "SCAN EPIC"
                    : storefront === "xbox"
                      ? "SCAN XBOX"
                      : storefront === "ps"
                        ? "SCAN PS"
                      : "SCAN STEAM"}
              </BlindsButton>
            </form>

            {results.length > 0 && !selectedGame && (
              <div className="custom-scrollbar max-h-64 space-y-2 overflow-y-auto">
                {results.map((game) => (
                  <button
                    key={String(game.steamAppId || game.id)}
                    type="button"
                    disabled={loadingDetails || loadingSearch}
                    onClick={() => handleSelectGame(game)}
                    className="flex w-full items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 text-left transition hover:border-emerald-400/40 hover:bg-emerald-400/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {game.coverImageUrl ? (
                      <img
                        src={game.coverImageUrl}
                        alt=""
                        className="h-12 w-20 rounded-lg object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="h-12 w-20 rounded-lg bg-white/5" />
                    )}

                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-100">
                        {game.title}
                      </span>
                      <span className="mt-1 block text-xs text-slate-500">
                        {storefront === "epic"
                          ? `Epic Store · ${game.currency || "USD"} ${game.currentPrice ?? "—"}`
                          : storefront === "xbox"
                            ? `Xbox Store · ${game.currency || regionCode} ${game.currentPrice ?? "TBA"}`
                            : storefront === "ps"
                              ? `PlayStation · ${game.currency || regionCode} ${game.currentPrice ?? "TBA"}`
                            : `Steam app ID: ${game.steamAppId}`}
                      </span>
                    </span>

                    <span className="text-xs text-emerald-300">Select →</span>
                  </button>
                ))}
              </div>
            )}

            {selectedGame && (
              <div className="rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] p-4">
                <div className="flex items-center gap-3">
                  {selectedGame.coverImageUrl && (
                    <img
                      src={selectedGame.coverImageUrl}
                      alt=""
                      className="h-14 w-24 rounded-lg object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                      Selected game
                    </p>
                    <p className="mt-1 font-semibold text-white">
                      {selectedGame.title}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {storefront === "epic"
                        ? `Epic Store ID: ${selectedGame.id}`
                        : storefront === "xbox"
                          ? `Xbox Product ID: ${selectedGame.id}`
                          : storefront === "ps"
                            ? `PS Product ID: ${selectedGame.id}`
                          : `App ID: ${selectedGame.steamAppId}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="text-xs text-slate-400 underline"
                    onClick={() => {
                      transitionLayout(() => {
                        setSelectedGame(null);
                        setEditions([]);
                        setEdition("");
                        setError("");
                      });
                    }}
                  >
                    Change
                  </button>
                </div>
              </div>
            )}

            <form
              id="game-alert-form"
              onSubmit={handleSave}
              className="space-y-5"
            >
              <div>
                <label
                  htmlFor="game-edition"
                  className="mb-2 block text-sm font-medium text-slate-200"
                >
                  {storefront === "epic"
                    ? "Epic Games Store listing / edition"
                    : storefront === "xbox"
                      ? "Xbox / Microsoft Store edition"
                      : storefront === "ps"
                        ? "PlayStation Store edition"
                      : "Steam purchase option / edition"}
                </label>

                <Select
                  value={edition}
                  onChange={(nextVal) => setEdition(String(nextVal))}
                  disabled={loadingDetails || !editions.length}
                  ariaLabel={
                    storefront === "epic"
                      ? "Epic Games Store listing or edition"
                      : storefront === "xbox"
                        ? "Xbox or Microsoft Store edition"
                        : storefront === "ps"
                          ? "PlayStation Store edition"
                        : "Steam purchase option or edition"
                  }
                  placeholder={
                    loadingDetails
                      ? `Verifying ${storefront === "epic" ? "Epic" : storefront === "xbox" ? "Xbox" : storefront === "ps" ? "PlayStation" : "Steam"} listing...`
                      : `Select ${storefront === "epic" ? "an Epic" : storefront === "xbox" ? "an Xbox" : storefront === "ps" ? "a PlayStation" : "a Steam"} edition`
                  }
                  options={editions.map((option) => ({
                    value: option.id,
                    label: option.label,
                    currentPrice: option.currentPrice,
                    originalPrice: option.originalPrice,
                    currency: option.currency || "INR",
                  }))}
                />

                <p className="mt-2 text-xs leading-5 text-slate-500">
                  {storefront === "epic"
                    ? "Listing and price come directly from the selected Epic Games Store offer."
                    : storefront === "xbox"
                      ? "Options come from Microsoft's Xbox Display Catalog for the selected game."
                      : storefront === "ps"
                        ? "Options come from PlayStation Store's regional catalog for the selected game."
                      : editions.some((option) => option.id === edition && !option.packageId)
                        ? `Upcoming or unlisted on Steam (no purchase package yet) — GamePulse will watch App ID ${selectedGame?.steamAppId} and automatically link its first listing when pricing goes live.`
                        : "Options come from the selected Steam game's purchase data. If Steam does not expose edition options, only the verified base-game listing is offered."}
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <p className="font-mono-num text-xs font-bold uppercase tracking-wider text-[var(--gp-text)]">
                    Arm Trigger Modules
                  </p>
                  <p className="mt-1 text-xs leading-5 text-[var(--gp-muted)]">
                    Toggle one or more HUD triggers. Each condition fires independently.
                  </p>
                </div>

                <label
                  data-alert-option
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${
                    alert.targetPriceEnabled
                      ? "border-[var(--gp-accent)] bg-[var(--gp-accent-soft)]"
                      : "border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] hover:border-[var(--gp-border-strong)]"
                  }`}
                >
                  <input type="checkbox" className="sr-only" checked={alert.targetPriceEnabled} onChange={(event) => setAlert((current) => ({ ...current, targetPriceEnabled: event.target.checked }))} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[var(--gp-text)]">Target price</span>
                      <span className={`rounded-full px-2 py-0.5 font-mono-num text-[10px] font-bold ${alert.targetPriceEnabled ? "bg-[var(--gp-accent)] text-[var(--gp-accent-ink)]" : "bg-[var(--gp-surface-2)] text-[var(--gp-muted)]"}`}>
                        {alert.targetPriceEnabled ? "ARMED" : "OFF"}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-[var(--gp-muted)]">Notify when the price reaches or drops below your amount.</span>
                    {alert.targetPriceEnabled && <span data-alert-field className="mt-3 block"><span className="mb-1 block font-mono-num text-[11px] text-[var(--gp-accent)]">Target price ({storefront === "epic" ? "USD" : getRegion(regionCode)?.currency || "currency"})</span><input className={fieldClass} type="number" min="0.01" step="0.01" required value={alert.targetPrice} onChange={(event) => { targetPriceEditedRef.current = true; setAlert((current) => ({ ...current, targetPrice: event.target.value })); }} /></span>}
                  </span>
                </label>

                <label
                  data-alert-option
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${
                    alert.minimumDiscountEnabled
                      ? "border-[var(--gp-accent)] bg-[var(--gp-accent-soft)]"
                      : "border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] hover:border-[var(--gp-border-strong)]"
                  }`}
                >
                  <input type="checkbox" className="sr-only" checked={alert.minimumDiscountEnabled} onChange={(event) => setAlert((current) => ({ ...current, minimumDiscountEnabled: event.target.checked }))} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[var(--gp-text)]">Minimum discount</span>
                      <span className={`rounded-full px-2 py-0.5 font-mono-num text-[10px] font-bold ${alert.minimumDiscountEnabled ? "bg-[var(--gp-accent)] text-[var(--gp-accent-ink)]" : "bg-[var(--gp-surface-2)] text-[var(--gp-muted)]"}`}>
                        {alert.minimumDiscountEnabled ? "ARMED" : "OFF"}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-[var(--gp-muted)]">Notify when the discount reaches your chosen percentage.</span>
                    {alert.minimumDiscountEnabled && <span data-alert-field className="mt-3 block"><span className="mb-1 block font-mono-num text-[11px] text-[var(--gp-accent)]">Minimum discount (%)</span><input className={fieldClass} type="number" min="1" max="100" step="1" required value={alert.minimumDiscount} onChange={(event) => setAlert((current) => ({ ...current, minimumDiscount: event.target.value }))} /></span>}
                  </span>
                </label>

                <label
                  data-alert-option
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${
                    alert.smallerDealEnabled
                      ? "border-[var(--gp-accent)] bg-[var(--gp-accent-soft)]"
                      : "border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] hover:border-[var(--gp-border-strong)]"
                  }`}
                >
                  <input type="checkbox" className="sr-only" checked={alert.smallerDealEnabled} onChange={(event) => setAlert((current) => ({ ...current, smallerDealEnabled: event.target.checked }))} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[var(--gp-text)]">Smaller deal early ping</span>
                      <span className={`rounded-full px-2 py-0.5 font-mono-num text-[10px] font-bold ${alert.smallerDealEnabled ? "bg-[var(--gp-accent)] text-[var(--gp-accent-ink)]" : "bg-[var(--gp-surface-2)] text-[var(--gp-muted)]"}`}>
                        {alert.smallerDealEnabled ? "ARMED" : "OFF"}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs text-[var(--gp-muted)]">Get an early ping on smaller discounts without changing your main target.</span>
                    {alert.smallerDealEnabled && <span data-alert-field className="mt-3 block"><span className="mb-1 block font-mono-num text-[11px] text-[var(--gp-accent)]">Early deal discount (%)</span><input className={fieldClass} type="number" min="1" max="100" step="1" required value={alert.smallerDealDiscount} onChange={(event) => setAlert((current) => ({ ...current, smallerDealDiscount: event.target.value }))} /></span>}
                  </span>
                </label>

                <label
                  data-alert-option
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition ${
                    alert.firstListingEnabled
                      ? "border-[var(--gp-accent)] bg-[var(--gp-accent-soft)]"
                      : "border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] hover:border-[var(--gp-border-strong)]"
                  }`}
                >
                  <input type="checkbox" className="sr-only" checked={alert.firstListingEnabled} onChange={(event) => setAlert((current) => ({ ...current, firstListingEnabled: event.target.checked }))} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-[var(--gp-text)]">First verified listing</span>
                      <span className={`rounded-full px-2 py-0.5 font-mono-num text-[10px] font-bold ${alert.firstListingEnabled ? "bg-[var(--gp-accent)] text-[var(--gp-accent-ink)]" : "bg-[var(--gp-surface-2)] text-[var(--gp-muted)]"}`}>
                        {alert.firstListingEnabled ? "ARMED" : "OFF"}
                      </span>
                    </span>
                    <span className="mt-1 block text-xs leading-5 text-[var(--gp-muted)]">
                      Notify when {storefront === "ps" ? "PlayStation Store" : storefront === "xbox" ? "Xbox Store" : storefront === "epic" ? "Epic Games Store" : "Steam"} first verifies this listing.
                    </span>
                  </span>
                </label>
              </div>

              <div className="space-y-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <div className="space-y-2 rounded-lg border border-white/[0.07] p-3">
                  <div>
                    <p className="mb-1 block text-sm font-medium text-slate-200">Storefront region for this game</p>
                    {storefront === "epic" ? (
                      <p className="rounded-lg border border-cyan-400/25 bg-cyan-400/10 px-3 py-2 font-mono-num text-xs text-cyan-200">
                        United States (US) — USD (Epic catalog prices are currently fetched in USD)
                      </p>
                    ) : (
                      <>
                        <Select
                          value={regionCode}
                          disabled={regionLoading || loadingDetails}
                          ariaLabel="Storefront region for this game"
                          onChange={(nextVal) => {
                            const nextRegion = String(nextVal);
                            setRegionCode(nextRegion);
                            if (selectedGame) {
                              void handleSelectGame(selectedGame, nextRegion);
                            }
                          }}
                          options={SUPPORTED_REGIONS.map((region) => ({
                            value: region.code,
                            label: `${region.name} (${region.code}) — ${region.currency}`,
                          }))}
                        />
                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          Select the {storefront === "ps" ? "PlayStation Store" : storefront === "xbox" ? "Xbox Store" : "Steam"} region for this game. It overrides your account default for this game only.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-400/20 bg-red-400/[0.06] p-3 text-sm text-red-300"
                >
                  {error}
                </p>
              )}
            </form>
          </div>
        </div>

        <footer className="z-10 flex shrink-0 flex-col-reverse gap-3 border-t border-[var(--gp-border)] bg-[var(--gp-surface)] p-4 sm:flex-row sm:justify-end sm:px-6">
          <BlindsButton
            type="button"
            variant="ghost"
            className="rounded-xl px-4 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
            onClick={() => animateClose()}
            disabled={saving}
          >
            Abort
          </BlindsButton>
          <BlindsButton
            type="submit"
            variant="primary"
            form="game-alert-form"
            disabled={!selectedGame || loadingDetails || saving || !edition || !(alert.targetPriceEnabled || alert.minimumDiscountEnabled || alert.firstListingEnabled)}
            className="rounded-xl px-5 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
          >
            {saving ? "DEPLOYING..." : "DEPLOY TARGET"}
          </BlindsButton>
        </footer>
      </section>
    </div>
  );
}

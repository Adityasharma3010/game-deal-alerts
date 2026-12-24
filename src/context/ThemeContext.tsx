import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import gsap from "gsap";

export type ThemeMode = "dark" | "light";

interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  toggleTheme: () => {},
});

const STORAGE_KEY = "gamepulse-theme";

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch { /* ignore storage errors */ }
  return "dark";
}

function applyThemeToDom(theme: ThemeMode): void {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", theme === "light" ? "#eef2f8" : "#07060d");
  }
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch { /* ignore storage errors */ }
}

/**
 * Generates a randomized center-outward gift-paper tear polygon sequence
 * from a random origin (cx, cy) every time Dark -> Light is triggered.
 */
function buildRandomGiftTearKeyframes(): string[] {
  const cx = 24 + Math.random() * 52;
  const cy = 24 + Math.random() * 52;
  const rays = 10;
  const angles = Array.from({ length: rays }, (_, i) => (i / rays) * Math.PI * 2 + (Math.random() - 0.5) * 0.25);
  const jitter = angles.map((_, i) => (i % 2 === 0 ? 1.18 : 0.78) + (Math.random() - 0.5) * 0.16);

  const outer = "0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%";
  const ringAt = (radiusPct: number) =>
    angles
      .map((ang, i) => {
        const r = radiusPct * jitter[i];
        const x = (cx + Math.cos(ang) * r).toFixed(1);
        const y = (cy + Math.sin(ang) * r).toFixed(1);
        return `${x}% ${y}%`;
      })
      .join(", ");

  return [
    `polygon(evenodd, ${outer}, ${ringAt(0)})`,
    `polygon(evenodd, ${outer}, ${ringAt(24)})`,
    `polygon(evenodd, ${outer}, ${ringAt(58)})`,
    `polygon(evenodd, ${outer}, ${ringAt(135)})`,
  ];
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const beamRef = useRef<HTMLDivElement | null>(null);
  const burstRef = useRef<HTMLDivElement | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    if (busyRef.current) return;
    const nextTheme: ThemeMode = theme === "dark" ? "light" : "dark";
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced || typeof document.startViewTransition !== "function") {
      setTheme(nextTheme);
      return;
    }

    busyRef.current = true;
    const transition = document.startViewTransition(() => {
      applyThemeToDom(nextTheme);
      flushSync(() => {
        setTheme(nextTheme);
      });
    });

    transition.ready
      .then(() => {
        if (nextTheme === "dark") {
          const beam = beamRef.current;
          if (beam) {
            gsap.set(beam, { display: "block", top: 0, y: 0, opacity: 1 });
            gsap.to(beam, {
              y: window.innerHeight,
              opacity: 0.2,
              duration: 0.9,
              ease: "power2.inOut",
              onComplete: () => gsap.set(beam, { display: "none", clearProps: "opacity,transform" }),
            });
          }

          return document.documentElement.animate(
            {
              clipPath: ["inset(0% 0% 100% 0%)", "inset(0% 0% 0% 0%)"],
            },
            {
              duration: 900,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              pseudoElement: "::view-transition-new(root)",
            },
          ).finished;
        }

        // Dark -> Light: tear open from a random spot every time like unwrapping gift paper
        const tearFrames = buildRandomGiftTearKeyframes();
        const burst = burstRef.current;
        if (burst) {
          gsap.set(burst, { display: "block", scale: 0.15, opacity: 1, rotation: Math.random() * 40 - 20 });
          gsap.to(burst, {
            scale: 2.8,
            opacity: 0,
            rotation: "+=30",
            duration: 0.92,
            ease: "power3.out",
            onComplete: () => gsap.set(burst, { display: "none", clearProps: "opacity,transform" }),
          });
        }

        return document.documentElement.animate(
          {
            clipPath: tearFrames,
          },
          {
            duration: 920,
            easing: "cubic-bezier(0.32, 0, 0.2, 1)",
            pseudoElement: "::view-transition-old(root)",
          },
        ).finished;
      })
      .catch(() => { /* ignore if interrupted */ })
      .finally(() => {
        busyRef.current = false;
      });
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
      <div
        ref={beamRef}
        aria-hidden="true"
        style={{ display: "none" }}
        className="pointer-events-none fixed inset-x-0 top-0 z-[9997] h-1.5 bg-gradient-to-r from-[var(--gp-accent)] via-[var(--gp-accent-2)] to-[var(--gp-accent-3)] shadow-[0_0_28px_var(--gp-accent)]"
      />
      <div
        ref={burstRef}
        aria-hidden="true"
        style={{ display: "none", left: "50%", top: "50%", transform: "translate(-50%, -50%)" }}
        className="pointer-events-none fixed z-[9998] h-[85vmax] w-[85vmax] rounded-full border-[5px] border-[var(--gp-accent-2)] shadow-[0_0_70px_var(--gp-accent)]"
      />
    </ThemeContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

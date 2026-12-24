import { useEffect, useLayoutEffect, useRef, type ElementType, type ReactNode } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { useTheme } from "../context/ThemeContext";
import { useLanguage } from "../context/LanguageContext";

const SHUTTER_BARS = 5;

interface BlindsButtonProps {
  as?: ElementType;
  to?: string;
  href?: string;
  children?: ReactNode;
  className?: string;
  variant?: "primary" | "volt" | "ghost";
  strength?: number;
  onClick?: (event: unknown) => void;
  [key: string]: unknown;
}

/**
 * Gaming "Focus Blinds" button:
 * 5 vertical GSAP shutter blinds snap closed on hover with staggered timing,
 * flipping the background to neon accent + snapping HUD corner brackets.
 */
export function BlindsButton({
  as = "button",
  to,
  href,
  children,
  className = "",
  variant = "primary",
  strength = 0.22,
  onClick,
  ...rest
}: BlindsButtonProps) {
  const ref = useRef<HTMLElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    const label = labelRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;

    const bars = el.querySelectorAll(".gp-btn-blind");
    const brackets = el.querySelectorAll(".gp-btn-corner");
    const xTo = gsap.quickTo(el, "x", { duration: 0.35, ease: "power3.out" });
    const yTo = gsap.quickTo(el, "y", { duration: 0.35, ease: "power3.out" });

    gsap.set(bars, { scaleY: 0, transformOrigin: "bottom center" });

    const onEnter = () => {
      gsap.killTweensOf([bars, brackets, label]);
      gsap.set(bars, { transformOrigin: "bottom center" });
      gsap.to(bars, {
        scaleY: 1,
        duration: 0.24,
        stagger: 0.03,
        ease: "power4.out",
      });
      gsap.to(brackets, {
        scale: 1,
        opacity: 1,
        duration: 0.22,
        ease: "back.out(2)",
      });
    };

    const onLeave = () => {
      xTo(0);
      yTo(0);
      gsap.killTweensOf([bars, brackets, label]);
      gsap.set(bars, { transformOrigin: "top center" });
      gsap.to(bars, {
        scaleY: 0,
        duration: 0.22,
        stagger: 0.025,
        ease: "power3.in",
      });
      gsap.to(brackets, {
        scale: 0.7,
        opacity: 0.45,
        duration: 0.2,
      });
    };

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      xTo((e.clientX - (rect.left + rect.width / 2)) * strength);
      yTo((e.clientY - (rect.top + rect.height / 2)) * strength);
    };

    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointermove", onMove);
    return () => {
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointermove", onMove);
    };
  }, [strength]);

  const variantClass =
    variant === "primary"
      ? "gp-blinds-primary"
      : variant === "volt"
        ? "gp-blinds-volt"
        : "gp-blinds-ghost";

  const content = (
    <>
      <span className="pointer-events-none absolute inset-0 grid grid-cols-5" aria-hidden="true">
        {Array.from({ length: SHUTTER_BARS }).map((_, idx) => (
          <span key={idx} className="gp-btn-blind block h-full w-full" />
        ))}
      </span>
      <span className="gp-btn-corner gp-bc-tl" aria-hidden="true" />
      <span className="gp-btn-corner gp-bc-br" aria-hidden="true" />
      <span ref={labelRef} className="pointer-events-none relative z-10 inline-flex items-center justify-center gap-2">
        {children}
      </span>
    </>
  );

  const classes = `gp-blinds-btn ${variantClass} relative inline-flex items-center justify-center overflow-hidden ${className}`;

  if (to) {
    return (
      <Link ref={ref as never} to={to} className={classes} onClick={onClick as never} {...rest}>
        {content}
      </Link>
    );
  }
  if (href) {
    return (
      <a ref={ref as never} href={href} className={classes} onClick={onClick as never} {...rest}>
        {content}
      </a>
    );
  }
  const Tag = as;
  return (
    <Tag ref={ref} className={classes} onClick={onClick} {...rest}>
      {content}
    </Tag>
  );
}

export const MagneticButton = BlindsButton;

interface TiltCardProps {
  as?: ElementType;
  children?: ReactNode;
  className?: string;
  maxTilt?: number;
  [key: string]: unknown;
}

/**
 * 3D perspective tilt card with cursor-following radial spotlight glow.
 */
export function TiltCard({ as: Tag = "article", children, className = "", maxTilt = 6, ...rest }: TiltCardProps) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
      gsap.to(el, {
        rotationX: (0.5 - py) * maxTilt * 2,
        rotationY: (px - 0.5) * maxTilt * 2,
        transformPerspective: 900,
        duration: 0.4,
        ease: "power3.out",
        overwrite: "auto",
      });
    };

    const onLeave = () => {
      gsap.to(el, {
        rotationX: 0,
        rotationY: 0,
        transformPerspective: 900,
        duration: 0.45,
        ease: "power3.out",
        overwrite: "auto",
      });
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [maxTilt]);

  return (
    <Tag ref={ref} style={{ transformPerspective: 900 }} className={`gp-tilt-card ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

/**
 * GSAP count-up telemetry number — transitions smoothly from previous value.
 */
export function CountUpNumber({
  value,
  pad = 2,
  className = "",
}: {
  value: number | string;
  pad?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const prevRef = useRef<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      el.textContent = String(value);
      return undefined;
    }
    const fromVal = prevRef.current ?? 0;
    prevRef.current = numeric;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = String(numeric).padStart(pad, "0");
      return undefined;
    }
    const obj = { val: fromVal };
    const tween = gsap.to(obj, {
      val: numeric,
      duration: 0.75,
      ease: "power3.out",
      onUpdate: () => {
        el.textContent = String(Math.round(obj.val)).padStart(pad, "0");
      },
    });
    return () => {
      tween.kill();
    };
  }, [value, pad]);

  return <span ref={ref} className={`font-mono-num ${className}`}>{String(value).padStart(pad, "0")}</span>;
}

/**
 * GSAP Typewriter text reveal — morphs character-by-character from previous text into new text.
 */
export function TypewriterText({
  text = "",
  triggerKey,
  className = "",
  duration = 0.42,
}: {
  text?: string;
  triggerKey?: unknown;
  className?: string;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const prevTextRef = useRef("");

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const str = String(text);
    const prev = prevTextRef.current;
    prevTextRef.current = str;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = str;
      return undefined;
    }

    if (!prev || prev === str) {
      const obj = { len: 0 };
      el.textContent = "";
      const tween = gsap.to(obj, {
        len: str.length,
        duration,
        ease: "none",
        onUpdate: () => {
          el.textContent = str.slice(0, Math.round(obj.len));
        },
      });
      return () => {
        tween.kill();
      };
    }

    // Morph smoothly from previous text -> new text
    const maxLen = Math.max(prev.length, str.length);
    const obj = { p: 0 };
    const tween = gsap.to(obj, {
      p: 1,
      duration,
      ease: "power2.out",
      onUpdate: () => {
        const revealed = Math.floor(obj.p * str.length);
        const keepOld = Math.max(0, Math.floor((1 - obj.p) * prev.length) - revealed);
        const head = str.slice(0, revealed);
        const tail = keepOld > 0 ? prev.slice(prev.length - keepOld, Math.min(prev.length, prev.length - keepOld + Math.max(0, maxLen - revealed))) : "";
        el.textContent = head + tail.slice(0, Math.max(0, str.length - revealed));
      },
      onComplete: () => {
        el.textContent = str;
      },
    });
    return () => {
      tween.kill();
    };
  }, [text, triggerKey, duration]);

  return <span ref={ref} className={className}>{text}</span>;
}

/**
 * GSAP animated currency price counter — counts smoothly from previous price (up or down).
 */
export function AnimatedPrice({
  value,
  currency = "INR",
  fallback = "—",
  className = "",
}: {
  value: number | string | null | undefined;
  currency?: string;
  fallback?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const prevValRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const target = Number(value);
    if (!Number.isFinite(target)) {
      prevValRef.current = null;
      el.textContent = fallback;
      return undefined;
    }
    const format = (num: number) => {
      try {
        return new Intl.NumberFormat("en-US", {
          style: "currency",
          currency,
          maximumFractionDigits: target % 1 === 0 ? 0 : 2,
        }).format(num);
      } catch {
        return `${currency} ${num.toFixed(2)}`;
      }
    };

    const startVal = prevValRef.current !== null && Number.isFinite(prevValRef.current)
      ? prevValRef.current
      : 0;
    prevValRef.current = target;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = format(target);
      return undefined;
    }
    const obj = { val: startVal };
    const tween = gsap.to(obj, {
      val: target,
      duration: 0.65,
      ease: "power3.out",
      onUpdate: () => {
        el.textContent = format(obj.val);
      },
    });
    return () => {
      tween.kill();
    };
  }, [value, currency, fallback]);

  return <span ref={ref} className={`font-mono-num ${className}`}>{fallback}</span>;
}

/**
 * Conditional Language Switch: hidden in English, appears in Header ONLY once Hindi is unlocked.
 * Clicking switches back to English and removes the switch from the header.
 */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { lang, switchToEnglish } = useLanguage();
  if (lang !== "hi") return null;

  return (
    <BlindsButton
      type="button"
      variant="volt"
      onClick={switchToEnglish}
      aria-label="Switch back to English"
      title="Switch back to English"
      className={`rounded-xl px-3 py-2 font-mono-num text-xs font-bold uppercase tracking-wider ${className}`}
    >
      हिं → EN
    </BlindsButton>
  );
}

/**
 * Gaming Focus-Blinds Theme Button (uses BlindsButton shutter hover + fullscreen shockwave).
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <BlindsButton
      type="button"
      variant="ghost"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      className={`rounded-xl px-3.5 py-2 text-xs font-bold uppercase tracking-wider ${className}`}
    >
      <span className="inline-flex h-3.5 w-3.5 items-center justify-center" aria-hidden="true">
        {theme === "dark" ? "☀" : "☾"}
      </span>
      <span className="hidden sm:inline">{theme === "dark" ? "Light" : "Dark"}</span>
    </BlindsButton>
  );
}

import { useLayoutEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import gsap from "gsap";
import GamePulseLogo from "./GamePulseLogo";
import { navItems } from "./navItems";
import { useLanguage } from "../context/LanguageContext";

export default function Sidebar() {
  const navRef = useRef<HTMLElement | null>(null);
  const { t, lang, registerLogoTap } = useLanguage();
  const labelMap: Record<string, string | undefined> = {
    "/dashboard": t.sidebarOverview,
    "/my-games": t.sidebarMyGames,
    "/price-history": t.sidebarPriceHistory,
    "/alert-activity": t.sidebarAlertActivity,
    "/settings": t.sidebarSettings,
  };

  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const ctx = gsap.context(() => {
      gsap.from("[data-nav-item]", {
        x: -16,
        autoAlpha: 0,
        duration: 0.42,
        stagger: 0.055,
        ease: "power3.out",
        clearProps: "transform,opacity,visibility",
      });
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <aside className="hidden w-68 shrink-0 border-r border-[var(--gp-border)] bg-[var(--gp-glass)] p-5 backdrop-blur-xl lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
      <NavLink to="/" end onClick={registerLogoTap} className="mb-9 flex items-center gap-3" title="Back to Landing Page">
        <GamePulseLogo size={42} />
      </NavLink>

      <div className="mb-3 flex items-center justify-between px-3">
        <p className="font-mono-num text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--gp-muted)]">
          {lang === "hi" ? "रडार वर्कस्पेस" : "RADAR WORKSPACE"}
        </p>
        <span className="font-mono-num text-[10px] font-bold text-[var(--gp-accent)]">v2.0</span>
      </div>

      <nav ref={navRef} className="space-y-1.5" aria-label="Main navigation">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end
            data-nav-item
            className={({ isActive }) =>
              `group relative flex items-center gap-3 overflow-hidden rounded-xl px-3.5 py-3 text-sm transition-all duration-200 ${
                isActive
                  ? "border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] font-bold text-[var(--gp-accent)] shadow-[0_0_24px_var(--gp-accent-soft)]"
                  : "border border-transparent text-[var(--gp-muted)] hover:translate-x-1 hover:bg-[var(--gp-surface-2)] hover:text-[var(--gp-text)]"
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-[var(--gp-accent)] shadow-[0_0_12px_var(--gp-accent)]"
                  />
                )}
                <span className="text-lg transition-transform duration-200 group-hover:scale-110" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="truncate">{labelMap[item.to] || item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto rounded-2xl border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] p-4">
        <div className="mb-2 flex items-center gap-2">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--gp-accent-2)] shadow-[0_0_10px_var(--gp-accent-2)]" />
          <span className="font-mono-num text-xs font-bold uppercase tracking-wider text-[var(--gp-accent)]">
            {t.radarActiveTitle}
          </span>
        </div>
        <p className="text-xs leading-5 text-[var(--gp-muted)]">
          {t.radarActiveDesc}
        </p>
      </div>
    </aside>
  );
}

import { useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useOutletContext } from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import gsap from "gsap";
import { supabase } from "../lib/supabase";
import { navItems } from "../components/navItems";
import GamePulseLogo from "../components/GamePulseLogo";
import CyberBackdrop from "../components/CyberBackdrop";
import { BlindsButton, LanguageSwitch, ThemeToggle } from "../components/MotionPrimitives";
import { useLanguage } from "../context/LanguageContext";

interface OutletCtx {
  session: Session;
}

export default function DashboardLayout() {
  const { session } = useOutletContext<OutletCtx>();
  const { t, lang, registerLogoTap } = useLanguage();
  const location = useLocation();
  const routeContentRef = useRef<HTMLDivElement | null>(null);
  const dashboardRef = useRef<HTMLDivElement | null>(null);
  const navRailRef = useRef<HTMLElement | null>(null);
  const navPillRef = useRef<HTMLSpanElement | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  const pageNames: Record<string, string | undefined> = {
    "/dashboard": t.sidebarOverview,
    "/my-games": t.sidebarMyGames,
    "/price-history": t.sidebarPriceHistory,
    "/alert-activity": t.sidebarAlertActivity,
    "/community": lang === "hi" ? "कम्युनिटी" : "Community",
    "/settings": t.sidebarSettings,
  };

  useLayoutEffect(() => {
    const rail = navRailRef.current;
    const pill = navPillRef.current;
    if (!rail || !pill) return undefined;

    const syncPill = (instant = false) => {
      const activeLink = rail.querySelector<HTMLAnchorElement>("a[aria-current='page']");
      if (!activeLink) return;
      if (instant || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        gsap.set(pill, { x: activeLink.offsetLeft, width: activeLink.offsetWidth });
        return;
      }
      gsap.to(pill, {
        x: activeLink.offsetLeft,
        width: activeLink.offsetWidth,
        duration: 0.4,
        ease: "back.out(1.6)",
      });
    };

    syncPill(false);
    const onResize = () => syncPill(true);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [location.pathname, lang]);

  useLayoutEffect(() => {
    const content = routeContentRef.current;
    if (!content) return undefined;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(content, { clearProps: "opacity,transform,visibility" });
      return undefined;
    }

    const context = gsap.context(() => {
      gsap.fromTo(
        content,
        { autoAlpha: 0, y: 20, scale: 0.992 },
        {
          autoAlpha: 1,
          y: 0,
          scale: 1,
          duration: 0.45,
          ease: "power3.out",
          clearProps: "opacity,transform,visibility",
        },
      );
    }, content);

    return () => context.revert();
  }, [location.pathname]);

  async function handleSignOut() {
    if (signingOut) return;
    setSignOutError("");
    setSigningOut(true);
    if (
      dashboardRef.current &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      await gsap.to(dashboardRef.current, {
        autoAlpha: 0,
        y: 10,
        duration: 0.25,
        ease: "power2.in",
      });
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      setSignOutError(error.message);
      setSigningOut(false);
      if (dashboardRef.current) {
        gsap.set(dashboardRef.current, {
          clearProps: "opacity,visibility,transform",
        });
      }
    }
  }

  return (
    <div
      ref={dashboardRef}
      className="relative min-h-screen overflow-x-clip bg-[var(--gp-bg)] text-[var(--gp-text)]"
    >
      <CyberBackdrop />

      <div className="relative z-10 flex min-h-screen flex-col">
        {signOutError && (
          <p
            role="alert"
            className="border-b border-red-400/20 bg-red-400/[0.07] px-5 py-3 text-sm text-red-300 sm:px-8"
          >
            {signOutError}
          </p>
        )}

        {/* FLOATING FULL-WIDTH ESPORTS COMMAND DOCK */}
        <header className="sticky top-0 z-40 border-b border-[var(--gp-border)] bg-[var(--gp-glass)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1520px] items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-8 sm:py-3.5">
            <Link
              to="/"
              onClick={registerLogoTap}
              className="flex shrink-0 items-center gap-3"
              title="Back to Landing Page"
            >
              <GamePulseLogo size={38} />
            </Link>

            <nav
              ref={navRailRef}
              aria-label="Dashboard navigation"
              className="relative hidden items-center gap-0.5 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-1 lg:flex xl:gap-1 xl:p-1.5"
            >
              <span
                ref={navPillRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-1 left-0 rounded-xl border border-[var(--gp-accent-border)] bg-[var(--gp-accent-soft)] shadow-[0_0_18px_var(--gp-accent-soft)] xl:inset-y-1.5"
              />
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end
                  className={({ isActive }) =>
                    `relative z-10 flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 font-mono-num text-[11px] font-bold uppercase tracking-wider transition-colors xl:gap-2 xl:px-3.5 xl:py-2 xl:text-xs ${
                      isActive ? "text-[var(--gp-accent)]" : "text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                    }`
                  }
                >
                  <span aria-hidden="true">{item.icon}</span>
                  {pageNames[item.to] || item.label}
                </NavLink>
              ))}
            </nav>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
              <LanguageSwitch />
              <ThemeToggle />
              <span className="hidden max-w-44 truncate rounded-xl border border-[var(--gp-border)] bg-[var(--gp-surface-2)] px-3 py-1.5 font-mono-num text-xs text-[var(--gp-muted)] 2xl:block">
                {session.user.email}
              </span>
              <BlindsButton
                type="button"
                variant="ghost"
                onClick={handleSignOut}
                disabled={signingOut}
                className="shrink-0 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider disabled:opacity-50 sm:px-3.5 sm:py-2 sm:text-xs"
              >
                {signingOut ? (lang === "hi" ? "बंद…" : "…") : t.signOut}
              </BlindsButton>
            </div>
          </div>
        </header>

        <main id="overview" className="flex-1 pb-24 lg:pb-10">
          <div ref={routeContentRef}>
            <Outlet context={{ session }} />
          </div>
        </main>

        {/* MOBILE BOTTOM DOCK */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-[var(--gp-border)] bg-[var(--gp-glass)] px-1 py-2 backdrop-blur-xl lg:hidden"
        >
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              className={({ isActive }) =>
                `flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-1 text-[10px] font-semibold transition-colors ${
                  isActive ? "text-[var(--gp-accent)]" : "text-[var(--gp-muted)]"
                }`
              }
            >
              <span aria-hidden="true">{item.icon}</span>
              <span className="max-w-full truncate whitespace-nowrap">{pageNames[item.to] || item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}

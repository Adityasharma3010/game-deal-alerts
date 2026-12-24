import { useEffect, useRef } from "react";
import gsap from "gsap";

type CursorMode = "default" | "button" | "text";

/**
 * Multi-mode AAA Gaming Pointer (zero trailing square):
 * 1. Default: pixel-accurate mecha arrow pointer (tip at 0,0)
 * 2. Buttons / links / interactive pods: Tactical Target-Lock Crosshair
 * 3. Text / inputs: Custom Gaming Typewriter I-Beam
 */
export default function GamingCursor() {
  const arrowRef = useRef<SVGSVGElement | null>(null);
  const lockRef = useRef<SVGSVGElement | null>(null);
  const ibeamRef = useRef<SVGSVGElement | null>(null);
  const pulseRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!finePointer || reduced) return undefined;

    const arrow = arrowRef.current;
    const lock = lockRef.current;
    const ibeam = ibeamRef.current;
    const pulse = pulseRef.current;
    if (!arrow || !lock || !ibeam || !pulse) return undefined;

    document.documentElement.classList.add("gp-cursor-enabled");

    gsap.set(arrow, { xPercent: 0, yPercent: 0, autoAlpha: 0 });
    gsap.set([lock, ibeam, pulse], { xPercent: -50, yPercent: -50, autoAlpha: 0 });

    const setX = [arrow, lock, ibeam].map((el) => gsap.quickSetter(el, "x", "px"));
    const setY = [arrow, lock, ibeam].map((el) => gsap.quickSetter(el, "y", "px"));

    let visible = false;
    let mode: CursorMode = "default";

    const resolveMode = (target: EventTarget | null): CursorMode => {
      if (!(target instanceof Element)) return "default";
      if (target.closest("input, textarea, [contenteditable='true']")) return "text";
      if (target.closest("a, button, [role='button'], [role='tab'], select, label, .gp-blinds-btn")) return "button";
      if (target.closest("p, h1, h2, h3, h4, td, th")) return "text";
      return "default";
    };

    const applyMode = (nextMode: CursorMode) => {
      if (mode === nextMode && visible) return;
      mode = nextMode;
      gsap.to(arrow, {
        autoAlpha: nextMode === "default" ? 1 : 0,
        scale: nextMode === "default" ? 1 : 0.7,
        duration: 0.14,
        ease: "power2.out",
        overwrite: "auto",
      });
      gsap.to(lock, {
        autoAlpha: nextMode === "button" ? 1 : 0,
        scale: nextMode === "button" ? 1 : 0.65,
        rotation: nextMode === "button" ? 0 : -45,
        duration: 0.18,
        ease: "back.out(2)",
        overwrite: "auto",
      });
      gsap.to(ibeam, {
        autoAlpha: nextMode === "text" ? 1 : 0,
        scaleY: nextMode === "text" ? 1 : 0.5,
        duration: 0.15,
        ease: "power2.out",
        overwrite: "auto",
      });
    };

    const onMove = (e: PointerEvent) => {
      if (!visible) visible = true;
      for (const fx of setX) fx(e.clientX);
      for (const fy of setY) fy(e.clientY);
      applyMode(resolveMode(e.target));
    };

    const onOver = (e: PointerEvent) => {
      applyMode(resolveMode(e.target));
    };

    const onDown = (e: PointerEvent) => {
      gsap.set(pulse, { x: e.clientX, y: e.clientY, scale: 0.2, autoAlpha: 0.9 });
      gsap.to(pulse, { scale: 2.1, autoAlpha: 0, duration: 0.34, ease: "power2.out" });
      const activeEl = mode === "button" ? lock : mode === "text" ? ibeam : arrow;
      gsap.fromTo(activeEl, { scale: 0.8 }, { scale: 1, duration: 0.2, ease: "back.out(2.4)" });
    };

    const onLeave = () => {
      visible = false;
      gsap.to([arrow, lock, ibeam], { autoAlpha: 0, duration: 0.12 });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerover", onOver, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("mouseleave", onLeave);

    return () => {
      document.documentElement.classList.remove("gp-cursor-enabled");
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerover", onOver);
      window.removeEventListener("pointerdown", onDown);
      document.removeEventListener("mouseleave", onLeave);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-[10000] hidden md:block" aria-hidden="true">
      {/* Click Neon Ring */}
      <div
        ref={pulseRef}
        className="fixed left-0 top-0 h-7 w-7 rounded-full border-2 border-[var(--gp-accent-2)]"
      />

      {/* Mode 1: Default Precision Gaming Arrow */}
      <svg
        ref={arrowRef}
        viewBox="0 0 24 24"
        style={{ transformOrigin: "0 0" }}
        className="fixed left-0 top-0 h-6 w-6 drop-shadow-[0_2px_10px_rgba(0,240,255,0.55)]"
      >
        <path
          d="M0 0 L7 21 L10.5 13 L19 9.5 Z"
          fill="#070812"
          stroke="var(--gp-accent)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M2.2 2.2 L7.2 16.2 L9.5 11.2 L14.5 9 Z"
          fill="var(--gp-accent-2)"
        />
      </svg>

      {/* Mode 2: Button / Link Tactical Target-Lock Crosshair (high-contrast dark casing + neon core) */}
      <svg
        ref={lockRef}
        viewBox="0 0 32 32"
        className="fixed left-0 top-0 h-8 w-8 drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
      >
        <circle cx="16" cy="16" r="11" fill="rgba(7,8,18,0.22)" />
        <path d="M4 10 V4 H10 M22 4 H28 V10 M28 22 V28 H22 M10 28 H4 V22" fill="none" stroke="#070812" strokeWidth="4.5" strokeLinecap="round" />
        <line x1="16" y1="7" x2="16" y2="11" stroke="#070812" strokeWidth="3.8" strokeLinecap="round" />
        <line x1="16" y1="21" x2="16" y2="25" stroke="#070812" strokeWidth="3.8" strokeLinecap="round" />
        <line x1="7" y1="16" x2="11" y2="16" stroke="#070812" strokeWidth="3.8" strokeLinecap="round" />
        <line x1="21" y1="16" x2="25" y2="16" stroke="#070812" strokeWidth="3.8" strokeLinecap="round" />
        <circle cx="16" cy="16" r="4.6" fill="#070812" />

        <path d="M4 10 V4 H10 M22 4 H28 V10 M28 22 V28 H22 M10 28 H4 V22" fill="none" stroke="var(--gp-accent-2)" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="16" cy="16" r="2.6" fill="var(--gp-accent)" />
        <line x1="16" y1="7" x2="16" y2="11" stroke="var(--gp-accent)" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="16" y1="21" x2="16" y2="25" stroke="var(--gp-accent)" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="7" y1="16" x2="11" y2="16" stroke="var(--gp-accent)" strokeWidth="1.8" strokeLinecap="round" />
        <line x1="21" y1="16" x2="25" y2="16" stroke="var(--gp-accent)" strokeWidth="1.8" strokeLinecap="round" />
      </svg>

      {/* Mode 3: Custom Gaming Typewriter I-Beam */}
      <svg
        ref={ibeamRef}
        viewBox="0 0 20 28"
        className="fixed left-0 top-0 h-7 w-5 drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]"
      >
        <path
          d="M4 3 H16 M10 3 V25 M4 25 H16"
          fill="none"
          stroke="#070812"
          strokeWidth="4.4"
          strokeLinecap="round"
        />
        <path
          d="M4 3 H16 M10 3 V25 M4 25 H16"
          fill="none"
          stroke="var(--gp-accent)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <rect x="8.5" y="12" width="3" height="4" rx="1" fill="var(--gp-accent-2)" />
      </svg>
    </div>
  );
}

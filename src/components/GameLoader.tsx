import { useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import GamePulseLogo from "./GamePulseLogo";

interface GameLoaderProps {
  onComplete?: () => void;
}

/**
 * Full-GSAP gaming radar preloader with self-drawing SVG pulse, HUD bracket lock-in,
 * and percentage counter. Dismisses cleanly once the initial entrance completes.
 */
export default function GameLoader({ onComplete }: GameLoaderProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const pctRef = useRef<HTMLSpanElement | null>(null);
  const [done, setDone] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || done) return undefined;

    const ctx = gsap.context(() => {
      const counter = { val: 0 };
      const ring = root.querySelector<SVGGeometryElement>(".gl-ring");
      const pulse = root.querySelector<SVGGeometryElement>(".gl-pulse");

      if (ring) {
        const rLen = ring.getTotalLength();
        gsap.set(ring, { strokeDasharray: rLen, strokeDashoffset: rLen });
      }
      if (pulse) {
        const pLen = pulse.getTotalLength();
        gsap.set(pulse, { strokeDasharray: pLen, strokeDashoffset: pLen });
      }

      const tl = gsap.timeline({
        onComplete: () => {
          setDone(true);
          onComplete?.();
        },
      });

      tl.to(counter, {
        val: 100,
        duration: 0.75,
        ease: "power2.inOut",
        onUpdate: () => {
          if (pctRef.current) {
            pctRef.current.textContent = `${String(Math.round(counter.val)).padStart(3, "0")}%`;
          }
        },
      }, 0)
        .to(ring, { strokeDashoffset: 0, duration: 0.7, ease: "power3.inOut" }, 0)
        .to(pulse, { strokeDashoffset: 0, duration: 0.55, ease: "power2.out" }, 0.2)
        .from(".gl-bracket", { scale: 1.35, autoAlpha: 0, duration: 0.4, stagger: 0.05, ease: "back.out(2)" }, 0.05)
        .to(".gl-core", { scale: 0.92, autoAlpha: 0, duration: 0.25, ease: "power2.in" }, 0.8)
        .to(".gl-shutter-top", { yPercent: -100, duration: 0.48, ease: "power4.inOut" }, 0.85)
        .to(".gl-shutter-bot", { yPercent: 100, duration: 0.48, ease: "power4.inOut" }, 0.85);
    }, root);

    return () => ctx.revert();
  }, [done, onComplete]);

  if (done) return null;

  return (
    <div ref={rootRef} className="fixed inset-0 z-[9998] pointer-events-none select-none overflow-hidden" aria-hidden="true">
      <div className="gl-shutter-top absolute inset-x-0 top-0 h-1/2 bg-[#06080e] border-b border-emerald-400/20" />
      <div className="gl-shutter-bot absolute inset-x-0 bottom-0 h-1/2 bg-[#06080e] border-t border-emerald-400/20" />
      <div className="gl-core absolute inset-0 flex flex-col items-center justify-center gap-5">
        <div className="relative flex h-28 w-28 items-center justify-center">
          <span className="gl-bracket absolute left-0 top-0 h-4 w-4 border-l-2 border-t-2 border-emerald-400" />
          <span className="gl-bracket absolute right-0 top-0 h-4 w-4 border-r-2 border-t-2 border-emerald-400" />
          <span className="gl-bracket absolute bottom-0 left-0 h-4 w-4 border-b-2 border-l-2 border-emerald-400" />
          <span className="gl-bracket absolute bottom-0 right-0 h-4 w-4 border-b-2 border-r-2 border-emerald-400" />
          <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
            <circle className="gl-ring" cx="50" cy="50" r="40" fill="none" stroke="#00e5a3" strokeWidth="2.5" strokeLinecap="round" />
            <path className="gl-pulse" d="M18 52 H34 L42 36 L52 64 L60 46 H82" fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <GamePulseLogo size={34} showWordmark={false} />
        </div>
        <div className="flex items-center gap-3 font-mono-num text-xs tracking-[0.25em] text-emerald-300">
          <span>INITIALIZING RADAR</span>
          <span ref={pctRef} className="font-bold text-white">000%</span>
        </div>
      </div>
    </div>
  );
}

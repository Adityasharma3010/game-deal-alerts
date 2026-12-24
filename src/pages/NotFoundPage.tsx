import { useLayoutEffect, useRef } from "react";
import type { Session } from "@supabase/supabase-js";
import gsap from "gsap";
import CyberBackdrop from "../components/CyberBackdrop";
import GamePulseLogo from "../components/GamePulseLogo";
import { BlindsButton, TiltCard } from "../components/MotionPrimitives";
import { useLanguage } from "../context/LanguageContext";

interface NotFoundPageProps {
  session?: Session | null;
}

export default function NotFoundPage({ session = null }: NotFoundPageProps) {
  const { lang } = useLanguage();
  const rootRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const ctx = gsap.context(() => {
      gsap.to(".nf-reticle", {
        rotation: 360,
        transformOrigin: "50% 50%",
        duration: 9,
        repeat: -1,
        ease: "none",
      });
      gsap.from(".nf-stagger", {
        y: 26,
        rotateX: -14,
        autoAlpha: 0,
        duration: 0.6,
        stagger: 0.08,
        ease: "power4.out",
        clearProps: "transform,opacity,visibility",
      });
    }, el);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={rootRef} className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[var(--gp-bg)] px-5 py-12 text-[var(--gp-text)]">
      <CyberBackdrop />
      <div className="relative z-10 w-full max-w-2xl">
        <div className="nf-stagger mb-8 flex justify-center">
          <GamePulseLogo size={42} />
        </div>

        <TiltCard
          maxTilt={4}
          style={{ clipPath: "polygon(0 0, calc(100% - 28px) 0, 100% 28px, 100% 100%, 0 100%)" }}
          className="nf-stagger relative overflow-hidden rounded-3xl border border-[var(--gp-border-strong)] bg-[var(--gp-surface)] p-8 text-center sm:p-12"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[var(--gp-accent-3)] via-[var(--gp-accent)] to-[var(--gp-accent-2)]"
          />

          <div className="mx-auto mb-5 flex h-24 w-24 items-center justify-center">
            <svg viewBox="0 0 96 96" className="h-24 w-24" aria-hidden="true">
              <circle cx="48" cy="48" r="42" fill="none" stroke="var(--gp-border-strong)" strokeWidth="1.5" strokeDasharray="8 6" />
              <g className="nf-reticle">
                <circle cx="48" cy="48" r="30" fill="none" stroke="var(--gp-accent)" strokeWidth="2" strokeDasharray="16 10" />
                <circle cx="48" cy="18" r="4" fill="var(--gp-accent-3)" />
              </g>
              <text x="48" y="54" textAnchor="middle" fill="var(--gp-text)" fontSize="18" fontWeight="700" className="font-mono-num">
                404
              </text>
            </svg>
          </div>

          <p className="font-mono-num text-xs font-bold uppercase tracking-[0.24em] text-[var(--gp-accent-3)]">
            {lang === "hi" ? "सिग्नल खो गया // सेक्टर 404" : "SIGNAL LOST // SECTOR 404"}
          </p>
          <h1 className="font-display mt-3 text-3xl font-bold tracking-tight sm:text-5xl">
            {lang === "hi" ? "यह मिशन मैप पर नहीं है।" : "Target coordinates not found."}
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[var(--gp-muted)]">
            {lang === "hi"
              ? "आप जिस पेज को खोज रहे हैं वह रडार ग्रिड से हटा दिया गया है या अमान्य है।"
              : "The sector you tried to warp to doesn't exist on the GamePulse radar grid."}
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <BlindsButton
              to="/"
              variant="primary"
              className="rounded-xl px-6 py-3 text-xs font-bold uppercase tracking-wider"
            >
              {lang === "hi" ? "होम रडार पर जाएं" : "Return to Base"}
            </BlindsButton>
            {session && (
              <BlindsButton
                to="/dashboard"
                variant="ghost"
                className="rounded-xl px-6 py-3 text-xs font-bold uppercase tracking-wider"
              >
                {lang === "hi" ? "डैशबोर्ड खोलें" : "Open Dashboard"}
              </BlindsButton>
            )}
          </div>
        </TiltCard>
      </div>
    </div>
  );
}

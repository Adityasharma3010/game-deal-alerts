import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useTheme } from "../context/ThemeContext";

gsap.registerPlugin(ScrollTrigger);

/**
 * Custom GamePulse background: bespoke generated esports deal-radar artwork
 * layered with subtle GSAP mouse/scroll parallax, neon horizon laser, and theme-aware tinting.
 */
export default function CyberBackdrop() {
  const { theme } = useTheme();
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".gp-bg-laser",
        { yPercent: -10, opacity: 0 },
        {
          yPercent: 110,
          duration: 7,
          repeat: -1,
          ease: "none",
          keyframes: [
            { yPercent: -10, opacity: 0, duration: 0 },
            { yPercent: 18, opacity: 0.4, duration: 1.2 },
            { yPercent: 88, opacity: 0.35, duration: 4.6 },
            { yPercent: 110, opacity: 0, duration: 1.2 },
          ],
        },
      );

      gsap.to(".gp-bg-art", {
        scale: 1.09,
        ease: "none",
        scrollTrigger: {
          trigger: document.body,
          start: "top top",
          end: "bottom bottom",
          scrub: 0.8,
        },
      });

      const xTo = gsap.quickTo(".gp-bg-camera", "x", { duration: 0.85, ease: "power3.out" });
      const yTo = gsap.quickTo(".gp-bg-camera", "y", { duration: 0.85, ease: "power3.out" });

      const onMove = (e: PointerEvent) => {
        const nx = (e.clientX / window.innerWidth - 0.5) * -26;
        const ny = (e.clientY / window.innerHeight - 0.5) * -20;
        xTo(nx);
        yTo(ny);
      };
      window.addEventListener("pointermove", onMove, { passive: true });
      return () => window.removeEventListener("pointermove", onMove);
    }, wrap);

    return () => ctx.revert();
  }, []);

  const isLight = theme === "light";

  return (
    <div ref={wrapRef} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="gp-bg-camera absolute -inset-10">
        <img
          src="/gp-arena-bg.jpg"
          alt=""
          className="gp-bg-art h-full w-full scale-105 object-cover object-center transition-opacity duration-500"
          style={{
            opacity: isLight ? 0.24 : 0.65,
            filter: isLight ? "invert(1) hue-rotate(190deg) saturate(1.25)" : "saturate(1.15) contrast(1.06)",
          }}
        />
        {/* Subtle vignette overlay so custom gaming artwork shines while HUD text stays crisp */}
        <div
          className="absolute inset-0"
          style={{
            background: isLight
              ? "radial-gradient(circle at 50% 35%, rgba(238,242,248,0.45) 0%, rgba(238,242,248,0.86) 85%)"
              : "radial-gradient(circle at 50% 35%, rgba(7,6,13,0.26) 0%, rgba(7,6,13,0.78) 88%)",
          }}
        />
      </div>

      {/* Horizontal Cyber Laser Scanline */}
      <div
        className="gp-bg-laser absolute inset-x-0 top-0 h-[2px]"
        style={{
          background: "linear-gradient(90deg, transparent, var(--gp-accent), var(--gp-accent-2), transparent)",
          boxShadow: "0 0 20px var(--gp-accent)",
        }}
      />
    </div>
  );
}

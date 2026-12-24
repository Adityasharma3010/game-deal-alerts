import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import gsap from "gsap";
import { TRANSLATIONS, type LanguageCode, type TranslationDict } from "../i18n/translations";

interface LanguageContextValue {
  lang: LanguageCode;
  t: TranslationDict;
  switchToEnglish: () => void;
  registerLogoTap: () => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "en",
  t: TRANSLATIONS.en,
  switchToEnglish: () => {},
  registerLogoTap: () => {},
});

const SECRET_WORDS = ["namaste", "hindi"];
const GLYPHS_HI = "अआइकखगघचजटडणतदनपफबभमयरलवशसह01∆";
const GLYPHS_EN = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#/";

function runLiveDomDecode(nextLang: LanguageCode): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const root = document.getElementById("root");
  if (!root) return;

  const glyphs = nextLang === "hi" ? GLYPHS_HI : GLYPHS_EN;
  const maxY = window.innerHeight * 1.15;
  const candidates = root.querySelectorAll(
    "h1, h2, h3, h4, p, a, button, span, th, td, label, strong",
  );

  const targets: Array<{ el: Element; target: string; top: number }> = [];
  for (const el of candidates) {
    if (el.closest("[data-no-lang-decode]")) continue;
    if (el.childNodes.length !== 1 || el.firstChild?.nodeType !== Node.TEXT_NODE) continue;
    const text = el.textContent;
    if (!text || !text.trim() || text.trim().length < 2) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    if (rect.bottom < -40 || rect.top > maxY) continue;
    targets.push({ el, target: text, top: Math.max(0, rect.top) });
  }

  targets.slice(0, 90).forEach(({ el, target, top }) => {
    gsap.killTweensOf(el);
    const delay = Math.min(0.45, (top / Math.max(1, window.innerHeight)) * 0.42);
    const state = { p: 0 };
    const len = target.length;

    gsap.to(state, {
      p: 1,
      duration: 0.55,
      delay,
      ease: "power2.out",
      onUpdate: () => {
        const revealed = Math.floor(state.p * len);
        let out = target.slice(0, revealed);
        const scrambleEnd = Math.min(len, revealed + 4);
        for (let i = revealed; i < scrambleEnd; i += 1) {
          const ch = target[i];
          if (ch === " " || ch === "\n") {
            out += ch;
          } else {
            out += glyphs[Math.floor(Math.random() * glyphs.length)];
          }
        }
        el.textContent = out;
      },
      onComplete: () => {
        el.textContent = target;
      },
    });
  });
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<LanguageCode>("en");
  const [toastText, setToastText] = useState("");
  const toastRef = useRef<HTMLDivElement | null>(null);
  const scanRef = useRef<HTMLDivElement | null>(null);
  const typedBufferRef = useRef("");
  const logoTapRef = useRef<{ count: number; timer: ReturnType<typeof setTimeout> | null }>({
    count: 0,
    timer: null,
  });

  const playLanguageTransition = useCallback((message: string, nextLang: LanguageCode) => {
    setToastText(message);
    const el = toastRef.current;
    const scan = scanRef.current;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setLang(nextLang);
      return;
    }

    if (scan) {
      gsap.killTweensOf(scan);
      gsap.set(scan, { display: "block", top: 0, y: 0, opacity: 0.95 });
      gsap.to(scan, {
        y: window.innerHeight,
        opacity: 0,
        duration: 0.9,
        ease: "power2.inOut",
        onComplete: () => gsap.set(scan, { display: "none" }),
      });
    }

    gsap.delayedCall(0.12, () => {
      flushSync(() => {
        setLang(nextLang);
      });
      requestAnimationFrame(() => {
        runLiveDomDecode(nextLang);
      });
    });

    if (!el) return;
    const textEl = el.querySelector(".gp-lang-toast-msg");
    gsap.killTweensOf([el, textEl]);
    gsap.set(el, { display: "flex", y: 18, autoAlpha: 0 });
    if (textEl) textEl.textContent = "";

    const obj = { len: 0 };
    const tl = gsap.timeline();
    tl.to(el, { y: 0, autoAlpha: 1, duration: 0.25, ease: "power3.out" })
      .to(obj, {
        len: message.length,
        duration: 0.55,
        ease: "none",
        onUpdate: () => {
          if (textEl) textEl.textContent = message.slice(0, Math.round(obj.len));
        },
      })
      .to(el, {
        y: 12,
        autoAlpha: 0,
        duration: 0.3,
        delay: 1.9,
        ease: "power2.in",
        onComplete: () => gsap.set(el, { display: "none" }),
      });
  }, []);

  const unlockHindi = useCallback(() => {
    if (lang === "hi") return;
    playLanguageTransition("DECODING // हिन्दी भाषा सक्रिय (HINDI UNLOCKED)", "hi");
  }, [lang, playLanguageTransition]);

  const switchToEnglish = useCallback(() => {
    playLanguageTransition("SYSTEM // ENGLISH MODE RESTORED", "en");
  }, [playLanguageTransition]);

  const registerLogoTap = useCallback(() => {
    const state = logoTapRef.current;
    state.count += 1;
    if (state.timer) clearTimeout(state.timer);
    if (state.count >= 5) {
      state.count = 0;
      unlockHindi();
      return;
    }
    state.timer = setTimeout(() => {
      state.count = 0;
    }, 1800);
  }, [unlockHindi]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      if (e.key.length !== 1) return;
      typedBufferRef.current = (typedBufferRef.current + e.key.toLowerCase()).slice(-12);
      if (SECRET_WORDS.some((word) => typedBufferRef.current.endsWith(word))) {
        typedBufferRef.current = "";
        unlockHindi();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [unlockHindi]);

  return (
    <LanguageContext.Provider
      value={{
        lang,
        t: TRANSLATIONS[lang] || TRANSLATIONS.en,
        switchToEnglish,
        registerLogoTap,
      }}
    >
      {children}
      <div
        ref={scanRef}
        aria-hidden="true"
        style={{ display: "none" }}
        className="pointer-events-none fixed inset-x-0 top-0 z-[9994] h-2 bg-gradient-to-r from-[var(--gp-accent)] via-[var(--gp-accent-2)] to-[var(--gp-accent-3)] shadow-[0_0_32px_var(--gp-accent)]"
      />
      <div
        ref={toastRef}
        data-no-lang-decode
        style={{ display: "none" }}
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 right-5 z-[9995] items-center gap-2.5 rounded-xl border border-[var(--gp-accent)] bg-[var(--gp-surface)] px-4 py-3 font-mono-num text-xs font-bold text-[var(--gp-accent)] shadow-[0_0_24px_var(--gp-accent-soft)]"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--gp-accent-2)]" />
        <span className="gp-lang-toast-msg">{toastText}</span>
        <span className="animate-pulse">_</span>
      </div>
    </LanguageContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

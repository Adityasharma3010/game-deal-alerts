import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { BlindsButton } from "./MotionPrimitives";

interface GamePaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems: number;
  pageSize: number;
  label?: string;
}

/**
 * Gaming stage-selector pagination with GSAP sliding active indicator
 * and Focus Blinds prev/next triggers.
 */
export default function GamePagination({
  currentPage,
  totalPages,
  onPageChange,
  totalItems,
  pageSize,
  label = "SECTOR",
}: GamePaginationProps) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const rail = railRef.current;
    const pill = pillRef.current;
    if (!rail || !pill) return;
    const activeBtn = rail.querySelector<HTMLButtonElement>(`[data-page="${currentPage}"]`);
    if (!activeBtn) return;

    const x = activeBtn.offsetLeft;
    const width = activeBtn.offsetWidth;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(pill, { x, width });
      return;
    }
    gsap.to(pill, { x, width, duration: 0.35, ease: "back.out(1.6)" });
  }, [currentPage, totalPages]);

  if (totalPages <= 1) return null;

  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, currentPage * pageSize);

  const pages: Array<number | string> = (() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const list: Array<number | string> = [1];
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    if (start > 2) list.push("ellipsis-start");
    for (let p = start; p <= end; p += 1) list.push(p);
    if (end < totalPages - 1) list.push("ellipsis-end");
    list.push(totalPages);
    return list;
  })();

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] px-4 py-3.5 shadow-sm">
      <div className="font-mono-num text-xs text-[var(--gp-muted)]">
        <span className="font-bold text-[var(--gp-accent)]">{label}</span>{" "}
        {String(currentPage).padStart(2, "0")}/{String(totalPages).padStart(2, "0")} ·{" "}
        SHOWING {startItem}–{endItem} OF {totalItems}
      </div>

      <div className="flex items-center gap-2">
        <BlindsButton
          type="button"
          variant="ghost"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          className="rounded-xl px-3 py-1.5 font-mono-num text-xs font-bold disabled:opacity-40"
        >
          ◀ PREV
        </BlindsButton>

        <div ref={railRef} className="relative flex items-center gap-1 rounded-xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] p-1">
          <span
            ref={pillRef}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1 left-0 top-1 rounded-lg bg-[var(--gp-accent)] shadow-[0_0_16px_var(--gp-accent-soft)]"
          />
          {pages.map((p) => (
            typeof p === "string" ? (
              <span key={p} className="relative z-10 px-1.5 font-mono-num text-xs text-[var(--gp-muted)]">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                data-page={p}
                onClick={() => onPageChange(p)}
                aria-current={p === currentPage ? "page" : undefined}
                className={`relative z-10 min-w-[34px] rounded-lg px-2.5 py-1 font-mono-num text-xs font-bold transition-colors ${
                  p === currentPage
                    ? "text-[var(--gp-accent-ink)]"
                    : "text-[var(--gp-muted)] hover:text-[var(--gp-text)]"
                }`}
              >
                {String(p).padStart(2, "0")}
              </button>
            )
          ))}
        </div>

        <BlindsButton
          type="button"
          variant="ghost"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          className="rounded-xl px-3 py-1.5 font-mono-num text-xs font-bold disabled:opacity-40"
        >
          NEXT ▶
        </BlindsButton>
      </div>
    </div>
  );
}

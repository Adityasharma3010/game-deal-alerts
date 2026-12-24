interface HudSkeletonProps {
  variant?: "overview" | "price-history" | "my-games" | "alerts" | "settings" | "live-deals";
  rows?: number;
  cards?: number;
}

/**
 * Layout-matched Instagram-style diagonal shimmer placeholders.
 * Each dashboard page gets a skeleton matching its exact real grid & geometry.
 */
export default function HudSkeleton({ variant = "overview", rows = 4, cards = 0 }: HudSkeletonProps) {
  if (variant === "price-history") {
    return (
      <div className="space-y-6" role="status" aria-label="Loading Price History">
        <div className="rounded-3xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-2">
              <div className="gp-shimmer h-3 w-36 rounded-md" />
              <div className="gp-shimmer h-5 w-64 max-w-full rounded-md" />
            </div>
            <div className="flex gap-2">
              <div className="gp-shimmer h-8 w-24 rounded-xl" />
              <div className="gp-shimmer h-8 w-24 rounded-xl" />
            </div>
          </div>
          <div className="gp-shimmer mt-5 aspect-[1100/280] min-h-[220px] w-full rounded-2xl" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5">
              <div className="gp-shimmer h-3 w-24 rounded-md" />
              <div className="gp-shimmer mt-3 h-7 w-28 rounded-lg" />
            </div>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] px-5 py-4">
              <div className="flex-1 space-y-2">
                <div className="gp-shimmer h-4 w-44 rounded-md" />
                <div className="gp-shimmer h-3 w-28 rounded-md" />
              </div>
              <div className="gp-shimmer h-6 w-20 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === "my-games") {
    return (
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading My Games">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            style={{ clipPath: "polygon(0 0, calc(100% - 22px) 0, 100% 22px, 100% 100%, 0 100%)" }}
            className="flex h-[320px] flex-col justify-between rounded-3xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex gap-2">
                <div className="gp-shimmer h-6 w-20 rounded-lg" />
                <div className="gp-shimmer h-6 w-16 rounded-full" />
              </div>
              <div className="gp-shimmer h-7 w-7 rounded-lg" />
            </div>
            <div className="space-y-2.5 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] p-4">
              <div className="gp-shimmer h-4 w-44 max-w-full rounded-md" />
              <div className="gp-shimmer h-3 w-28 rounded-md" />
              <div className="flex gap-2 pt-1">
                <div className="gp-shimmer h-7 w-24 rounded-lg" />
                <div className="gp-shimmer h-7 w-20 rounded-lg" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (variant === "alerts") {
    return (
      <div className="grid gap-3.5 md:grid-cols-2" role="status" aria-label="Loading Alert Activity">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-5">
            <div className="flex items-start gap-3.5">
              <div className="gp-shimmer h-10 w-10 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2">
                <div className="gp-shimmer h-3 w-36 rounded-md" />
                <div className="gp-shimmer h-4 w-48 max-w-full rounded-md" />
                <div className="gp-shimmer h-3 w-full rounded-md" />
              </div>
            </div>
            <div className="gp-shimmer h-10 w-full rounded-xl" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === "settings") {
    return (
      <div className="max-w-2xl space-y-5" role="status" aria-label="Loading Settings">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-6">
            <div className="gp-shimmer h-5 w-44 rounded-md" />
            <div className="gp-shimmer h-11 w-full rounded-xl" />
            <div className="gp-shimmer h-11 w-full rounded-xl" />
            <div className="gp-shimmer h-10 w-36 rounded-xl" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === "live-deals") {
    return (
      <div className="space-y-3" role="status" aria-label="Loading Live Deals">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-bg-elevated)] px-4 py-3"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <div className="gp-shimmer h-3.5 w-36 max-w-full rounded-md" />
              <div className="gp-shimmer h-2.5 w-24 rounded-md" />
            </div>
            <div className="shrink-0 space-y-1.5 text-right">
              <div className="gp-shimmer ml-auto h-4 w-14 rounded-md" />
              <div className="gp-shimmer ml-auto h-3.5 w-10 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Default: "overview" asymmetric bento + 2-col target strips
  return (
    <div className="space-y-6" role="status" aria-label="Loading Overview">
      {cards > 0 && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-3xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-6 lg:col-span-7">
            <div className="flex items-center gap-4">
              <div className="gp-shimmer h-20 w-20 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2.5">
                <div className="gp-shimmer h-4 w-36 rounded-full" />
                <div className="gp-shimmer h-7 w-48 rounded-md" />
              </div>
            </div>
            <div className="gp-shimmer h-20 w-full rounded-2xl" />
          </div>
          <div className="space-y-3 rounded-3xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-6 lg:col-span-5">
            <div className="gp-shimmer h-5 w-32 rounded-md" />
            <div className="gp-shimmer h-14 w-full rounded-2xl" />
            <div className="gp-shimmer h-14 w-full rounded-2xl" />
          </div>
        </div>
      )}
      {rows > 0 && (
        <div className="grid gap-3.5 md:grid-cols-2">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 rounded-2xl border border-[var(--gp-border)] bg-[var(--gp-surface)] p-4">
              <div className="gp-shimmer h-14 w-24 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2">
                <div className="gp-shimmer h-3 w-24 rounded-md" />
                <div className="gp-shimmer h-4 w-44 max-w-full rounded-md" />
                <div className="gp-shimmer h-3 w-28 rounded-md" />
              </div>
              <div className="gp-shimmer h-7 w-16 shrink-0 rounded-lg" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

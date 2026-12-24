interface GamePulseLogoProps {
  size?: number;
  showWordmark?: boolean;
  variant?: "auto" | "light" | "dark";
  className?: string;
}

/**
 * GamePulse vector logo — Gaming HUD Cyber-Radar emblem.
 */
export default function GamePulseLogo({
  size = 42,
  showWordmark = true,
  variant = "auto",
  className = "",
}: GamePulseLogoProps) {
  const wordColor =
    variant === "light"
      ? "#F8FAFC"
      : variant === "dark"
        ? "#0F172A"
        : "currentColor";

  return (
    <span
      className={`inline-flex items-center gap-3 ${className}`}
      style={{ color: wordColor }}
      role="img"
      aria-label="GamePulse"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient
            id="gamepulse-cyber"
            x1="6"
            y1="6"
            x2="58"
            y2="58"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#00F0FF" />
            <stop offset="0.55" stopColor="#7C3AED" />
            <stop offset="1" stopColor="#B8FF00" />
          </linearGradient>
        </defs>
        <path
          d="M14 2H50L62 14V50L50 62H14L2 50V14L14 2Z"
          fill="#0B0A18"
          stroke="url(#gamepulse-cyber)"
          strokeWidth="2.5"
        />
        <path
          d="M47 18A20 20 0 1 0 52 32"
          stroke="#00F0FF"
          strokeWidth="4.5"
          strokeLinecap="round"
        />
        <path
          d="M13 35H22L28 24L34 41L40 30H51"
          stroke="#B8FF00"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="51" cy="30" r="3.2" fill="#FF3366" />
      </svg>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className="font-display whitespace-nowrap text-[1.08rem] font-bold tracking-[-0.03em]" style={{ color: "var(--gp-text)" }}>
            GAME<span style={{ color: "var(--gp-accent)" }}>PULSE</span>
          </span>
          <span className="font-mono-num mt-1 hidden whitespace-nowrap text-[0.62rem] font-semibold uppercase tracking-[0.18em] min-[440px]:block" style={{ color: "var(--gp-muted)" }}>
            Multi-Store Deal Radar
          </span>
        </span>
      )}
    </span>
  );
}

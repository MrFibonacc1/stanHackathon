const NICHES = ["Comedy", "Food", "Beauty", "Fitness", "Gaming", "Music", "Pets", "Tech", "Finance", "Fashion", "Travel", "Motivation"];
const COLORS = ["var(--sun)", "var(--pink)", "var(--sky)", "var(--mint)", "var(--peach)", "var(--lilac)"];

function Row({ dup }: { dup?: boolean }) {
  return (
    <ul className="flex shrink-0 items-center" data-dup={dup || undefined} aria-hidden={dup || undefined}>
      {NICHES.map((n, i) => (
        <li key={n} className="flex items-center gap-6 pr-6 text-[22px] font-extrabold tracking-[-0.02em] md:text-[28px]">
          <span className="lp-head" style={{ color: COLORS[i % COLORS.length] }}>{n}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden className="text-white/70">
            <path d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6Z" fill="currentColor" />
          </svg>
        </li>
      ))}
    </ul>
  );
}

/** A tilted ink band of the niches we track. */
export function NicheTicker() {
  return (
    <div className="relative z-10 -my-5 rotate-[-1.5deg] border-y-2 border-[var(--ink)] bg-[var(--ink)] py-3.5 shadow-[0_6px_0_var(--hot)]">
      <p className="sr-only">Niches we track: {NICHES.join(", ")}.</p>
      <div className="sc-marquee" aria-hidden>
        <div className="sc-track" style={{ ["--dur" as string]: "40s" }}>
          <Row />
          <Row dup />
        </div>
      </div>
    </div>
  );
}

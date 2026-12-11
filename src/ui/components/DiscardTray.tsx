interface DiscardTrayProps {
  totalDecks: number;
  dealtCards: number;
  compact?: boolean;
  showNumbers?: boolean;
}

/**
 * Visual casino discard tray showing cards dealt so the player can practice
 * real-world half-deck estimation by eye (essential for True Count conversion).
 */
export function DiscardTray({
  totalDecks,
  dealtCards,
  compact = false,
  showNumbers = false,
}: DiscardTrayProps) {
  const totalCards = totalDecks * 52;
  const pctDealt = Math.min(100, Math.max(0, (dealtCards / totalCards) * 100));
  const decksDealt = dealtCards / 52;
  const decksRemaining = (totalCards - dealtCards) / 52;

  // Tick marks for every full deck
  const deckTicks = Array.from({ length: totalDecks - 1 }, (_, i) => ((i + 1) / totalDecks) * 100);

  return (
    <div className={`flex flex-col items-center ${compact ? 'gap-1' : 'gap-2'}`}>
      <span className="text-[10px] uppercase tracking-wider text-emerald-200/70 font-semibold">
        Discard Tray ({totalDecks}D)
      </span>

      <div
        className={`relative rounded-b-lg rounded-t-sm border-2 border-slate-300/35 bg-slate-950/60 overflow-hidden shadow-inner ${
          compact ? 'w-14 h-24' : 'w-24 h-44 sm:w-28 sm:h-52'
        }`}
        title={`Discard tray (${totalDecks}-deck shoe)`}
      >
        {/* Subtle acrylic sheen */}
        <div className="absolute inset-0 bg-gradient-to-r from-white/5 via-transparent to-white/10 pointer-events-none z-20" />

        {/* Full-deck reference tick lines */}
        {deckTicks.map((pct, idx) => (
          <div
            key={idx}
            className="absolute left-0 right-0 border-t border-dashed border-amber-300/35 z-10 pointer-events-none"
            style={{ bottom: `${pct}%` }}
          >
            {!compact && (
              <span className="absolute right-1 -top-3.5 text-[9px] font-mono text-amber-200/60">
                {idx + 1}D
              </span>
            )}
          </div>
        ))}

        {/* Stacked dealt cards fill from bottom */}
        <div
          className="absolute bottom-0 left-0 right-0 transition-all duration-300 ease-out"
          style={{
            height: `${pctDealt}%`,
            backgroundImage:
              'repeating-linear-gradient(to top, #f1f5f9 0px, #f1f5f9 2px, #cbd5e1 2px, #cbd5e1 3px)',
          }}
        >
          {/* Top card edge highlight */}
          {pctDealt > 0 && <div className="w-full h-1 bg-rose-700/90 border-b border-white/80" />}
        </div>
      </div>

      {showNumbers && (
        <div className="text-[11px] font-mono text-emerald-100/80 text-center leading-tight">
          <div>{decksDealt.toFixed(1)}D dealt</div>
          <div className="text-amber-300">{decksRemaining.toFixed(1)}D left</div>
        </div>
      )}
    </div>
  );
}

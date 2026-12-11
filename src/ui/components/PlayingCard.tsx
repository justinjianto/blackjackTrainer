import type { Card, Suit } from '../../engine/types';

const SUIT_META: Record<Suit, { symbol: string; isRed: boolean }> = {
  spades: { symbol: '♠', isRed: false },
  hearts: { symbol: '♥', isRed: true },
  diamonds: { symbol: '♦', isRed: true },
  clubs: { symbol: '♣', isRed: false },
};

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
  highlight?: 'none' | 'cancel' | 'positive' | 'negative';
  overlap?: boolean;
}

const SIZE_CLASSES = {
  sm: 'w-14 h-20 rounded-lg text-sm',
  md: 'w-20 h-28 sm:w-22 sm:h-32 rounded-xl text-base',
  lg: 'w-24 h-36 sm:w-28 sm:h-40 rounded-xl text-lg',
};

export function PlayingCard({
  card,
  faceDown = false,
  size = 'md',
  highlight = 'none',
  overlap = false,
}: PlayingCardProps) {
  const overlapClass = overlap ? '-ml-7 sm:-ml-8' : '';

  if (faceDown || !card) {
    return (
      <div
        className={`animate-card-deal relative select-none shrink-0 border-2 border-slate-200/90 bg-[#1a2b4a] shadow-lg overflow-hidden ${SIZE_CLASSES[size]} ${overlapClass}`}
        aria-label="Face-down card"
      >
        <div
          className="absolute inset-1.5 rounded-md border border-amber-300/50"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, rgba(212,175,55,0.18) 0px, rgba(212,175,55,0.18) 3px, transparent 3px, transparent 8px)',
          }}
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-7 h-7 rounded-full border border-amber-300/60 bg-[#0e1b33]/90 flex items-center justify-center text-amber-300 text-xs font-bold">
            21
          </div>
        </div>
      </div>
    );
  }

  const { symbol, isRed } = SUIT_META[card.suit];
  const colorClass = isRed ? 'text-red-600' : 'text-slate-900';

  const ringClass =
    highlight === 'cancel'
      ? 'ring-2 ring-sky-400 shadow-sky-400/30 opacity-80'
      : highlight === 'positive'
        ? 'ring-2 ring-emerald-400 shadow-emerald-400/30'
        : highlight === 'negative'
          ? 'ring-2 ring-rose-400 shadow-rose-400/30'
          : 'border border-slate-300';

  return (
    <div
      className={`animate-card-deal relative select-none shrink-0 bg-gradient-to-br from-white to-slate-100 shadow-xl flex flex-col justify-between p-1.5 sm:p-2 ${SIZE_CLASSES[size]} ${ringClass} ${overlapClass}`}
      aria-label={`${card.rank} of ${card.suit}`}
    >
      {/* Top-left corner index */}
      <div className={`leading-none font-bold flex flex-col items-center w-fit ${colorClass}`}>
        <span className="tracking-tight">{card.rank}</span>
        <span className="text-[0.85em] -mt-0.5">{symbol}</span>
      </div>

      {/* Center pip */}
      <div
        className={`absolute inset-0 flex items-center justify-center pointer-events-none ${colorClass} ${
          size === 'sm' ? 'text-2xl' : size === 'lg' ? 'text-5xl' : 'text-4xl'
        }`}
      >
        {symbol}
      </div>

      {/* Bottom-right corner index */}
      <div className={`leading-none font-bold flex flex-col items-center w-fit self-end rotate-180 ${colorClass}`}>
        <span className="tracking-tight">{card.rank}</span>
        <span className="text-[0.85em] -mt-0.5">{symbol}</span>
      </div>
    </div>
  );
}

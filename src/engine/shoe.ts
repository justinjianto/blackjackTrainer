import type { Card, DeckCount, Rank, ShoeState, Suit, TrueCountMethod, UpcardKey } from './types';

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export const RANKS: readonly Rank[] = [
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
  'A',
] as const;

export const UPCARD_KEYS: readonly UpcardKey[] = [
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'A',
] as const;

export function getCardValue(rank: Rank): number {
  if (rank === 'A') return 11;
  if (rank === 'J' || rank === 'Q' || rank === 'K') return 10;
  return Number(rank);
}

export function getUpcardKey(rank: Rank): UpcardKey {
  if (rank === 'J' || rank === 'Q' || rank === 'K') return '10';
  return rank;
}

/**
 * Standard Hi-Lo counting tags:
 * 2-6 => +1, 7-9 => 0, 10-A => -1
 */
export function getHiLoValue(rank: Rank): -1 | 0 | 1 {
  if (rank === '2' || rank === '3' || rank === '4' || rank === '5' || rank === '6') return 1;
  if (rank === '7' || rank === '8' || rank === '9') return 0;
  return -1;
}

/**
 * Deterministic PRNG (Mulberry32) for reproducible testing.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit });
    }
  }
  return deck;
}

export function shuffleCards(cards: readonly Card[], rng: () => number = Math.random): Card[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function createShoe(
  decks: DeckCount,
  penetration: number,
  rng: () => number = Math.random
): ShoeState {
  const allCards: Card[] = [];
  for (let d = 0; d < decks; d++) {
    allCards.push(...createDeck());
  }
  const shuffled = shuffleCards(allCards, rng);
  const clampedPen = Math.max(0.5, Math.min(0.9, penetration));
  return {
    cards: shuffled,
    totalCards: shuffled.length,
    dealtCount: 0,
    cutCardAt: Math.floor(shuffled.length * clampedPen),
    runningCount: 0,
    needsReshuffle: false,
  };
}

/**
 * Creates a shoe with an explicit top-of-shoe card order (for deterministic tests).
 */
export function createRiggedShoe(
  orderedCards: readonly Card[],
  totalDecks: DeckCount = 6,
  penetration = 0.75
): ShoeState {
  const filler = createDeck();
  const cards = [...orderedCards];
  while (cards.length < totalDecks * 52) {
    cards.push(filler[cards.length % filler.length]);
  }
  const totalCards = cards.length;
  return {
    cards,
    totalCards,
    dealtCount: 0,
    cutCardAt: Math.floor(totalCards * penetration),
    runningCount: 0,
    needsReshuffle: false,
  };
}

export function drawCard(
  shoe: ShoeState,
  faceUp = true
): { card: Card; shoe: ShoeState } {
  if (shoe.cards.length === 0) {
    throw new Error('Shoe is unexpectedly empty');
  }
  const [card, ...remaining] = shoe.cards;
  const dealtCount = shoe.dealtCount + 1;
  const runningCount = faceUp ? shoe.runningCount + getHiLoValue(card.rank) : shoe.runningCount;
  return {
    card,
    shoe: {
      ...shoe,
      cards: remaining,
      dealtCount,
      runningCount,
      needsReshuffle: shoe.needsReshuffle || dealtCount >= shoe.cutCardAt,
    },
  };
}

export function revealCardInCount(shoe: ShoeState, card: Card): ShoeState {
  return {
    ...shoe,
    runningCount: shoe.runningCount + getHiLoValue(card.rank),
  };
}

/**
 * Estimates decks remaining to the nearest 0.5 deck (minimum 0.5),
 * the literature-verified sweet spot (~99% EV capture in 6-deck shoes).
 */
export function estimateDecksRemaining(unseenCards: number): number {
  const exactDecks = unseenCards / 52;
  return Math.max(0.5, Math.round(exactDecks * 2) / 2);
}

/**
 * Computes integer True Count.
 * Default is 'floor' (Math.floor) per Schlesinger / modern CVCX convention
 * so every integer bucket has exact uniform width 1.0.
 */
export function calculateTrueCount(
  runningCount: number,
  decksRemaining: number,
  method: TrueCountMethod = 'floor'
): number {
  const safeDecks = Math.max(0.5, decksRemaining);
  const raw = runningCount / safeDecks;
  let result: number;
  if (method === 'truncate') {
    result = raw < 0 ? Math.ceil(raw) : Math.floor(raw);
  } else {
    result = Math.floor(raw);
  }
  return result === 0 ? 0 : result;
}

export interface ShoeMetrics {
  totalDecks: number;
  seenCards: number;
  unseenCards: number;
  decksDealt: number;
  exactDecksRemaining: number;
  estimatedDecksRemaining: number;
  runningCount: number;
  trueCount: number;
}

export function getShoeMetrics(
  shoe: ShoeState,
  hiddenCardsOnTable = 0,
  method: TrueCountMethod = 'floor'
): ShoeMetrics {
  const unseenCards = shoe.cards.length + hiddenCardsOnTable;
  const seenCards = Math.max(0, shoe.totalCards - unseenCards);
  const exactDecksRemaining = unseenCards / 52;
  const estimatedDecksRemaining = estimateDecksRemaining(unseenCards);
  const trueCount = calculateTrueCount(shoe.runningCount, estimatedDecksRemaining, method);
  return {
    totalDecks: shoe.totalCards / 52,
    seenCards,
    unseenCards,
    decksDealt: seenCards / 52,
    exactDecksRemaining,
    estimatedDecksRemaining,
    runningCount: shoe.runningCount,
    trueCount,
  };
}

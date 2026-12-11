import {
  calculateTrueCount,
  createDeck,
  createShoe,
  estimateDecksRemaining,
  getHiLoValue,
  shuffleCards,
} from './shoe';
import type { Card, DeckCount, TrueCountMethod } from './types';

export interface SpeedCountStep {
  cards: Card[];
  stepDelta: number;
  runningCountAfter: number;
  cancelledIndices: [number, number] | null;
}

export interface SpeedCountDrill {
  steps: SpeedCountStep[];
  finalRunningCount: number;
  totalCards: number;
}

/**
 * Detects a cancelling pair (+1 and -1) within a 2- or 3-card flash
 * so beginners can learn fast visual pair cancellation (e.g. 5 + K = 0).
 */
export function findCancellingPair(cards: readonly Card[]): [number, number] | null {
  for (let i = 0; i < cards.length; i++) {
    const vi = getHiLoValue(cards[i].rank);
    if (vi === 0) continue;
    for (let j = i + 1; j < cards.length; j++) {
      if (vi + getHiLoValue(cards[j].rank) === 0) {
        return [i, j];
      }
    }
  }
  return null;
}

export function generateSpeedCountDrill(
  cardsPerStep: 1 | 2 | 3,
  numSteps: number,
  decks: DeckCount = 6,
  rng: () => number = Math.random
): SpeedCountDrill {
  const shoe = createShoe(decks, 0.85, rng);
  const steps: SpeedCountStep[] = [];
  let rc = 0;
  let cursor = 0;

  for (let s = 0; s < numSteps; s++) {
    const batch = shoe.cards.slice(cursor, cursor + cardsPerStep);
    cursor += cardsPerStep;
    const stepDelta = batch.reduce((sum, c) => sum + getHiLoValue(c.rank), 0);
    rc += stepDelta;
    steps.push({
      cards: batch,
      stepDelta,
      runningCountAfter: rc,
      cancelledIndices: findCancellingPair(batch),
    });
  }

  return {
    steps,
    finalRunningCount: rc,
    totalCards: cursor,
  };
}

export interface Countdown52Drill {
  deck: Card[];
  cardsPerFlip: 1 | 2 | 3;
  stopEarlyAt: number; // e.g., 50 so user can't just guess 0 without counting, or 52 for full deck
  expectedCountAtStop: number;
  remainingCards: Card[];
}

export function generateCountdown52Drill(
  cardsPerFlip: 1 | 2 | 3,
  stopEarly = true,
  rng: () => number = Math.random
): Countdown52Drill {
  const deck = shuffleCards(createDeck(), rng);
  const stopEarlyAt = stopEarly ? 52 - Math.max(2, cardsPerFlip) : 52;
  const shown = deck.slice(0, stopEarlyAt);
  const remainingCards = deck.slice(stopEarlyAt);
  const expectedCountAtStop = shown.reduce((sum, c) => sum + getHiLoValue(c.rank), 0);

  return {
    deck,
    cardsPerFlip,
    stopEarlyAt,
    expectedCountAtStop,
    remainingCards,
  };
}

export interface TrueCountQuestion {
  totalDecks: DeckCount;
  totalCards: number;
  dealtCards: number;
  unseenCards: number;
  exactDecksRemaining: number;
  expectedDecksRemaining: number; // nearest 0.5, min 0.5
  runningCount: number;
  expectedTrueCount: number;
  method: TrueCountMethod;
}

export function generateTrueCountQuestion(
  totalDecks: DeckCount,
  method: TrueCountMethod = 'floor',
  rng: () => number = Math.random
): TrueCountQuestion {
  const totalCards = totalDecks * 52;
  const minDealt = Math.floor(totalCards * 0.18);
  const maxDealt = Math.floor(totalCards * 0.84);
  const dealtCards = minDealt + Math.floor(rng() * (maxDealt - minDealt + 1));
  const unseenCards = totalCards - dealtCards;
  const exactDecksRemaining = unseenCards / 52;
  const expectedDecksRemaining = estimateDecksRemaining(unseenCards);

  // Generate a realistic running count (-14 to +14, excluding boring 0 most of the time)
  let runningCount = Math.floor(rng() * 25) - 12;
  if (runningCount === 0) runningCount = rng() < 0.5 ? 4 : -4;

  const expectedTrueCount = calculateTrueCount(runningCount, expectedDecksRemaining, method);

  return {
    totalDecks,
    totalCards,
    dealtCards,
    unseenCards,
    exactDecksRemaining,
    expectedDecksRemaining,
    runningCount,
    expectedTrueCount,
    method,
  };
}

export interface TrueCountGrade {
  decksCorrect: boolean;
  trueCountCorrect: boolean;
  fullyCorrect: boolean;
  formulaText: string;
}

export function gradeTrueCountAnswer(
  q: TrueCountQuestion,
  userDecksRemaining: number,
  userTrueCount: number
): TrueCountGrade {
  const decksCorrect = Math.abs(userDecksRemaining - q.expectedDecksRemaining) < 0.01;
  const trueCountCorrect = userTrueCount === q.expectedTrueCount;
  const raw = q.runningCount / q.expectedDecksRemaining;
  const rawStr = (raw >= 0 ? '+' : '') + raw.toFixed(2);
  const rcStr = (q.runningCount >= 0 ? '+' : '') + q.runningCount;
  const tcStr = (q.expectedTrueCount >= 0 ? '+' : '') + q.expectedTrueCount;
  const op = q.method === 'floor' ? 'floor' : 'truncate';

  const formulaText = `Actual unseen: ${q.unseenCards} cards (${q.exactDecksRemaining.toFixed(2)} decks) → nearest 0.5 = ${q.expectedDecksRemaining.toFixed(1)} decks | RC ${rcStr} ÷ ${q.expectedDecksRemaining.toFixed(1)} = ${rawStr} → ${op} = TC ${tcStr}`;

  return {
    decksCorrect,
    trueCountCorrect,
    fullyCorrect: decksCorrect && trueCountCorrect,
    formulaText,
  };
}

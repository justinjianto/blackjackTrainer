import { getOptimalPlay } from './strategy';
import { SUITS, UPCARD_KEYS } from './shoe';
import type {
  Card,
  DrillCategory,
  MatchupStat,
  PlayerAction,
  Rank,
  RulesConfig,
  StrategyAdvice,
  UpcardKey,
} from './types';

export interface StrategyDrillHand {
  playerCards: [Card, Card];
  dealerUpcard: Card;
  legalActions: PlayerAction[];
  advice: StrategyAdvice;
}

const TEN_RANKS: readonly Rank[] = ['10', 'J', 'Q', 'K'];

// Commonly missed Vegas hands used as smart Weak Spots fallback before the user has mistakes
const CLASSIC_TRICKY_MATCHUPS: readonly string[] = [
  'S18_vs_9',
  'S18_vs_2',
  'S18_vs_6',
  'S19_vs_6',
  'H12_vs_2',
  'H12_vs_3',
  'H12_vs_4',
  'H16_vs_9',
  'H16_vs_10',
  'H16_vs_A',
  'H15_vs_10',
  'H15_vs_A',
  'H17_vs_A',
  'H11_vs_A',
  'H9_vs_2',
  'H9_vs_3',
  'P9_vs_7',
  'P9_vs_8',
  'P9_vs_9',
  'P8_vs_A',
  'P4_vs_5',
  'P4_vs_6',
  'P2_vs_2',
  'P6_vs_2',
  'P7_vs_7',
];

function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

function makeCard(upcardKey: UpcardKey, rng: () => number): Card {
  const suit = pick(SUITS, rng);
  if (upcardKey === '10') {
    return { rank: pick(TEN_RANKS, rng), suit };
  }
  return { rank: upcardKey, suit };
}

function cardsForHardTotal(total: number, rng: () => number): [Card, Card] {
  // Choose two non-pair cards (neither an Ace) summing to total
  const pairs: [UpcardKey, UpcardKey][] = [];
  for (let a = 2; a <= 10; a++) {
    const b = total - a;
    if (b >= 2 && b <= 10 && a !== b) {
      pairs.push([String(a) as UpcardKey, String(b) as UpcardKey]);
    }
  }
  if (pairs.length === 0) {
    // Fallback for e.g. 20 (10+10 is a pair, not hard non-pair); clamp to 16
    return [makeCard('10', rng), makeCard('6', rng)];
  }
  const [a, b] = pick(pairs, rng);
  return [makeCard(a, rng), makeCard(b, rng)];
}

function cardsForSoftTotal(total: number, rng: () => number): [Card, Card] {
  const kicker = Math.max(2, Math.min(9, total - 11));
  const c1 = makeCard('A', rng);
  const c2 = makeCard(String(kicker) as UpcardKey, rng);
  return rng() < 0.5 ? [c1, c2] : [c2, c1];
}

function cardsForPair(pairValue: UpcardKey, rng: () => number): [Card, Card] {
  const c1 = makeCard(pairValue, rng);
  let c2 = makeCard(pairValue, rng);
  if (c1.suit === c2.suit && c1.rank === c2.rank) {
    const otherSuits = SUITS.filter((s) => s !== c1.suit);
    c2 = { rank: c2.rank, suit: pick(otherSuits, rng) };
  }
  return [c1, c2];
}

function cardsFromMatchupKey(
  key: string,
  rng: () => number
): { playerCards: [Card, Card]; dealerUpcard: Card } | null {
  const match = key.match(/^([HSP])(10|A|\d+)_vs_(10|A|\d)$/);
  if (!match) return null;
  const [, cat, val, up] = match;
  const dealerUpcard = makeCard(up as UpcardKey, rng);

  if (cat === 'P') {
    return { playerCards: cardsForPair(val as UpcardKey, rng), dealerUpcard };
  }
  if (cat === 'S') {
    const total = Number(val);
    if (total < 13 || total > 20) return null;
    return { playerCards: cardsForSoftTotal(total, rng), dealerUpcard };
  }
  const total = Number(val);
  if (total < 5 || total > 19) return null;
  return { playerCards: cardsForHardTotal(total, rng), dealerUpcard };
}

export function generateStrategyDrillHand(
  category: DrillCategory,
  rules: RulesConfig,
  strategyStats: Record<string, MatchupStat>,
  rng: () => number = Math.random
): StrategyDrillHand {
  let playerCards: [Card, Card];
  let dealerUpcard: Card;

  if (category === 'weak_spots') {
    const missedEntries = Object.entries(strategyStats)
      .filter(([key, stat]) => key !== 'INSURANCE' && stat.missed > 0)
      .map(([key, stat]) => ({
        key,
        weight: (stat.missed + 1) / (stat.correct + stat.missed + 1) + stat.missed * 0.25,
      }));

    let chosenKey: string;
    if (missedEntries.length > 0) {
      const totalWeight = missedEntries.reduce((s, e) => s + e.weight, 0);
      let roll = rng() * totalWeight;
      chosenKey = missedEntries[0].key;
      for (const entry of missedEntries) {
        roll -= entry.weight;
        if (roll <= 0) {
          chosenKey = entry.key;
          break;
        }
      }
    } else {
      chosenKey = pick(CLASSIC_TRICKY_MATCHUPS, rng);
    }

    const built = cardsFromMatchupKey(chosenKey, rng);
    if (built) {
      playerCards = built.playerCards;
      dealerUpcard = built.dealerUpcard;
    } else {
      playerCards = cardsForSoftTotal(18, rng);
      dealerUpcard = makeCard('9', rng);
    }
  } else {
    let resolvedCat: 'hard' | 'soft' | 'pairs';
    if (category === 'all') {
      const roll = rng();
      resolvedCat = roll < 0.45 ? 'hard' : roll < 0.7 ? 'soft' : 'pairs';
    } else {
      resolvedCat = category;
    }

    dealerUpcard = makeCard(pick(UPCARD_KEYS, rng), rng);
    if (resolvedCat === 'hard') {
      // Focus on meaningful hard decisions (8 through 17)
      const hardTotals = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
      playerCards = cardsForHardTotal(pick(hardTotals, rng), rng);
    } else if (resolvedCat === 'soft') {
      // Soft 13 (A,2) through Soft 19 (A,8)
      const softTotals = [13, 14, 15, 16, 17, 18, 19];
      playerCards = cardsForSoftTotal(pick(softTotals, rng), rng);
    } else {
      playerCards = cardsForPair(pick(UPCARD_KEYS, rng), rng);
    }
  }

  const legalActions: PlayerAction[] = ['HIT', 'STAND', 'DOUBLE'];
  if (
    playerCards[0].rank === playerCards[1].rank ||
    (['10', 'J', 'Q', 'K'].includes(playerCards[0].rank) &&
      ['10', 'J', 'Q', 'K'].includes(playerCards[1].rank))
  ) {
    legalActions.push('SPLIT');
  }
  if (rules.lateSurrender) {
    legalActions.push('SURRENDER');
  }

  const advice = getOptimalPlay(playerCards, dealerUpcard, rules, legalActions, false);

  return {
    playerCards,
    dealerUpcard,
    legalActions,
    advice,
  };
}

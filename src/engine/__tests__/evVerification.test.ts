import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from '../rules';
import { UPCARD_KEYS } from '../shoe';
import { getOptimalPlay } from '../strategy';
import type { Card, PlayerAction, Rank, RulesConfig, UpcardKey } from '../types';

/**
 * INDEPENDENT FIRST-PRINCIPLES BLACKJACK EV SOLVER (TEST-ONLY)
 *
 * Zero shared logic with src/engine/strategy.ts.
 * Computes exact infinite-deck expected values for Stand, Hit, Double, Split,
 * and Surrender directly from card probabilities (with American dealer peek)
 * and H17/S17 dealer draw rules, then cross-checks every single cell of
 * strategy.ts to guarantee zero hallucinated or typo'd strategy recommendations.
 */

const CARD_VALUES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const CARD_PROB: Record<number, number> = {
  2: 1 / 13,
  3: 1 / 13,
  4: 1 / 13,
  5: 1 / 13,
  6: 1 / 13,
  7: 1 / 13,
  8: 1 / 13,
  9: 1 / 13,
  10: 4 / 13,
  11: 1 / 13,
};

interface DealerDist {
  17: number;
  18: number;
  19: number;
  20: number;
  21: number;
  bust: number;
}

function addCardToTotal(total: number, isSoft: boolean, cardVal: number): { total: number; isSoft: boolean } {
  let nextTotal = total + cardVal;
  let nextSoft = isSoft;
  if (cardVal === 11) {
    if (nextTotal > 21) {
      nextTotal -= 10;
    } else {
      nextSoft = true;
    }
  }
  if (nextTotal > 21 && nextSoft) {
    nextTotal -= 10;
    nextSoft = false;
  }
  return { total: nextTotal, isSoft: nextSoft };
}

function createDealerDistSolver(h17: boolean) {
  const memo = new Map<string, DealerDist>();

  function solveFromState(total: number, isSoft: boolean): DealerDist {
    if (total > 21) return { 17: 0, 18: 0, 19: 0, 20: 0, 21: 0, bust: 1 };
    const shouldHit = total < 17 || (h17 && total === 17 && isSoft);
    if (!shouldHit) {
      const dist: DealerDist = { 17: 0, 18: 0, 19: 0, 20: 0, 21: 0, bust: 0 };
      dist[total as 17 | 18 | 19 | 20 | 21] = 1;
      return dist;
    }

    const key = `${total}_${isSoft ? 1 : 0}`;
    const cached = memo.get(key);
    if (cached) return cached;

    const acc: DealerDist = { 17: 0, 18: 0, 19: 0, 20: 0, 21: 0, bust: 0 };
    for (const cv of CARD_VALUES) {
      const p = CARD_PROB[cv];
      const next = addCardToTotal(total, isSoft, cv);
      const sub = solveFromState(next.total, next.isSoft);
      acc[17] += p * sub[17];
      acc[18] += p * sub[18];
      acc[19] += p * sub[19];
      acc[20] += p * sub[20];
      acc[21] += p * sub[21];
      acc.bust += p * sub.bust;
    }

    memo.set(key, acc);
    return acc;
  }

  // Conditioned on American peek (dealer does NOT hold natural blackjack)
  function distForUpcard(upcard: UpcardKey): DealerDist {
    const upVal = upcard === 'A' ? 11 : Number(upcard);
    const upSoft = upcard === 'A';
    const acc: DealerDist = { 17: 0, 18: 0, 19: 0, 20: 0, 21: 0, bust: 0 };

    // Conditional hole-card probability excluding natural blackjack
    let norm = 1;
    if (upcard === '10') norm = 1 - CARD_PROB[11]; // hole card != Ace
    if (upcard === 'A') norm = 1 - CARD_PROB[10];  // hole card != 10

    for (const hole of CARD_VALUES) {
      if (upcard === '10' && hole === 11) continue;
      if (upcard === 'A' && hole === 10) continue;
      const p = CARD_PROB[hole] / norm;
      const next = addCardToTotal(upVal, upSoft, hole);
      const sub = solveFromState(next.total, next.isSoft);
      acc[17] += p * sub[17];
      acc[18] += p * sub[18];
      acc[19] += p * sub[19];
      acc[20] += p * sub[20];
      acc[21] += p * sub[21];
      acc.bust += p * sub.bust;
    }
    return acc;
  }

  return { distForUpcard };
}

function createPlayerEvSolver(h17: boolean, das: boolean, maxSplitHands = 4) {
  const dealerSolver = createDealerDistSolver(h17);
  const distByUpcard = new Map<UpcardKey, DealerDist>();
  for (const up of UPCARD_KEYS) {
    distByUpcard.set(up, dealerSolver.distForUpcard(up));
  }

  function evStand(total: number, dist: DealerDist): number {
    if (total > 21) return -1;
    let ev = dist.bust;
    for (const d of [17, 18, 19, 20, 21] as const) {
      if (total > d) ev += dist[d];
      else if (total < d) ev -= dist[d];
    }
    return ev;
  }

  function buildForUpcard(upcard: UpcardKey) {
    const dist = distByUpcard.get(upcard)!;
    const hitMemo = new Map<string, number>();

    function evBestHitStand(total: number, isSoft: boolean): number {
      if (total > 21) return -1;
      return Math.max(evStand(total, dist), evHit(total, isSoft));
    }

    function evHit(total: number, isSoft: boolean): number {
      if (total >= 21) return -1;
      const key = `${total}_${isSoft ? 1 : 0}`;
      const cached = hitMemo.get(key);
      if (cached !== undefined) return cached;

      let ev = 0;
      for (const cv of CARD_VALUES) {
        const next = addCardToTotal(total, isSoft, cv);
        ev += CARD_PROB[cv] * evBestHitStand(next.total, next.isSoft);
      }
      hitMemo.set(key, ev);
      return ev;
    }

    function evDouble(total: number, isSoft: boolean): number {
      let ev = 0;
      for (const cv of CARD_VALUES) {
        const next = addCardToTotal(total, isSoft, cv);
        ev += CARD_PROB[cv] * evStand(next.total, dist);
      }
      return 2 * ev;
    }

    function evPostSplitHand(pairVal: number, secondCard: number): number {
      const startSoft = pairVal === 11;
      const state = addCardToTotal(pairVal, startSoft, secondCard);
      if (pairVal === 11) {
        // Split Aces get 1 card only (no hit/double)
        return evStand(state.total, dist);
      }
      let best = Math.max(evStand(state.total, dist), evHit(state.total, state.isSoft));
      if (das) {
        best = Math.max(best, evDouble(state.total, state.isSoft));
      }
      return best;
    }

    function evSplit(pairKey: UpcardKey): number {
      const pairVal = pairKey === 'A' ? 11 : Number(pairKey);
      // Split Aces without RSA: 2 independent 1-card hands
      if (pairVal === 11) {
        let single = 0;
        for (const cv of CARD_VALUES) {
          single += CARD_PROB[cv] * evPostSplitHand(11, cv);
        }
        return 2 * single;
      }

      // Exact DP for resplitting up to maxSplitHands (4 hands = 3 splits)
      const splitMemo = new Map<string, number>();
      function solveSplit(unplayedHands: number, splitsUsed: number): number {
        if (unplayedHands === 0) return 0;
        const key = `${unplayedHands}_${splitsUsed}`;
        const cached = splitMemo.get(key);
        if (cached !== undefined) return cached;

        let ev = 0;
        for (const cv of CARD_VALUES) {
          const p = CARD_PROB[cv];
          const playNow = evPostSplitHand(pairVal, cv) + solveSplit(unplayedHands - 1, splitsUsed);
          if (cv === pairVal && splitsUsed < maxSplitHands - 1) {
            const resplit = solveSplit(unplayedHands + 1, splitsUsed + 1);
            ev += p * Math.max(playNow, resplit);
          } else {
            ev += p * playNow;
          }
        }
        splitMemo.set(key, ev);
        return ev;
      }

      return solveSplit(2, 1);
    }

    return {
      evStand: (total: number) => evStand(total, dist),
      evHit,
      evDouble,
      evSplit,
      evSurrender: () => -0.5,
    };
  }

  return { buildForUpcard };
}

const card = (rank: Rank): Card => ({ rank, suit: 'clubs' });

function makeHardCards(total: number): [Card, Card] {
  for (let a = 2; a <= 10; a++) {
    const b = total - a;
    if (b >= 2 && b <= 10 && a !== b) {
      return [card(String(a) as Rank), card(String(b) as Rank)];
    }
  }
  throw new Error(`No non-pair hard hand for ${total}`);
}

describe('Independent First-Principles EV Cross-Check (Anti-Hallucination)', () => {
  const configs: { name: string; rules: RulesConfig }[] = [
    { name: 'Vegas Strip 6D H17 (DAS, LS)', rules: RULE_PRESETS.vegas_strip_6d.config },
    { name: 'Vegas 6D S17 (DAS, LS)', rules: RULE_PRESETS.vegas_s17_6d.config },
    {
      name: 'Vegas 6D H17 (NDAS, no LS)',
      rules: { ...RULE_PRESETS.vegas_strip_6d.config, doubleAfterSplit: false, lateSurrender: false },
    },
    {
      name: 'Vegas 6D S17 (NDAS, no LS)',
      rules: { ...RULE_PRESETS.vegas_s17_6d.config, doubleAfterSplit: false, lateSurrender: false },
    },
  ];

  // Infinite-deck EV vs 6-deck finite card-removal can differ by at most ~0.012 EV
  // on a few razor-thin boundary cells (e.g., 11 vs A S17, 15 vs A H17, 8,8 vs A H17).
  // Any typo or hallucinated move produces a much larger EV loss and immediately fails!
  const FINITE_DECK_BOUNDARY_TOLERANCE = 0.015;

  it.each(configs)(
    'verifies EVERY Hard, Soft, and Pair cell matches first-principles mathematical EV for $name',
    ({ rules }) => {
      const solver = createPlayerEvSolver(rules.dealerHitsSoft17, rules.doubleAfterSplit, rules.maxSplitHands);
      const legalNonPair: PlayerAction[] = rules.lateSurrender
        ? ['HIT', 'STAND', 'DOUBLE', 'SURRENDER']
        : ['HIT', 'STAND', 'DOUBLE'];
      const legalPair: PlayerAction[] = rules.lateSurrender
        ? ['HIT', 'STAND', 'DOUBLE', 'SPLIT', 'SURRENDER']
        : ['HIT', 'STAND', 'DOUBLE', 'SPLIT'];

      for (const up of UPCARD_KEYS) {
        const upSolver = solver.buildForUpcard(up);

        // 1. All Hard totals 5..19
        for (let total = 5; total <= 19; total++) {
          const hand = makeHardCards(total);
          const advice = getOptimalPlay(hand, up, rules, legalNonPair);
          const evMap: Record<string, number> = {
            STAND: upSolver.evStand(total),
            HIT: upSolver.evHit(total, false),
            DOUBLE: upSolver.evDouble(total, false),
          };
          if (rules.lateSurrender) evMap.SURRENDER = upSolver.evSurrender();

          const bestEv = Math.max(...Object.values(evMap));
          const chosenEv = evMap[advice.resolvedAction];
          const gap = bestEv - chosenEv;

          expect(
            gap,
            `${rules.presetId} Hard ${total} vs ${up}: strategy chose ${advice.resolvedAction} (EV ${chosenEv.toFixed(4)}) vs best EV ${bestEv.toFixed(4)} (gap ${gap.toFixed(4)})`
          ).toBeLessThan(FINITE_DECK_BOUNDARY_TOLERANCE);
        }

        // 2. All Soft totals 13..20 (A,2 .. A,9)
        for (let total = 13; total <= 20; total++) {
          const kicker = String(total - 11) as Rank;
          const hand: [Card, Card] = [card('A'), card(kicker)];
          const advice = getOptimalPlay(hand, up, rules, legalNonPair);
          const evMap: Record<string, number> = {
            STAND: upSolver.evStand(total),
            HIT: upSolver.evHit(total, true),
            DOUBLE: upSolver.evDouble(total, true),
          };
          if (rules.lateSurrender) evMap.SURRENDER = upSolver.evSurrender();

          const bestEv = Math.max(...Object.values(evMap));
          const chosenEv = evMap[advice.resolvedAction];
          const gap = bestEv - chosenEv;

          expect(
            gap,
            `${rules.presetId} Soft ${total} vs ${up}: strategy chose ${advice.resolvedAction} (EV ${chosenEv.toFixed(4)}) vs best EV ${bestEv.toFixed(4)} (gap ${gap.toFixed(4)})`
          ).toBeLessThan(FINITE_DECK_BOUNDARY_TOLERANCE);
        }

        // 3. All Pairs 2,2 .. A,A
        for (const p of UPCARD_KEYS) {
          const rank: Rank = p === '10' ? 'K' : p;
          const hand: [Card, Card] = [card(rank), card(rank)];
          const advice = getOptimalPlay(hand, up, rules, legalPair);
          const total = p === 'A' ? 12 : Number(p) * 2;
          const isSoft = p === 'A';

          const evMap: Record<string, number> = {
            STAND: upSolver.evStand(total),
            HIT: upSolver.evHit(total, isSoft),
            DOUBLE: upSolver.evDouble(total, isSoft),
            SPLIT: upSolver.evSplit(p),
          };
          if (rules.lateSurrender) evMap.SURRENDER = upSolver.evSurrender();

          const bestEv = Math.max(...Object.values(evMap));
          const chosenEv = evMap[advice.resolvedAction];
          const gap = bestEv - chosenEv;

          expect(
            gap,
            `${rules.presetId} Pair ${p},${p} vs ${up}: strategy chose ${advice.resolvedAction} (EV ${chosenEv.toFixed(4)}) vs best EV ${bestEv.toFixed(4)} (gap ${gap.toFixed(4)})`
          ).toBeLessThan(FINITE_DECK_BOUNDARY_TOLERANCE);
        }

        // 4. 3-card / fallback hands (only HIT and STAND legal)
        const hitStandOnly: PlayerAction[] = ['HIT', 'STAND'];
        for (let total = 5; total <= 19; total++) {
          const hand = makeHardCards(total);
          const advice = getOptimalPlay(hand, up, rules, hitStandOnly);
          const evMap: Record<string, number> = {
            STAND: upSolver.evStand(total),
            HIT: upSolver.evHit(total, false),
          };
          const bestEv = Math.max(...Object.values(evMap));
          const chosenEv = evMap[advice.resolvedAction];
          const gap = bestEv - chosenEv;
          expect(
            gap,
            `${rules.presetId} 3-card Hard ${total} vs ${up}: chose ${advice.resolvedAction} (gap ${gap.toFixed(4)})`
          ).toBeLessThan(FINITE_DECK_BOUNDARY_TOLERANCE);
        }

        for (let total = 13; total <= 20; total++) {
          const kicker = String(total - 11) as Rank;
          const hand: [Card, Card] = [card('A'), card(kicker)];
          const advice = getOptimalPlay(hand, up, rules, hitStandOnly);
          const evMap: Record<string, number> = {
            STAND: upSolver.evStand(total),
            HIT: upSolver.evHit(total, true),
          };
          const bestEv = Math.max(...Object.values(evMap));
          const chosenEv = evMap[advice.resolvedAction];
          const gap = bestEv - chosenEv;
          expect(
            gap,
            `${rules.presetId} 3-card Soft ${total} vs ${up}: chose ${advice.resolvedAction} (gap ${gap.toFixed(4)})`
          ).toBeLessThan(FINITE_DECK_BOUNDARY_TOLERANCE);
        }

        // 5. Max-split pairs (SPLIT illegal, HIT/STAND/DOUBLE legal)
        const noSplitLegal: PlayerAction[] = ['HIT', 'STAND', 'DOUBLE'];
        for (const p of UPCARD_KEYS) {
          const rank: Rank = p === '10' ? 'K' : p;
          const hand: [Card, Card] = [card(rank), card(rank)];
          const advice = getOptimalPlay(hand, up, rules, noSplitLegal, true);
          const total = p === 'A' ? 12 : Number(p) * 2;
          const isSoft = p === 'A';
          const evMap: Record<string, number> = {
            STAND: upSolver.evStand(total),
            HIT: upSolver.evHit(total, isSoft),
            DOUBLE: upSolver.evDouble(total, isSoft),
          };
          const bestEv = Math.max(...Object.values(evMap));
          const chosenEv = evMap[advice.resolvedAction];
          const gap = bestEv - chosenEv;
          expect(
            gap,
            `${rules.presetId} No-Split Pair ${p},${p} vs ${up}: chose ${advice.resolvedAction} (gap ${gap.toFixed(4)})`
          ).toBeLessThan(FINITE_DECK_BOUNDARY_TOLERANCE);
        }
      }
    }
  );

  /**
   * Finite-deck card-removal EV solver for 1-Deck and 2-Deck games:
   * conditions draw probabilities on removing the player's 2 cards and dealer's upcard
   * from a finite shoe of `decks * 52` cards.
   */
  function createFiniteRemovalProb(decks: number, removedValues: number[]): Record<number, number> {
    const counts: Record<number, number> = {
      2: 4 * decks,
      3: 4 * decks,
      4: 4 * decks,
      5: 4 * decks,
      6: 4 * decks,
      7: 4 * decks,
      8: 4 * decks,
      9: 4 * decks,
      10: 16 * decks,
      11: 4 * decks,
    };
    let total = 52 * decks;
    for (const v of removedValues) {
      counts[v] = Math.max(0, counts[v] - 1);
      total -= 1;
    }
    const prob: Record<number, number> = {};
    for (const v of CARD_VALUES) {
      prob[v] = counts[v] / total;
    }
    return prob;
  }

  function solveFiniteDeckHand(
    decks: number,
    h17: boolean,
    das: boolean,
    upcard: UpcardKey,
    c1: number,
    c2: number
  ) {
    const upVal = upcard === 'A' ? 11 : Number(upcard);
    const prob = createFiniteRemovalProb(decks, [c1, c2, upVal]);

    const dMemo = new Map<string, DealerDist>();
    function solveDealer(total: number, isSoft: boolean): DealerDist {
      if (total > 21) return { 17: 0, 18: 0, 19: 0, 20: 0, 21: 0, bust: 1 };
      const shouldHit = total < 17 || (h17 && total === 17 && isSoft);
      if (!shouldHit) {
        const dist: DealerDist = { 17: 0, 18: 0, 19: 0, 20: 0, 21: 0, bust: 0 };
        dist[total as 17 | 18 | 19 | 20 | 21] = 1;
        return dist;
      }
      const key = `${total}_${isSoft ? 1 : 0}`;
      const cached = dMemo.get(key);
      if (cached) return cached;
      const acc: DealerDist = { 17: 0, 18: 0, 19: 0, 20: 0, 21: 0, bust: 0 };
      for (const cv of CARD_VALUES) {
        const p = prob[cv];
        const next = addCardToTotal(total, isSoft, cv);
        const sub = solveDealer(next.total, next.isSoft);
        acc[17] += p * sub[17];
        acc[18] += p * sub[18];
        acc[19] += p * sub[19];
        acc[20] += p * sub[20];
        acc[21] += p * sub[21];
        acc.bust += p * sub.bust;
      }
      dMemo.set(key, acc);
      return acc;
    }

    const dist: DealerDist = { 17: 0, 18: 0, 19: 0, 20: 0, 21: 0, bust: 0 };
    const norm = upcard === '10' ? 1 - prob[11] : upcard === 'A' ? 1 - prob[10] : 1;
    for (const hole of CARD_VALUES) {
      if (upcard === '10' && hole === 11) continue;
      if (upcard === 'A' && hole === 10) continue;
      const p = prob[hole] / norm;
      const next = addCardToTotal(upVal, upcard === 'A', hole);
      const sub = solveDealer(next.total, next.isSoft);
      dist[17] += p * sub[17];
      dist[18] += p * sub[18];
      dist[19] += p * sub[19];
      dist[20] += p * sub[20];
      dist[21] += p * sub[21];
      dist.bust += p * sub.bust;
    }

    function evStand(total: number): number {
      if (total > 21) return -1;
      let ev = dist.bust;
      for (const d of [17, 18, 19, 20, 21] as const) {
        if (total > d) ev += dist[d];
        else if (total < d) ev -= dist[d];
      }
      return ev;
    }

    const hitMemo = new Map<string, number>();
    function evHit(total: number, isSoft: boolean): number {
      if (total >= 21) return -1;
      const key = `${total}_${isSoft ? 1 : 0}`;
      const cached = hitMemo.get(key);
      if (cached !== undefined) return cached;
      let ev = 0;
      for (const cv of CARD_VALUES) {
        const next = addCardToTotal(total, isSoft, cv);
        const nextVal = next.total > 21 ? -1 : Math.max(evStand(next.total), evHit(next.total, next.isSoft));
        ev += prob[cv] * nextVal;
      }
      hitMemo.set(key, ev);
      return ev;
    }

    function evDouble(total: number, isSoft: boolean): number {
      let ev = 0;
      for (const cv of CARD_VALUES) {
        const next = addCardToTotal(total, isSoft, cv);
        ev += prob[cv] * evStand(next.total);
      }
      return 2 * ev;
    }

    function evSplit(pairVal: number): number {
      const post = (cv: number) => {
        const st = addCardToTotal(pairVal, pairVal === 11, cv);
        if (pairVal === 11) return evStand(st.total);
        let best = Math.max(evStand(st.total), evHit(st.total, st.isSoft));
        if (das) best = Math.max(best, evDouble(st.total, st.isSoft));
        return best;
      };
      if (pairVal === 11) {
        let single = 0;
        for (const cv of CARD_VALUES) single += prob[cv] * post(cv);
        return 2 * single;
      }
      const sMemo = new Map<string, number>();
      function dp(unplayed: number, splitsUsed: number): number {
        if (unplayed === 0) return 0;
        const k = `${unplayed}_${splitsUsed}`;
        const cached = sMemo.get(k);
        if (cached !== undefined) return cached;
        let ev = 0;
        for (const cv of CARD_VALUES) {
          const playNow = post(cv) + dp(unplayed - 1, splitsUsed);
          if (cv === pairVal && splitsUsed < 3) {
            ev += prob[cv] * Math.max(playNow, dp(unplayed + 1, splitsUsed + 1));
          } else {
            ev += prob[cv] * playNow;
          }
        }
        sMemo.set(k, ev);
        return ev;
      }
      return dp(2, 1);
    }

    return { evStand, evHit, evDouble, evSplit, evSurrender: () => -0.5 };
  }

  const finiteDeckConfigs: { name: string; rules: RulesConfig }[] = [
    { name: 'Double Deck H17 (DAS, no LS)', rules: RULE_PRESETS.vegas_double_deck.config },
    {
      name: 'Double Deck S17 (DAS, LS)',
      rules: { ...RULE_PRESETS.vegas_double_deck.config, dealerHitsSoft17: false, lateSurrender: true },
    },
    {
      name: 'Single Deck H17 (DAS, no LS)',
      rules: { ...RULE_PRESETS.vegas_double_deck.config, decks: 1, dealerHitsSoft17: true, lateSurrender: false },
    },
    {
      name: 'Single Deck S17 (DAS, no LS)',
      rules: { ...RULE_PRESETS.vegas_double_deck.config, decks: 1, dealerHitsSoft17: false, lateSurrender: false },
    },
    {
      name: 'Single Deck H17 (NDAS, no LS)',
      rules: {
        ...RULE_PRESETS.vegas_double_deck.config,
        decks: 1,
        dealerHitsSoft17: true,
        doubleAfterSplit: false,
        lateSurrender: false,
      },
    },
  ];

  // Composition-dependent single-deck boundary tolerance (slightly wider because total-dependent
  // basic strategy averages across all 2-card compositions of a given total, e.g. 10+2 vs 7+5)
  const SINGLE_DECK_TOLERANCE = 0.025;

  it.each(finiteDeckConfigs)(
    'verifies EVERY Hard, Soft, and Pair cell with finite-deck card removal for $name',
    ({ rules }) => {
      const legalNonPair: PlayerAction[] = rules.lateSurrender
        ? ['HIT', 'STAND', 'DOUBLE', 'SURRENDER']
        : ['HIT', 'STAND', 'DOUBLE'];
      const legalPair: PlayerAction[] = rules.lateSurrender
        ? ['HIT', 'STAND', 'DOUBLE', 'SPLIT', 'SURRENDER']
        : ['HIT', 'STAND', 'DOUBLE', 'SPLIT'];

      for (const up of UPCARD_KEYS) {
        // Hard 5..19
        for (let total = 5; total <= 19; total++) {
          const hand = makeHardCards(total);
          const v0 = Number(hand[0].rank);
          const v1 = Number(hand[1].rank);
          const s = solveFiniteDeckHand(rules.decks, rules.dealerHitsSoft17, rules.doubleAfterSplit, up, v0, v1);
          const advice = getOptimalPlay(hand, up, rules, legalNonPair);
          const evMap: Record<string, number> = {
            STAND: s.evStand(total),
            HIT: s.evHit(total, false),
            DOUBLE: s.evDouble(total, false),
          };
          if (rules.lateSurrender) evMap.SURRENDER = s.evSurrender();
          const bestEv = Math.max(...Object.values(evMap));
          const gap = bestEv - evMap[advice.resolvedAction];
          expect(
            gap,
            `${rules.decks}D ${rules.dealerHitsSoft17 ? 'H17' : 'S17'} Hard ${total} vs ${up}: chose ${advice.resolvedAction} (gap ${gap.toFixed(4)})`
          ).toBeLessThan(SINGLE_DECK_TOLERANCE);
        }

        // Soft 13..20
        for (let total = 13; total <= 20; total++) {
          const kicker = total - 11;
          const hand: [Card, Card] = [card('A'), card(String(kicker) as Rank)];
          const s = solveFiniteDeckHand(rules.decks, rules.dealerHitsSoft17, rules.doubleAfterSplit, up, 11, kicker);
          const advice = getOptimalPlay(hand, up, rules, legalNonPair);
          const evMap: Record<string, number> = {
            STAND: s.evStand(total),
            HIT: s.evHit(total, true),
            DOUBLE: s.evDouble(total, true),
          };
          if (rules.lateSurrender) evMap.SURRENDER = s.evSurrender();
          const bestEv = Math.max(...Object.values(evMap));
          const gap = bestEv - evMap[advice.resolvedAction];
          expect(
            gap,
            `${rules.decks}D ${rules.dealerHitsSoft17 ? 'H17' : 'S17'} Soft ${total} vs ${up}: chose ${advice.resolvedAction} (gap ${gap.toFixed(4)})`
          ).toBeLessThan(SINGLE_DECK_TOLERANCE);
        }

        // Pairs 2,2..A,A
        for (const p of UPCARD_KEYS) {
          const rank: Rank = p === '10' ? 'K' : p;
          const val = p === 'A' ? 11 : Number(p);
          const hand: [Card, Card] = [card(rank), card(rank)];
          const s = solveFiniteDeckHand(rules.decks, rules.dealerHitsSoft17, rules.doubleAfterSplit, up, val, val);
          const advice = getOptimalPlay(hand, up, rules, legalPair);
          const total = p === 'A' ? 12 : val * 2;
          const isSoft = p === 'A';
          const evMap: Record<string, number> = {
            STAND: s.evStand(total),
            HIT: s.evHit(total, isSoft),
            DOUBLE: s.evDouble(total, isSoft),
            SPLIT: s.evSplit(val),
          };
          if (rules.lateSurrender) evMap.SURRENDER = s.evSurrender();
          const bestEv = Math.max(...Object.values(evMap));
          const gap = bestEv - evMap[advice.resolvedAction];
          expect(
            gap,
            `${rules.decks}D ${rules.dealerHitsSoft17 ? 'H17' : 'S17'} Pair ${p},${p} vs ${up}: chose ${advice.resolvedAction} (gap ${gap.toFixed(4)})`
          ).toBeLessThan(SINGLE_DECK_TOLERANCE);
        }
      }
    }
  );
});

import { describe, expect, it } from 'vitest';
import { evaluateHand } from '../hand';
import { RULE_PRESETS } from '../rules';
import { createSeededRng, getHiLoValue } from '../shoe';
import { getOptimalPlay } from '../strategy';
import { createInitialTableState, getLegalActions, transitionTable } from '../table';
import type { RulesConfig, TableState } from '../types';

function simulateRounds(rules: RulesConfig, rounds: number, seed: number) {
  const rng = createSeededRng(seed);
  const START_BANKROLL = 10_000_000;
  const BET = 100;
  let state: TableState = createInitialTableState(rules, START_BANKROLL, undefined, rng);
  state = transitionTable(state, { type: 'SET_BET', amount: BET }, rng);

  let totalInitialWagered = 0;
  let totalNet = 0;
  let expectedShoeRc = 0;

  for (let r = 0; r < rounds; r++) {
    const bankrollBefore = state.bankroll;
    state = transitionTable(state, { type: 'DEAL' }, rng);

    if (state.justReshuffled) {
      expectedShoeRc = 0;
    }

    // Track visible cards dealt during this round
    // Before settlement, dealer hole card is hidden if !dealerHoleRevealed
    if (state.phase === 'INSURANCE') {
      state = transitionTable(state, { type: 'DECLINE_INSURANCE' }, rng);
    }

    let safety = 0;
    while (state.phase === 'PLAYER_TURN') {
      safety++;
      if (safety > 50) throw new Error('Infinite loop in PLAYER_TURN');

      const legal = getLegalActions(state);
      const hand = state.playerHands[state.activeHandIndex];
      const advice = getOptimalPlay(
        hand.cards,
        state.dealerCards[0],
        state.rules,
        legal,
        hand.isFromSplit
      );
      expect(legal).toContain(advice.resolvedAction);
      state = transitionTable(state, { type: 'PLAYER_ACTION', action: advice.resolvedAction }, rng);
    }

    expect(state.phase).toBe('SETTLEMENT');
    expect(state.dealerHoleRevealed).toBe(true);

    // 1. Bankroll conservation invariant (exact to the cent)
    const actualDelta = Math.round((state.bankroll - bankrollBefore) * 100) / 100;
    expect(actualDelta).toBe(state.lastRoundNet);

    // 2. Running count conservation invariant
    for (const c of state.dealerCards) expectedShoeRc += getHiLoValue(c.rank);
    for (const h of state.playerHands) {
      for (const c of h.cards) expectedShoeRc += getHiLoValue(c.rank);
    }
    expect(state.shoe.runningCount).toBe(expectedShoeRc);

    // 3. Dealer draw rule invariant (whenever any live non-BJ hand existed)
    const anyLiveNonBj = state.playerHands.some((h) => {
      if (h.isSurrendered) return false;
      const ev = evaluateHand(h.cards, h.isFromSplit);
      return !ev.isBust && !ev.isBlackjack;
    });
    const dealerEv = evaluateHand(state.dealerCards, false);
    if (anyLiveNonBj) {
      expect(dealerEv.total).toBeGreaterThanOrEqual(17);
      if (rules.dealerHitsSoft17 && dealerEv.total === 17) {
        expect(dealerEv.isSoft).toBe(false);
      }
      if (!rules.dealerHitsSoft17 && dealerEv.total === 17 && dealerEv.isSoft) {
        // Dealer must stop on soft 17 under S17; verify previous card wasn't already soft 17+
        if (state.dealerCards.length > 2) {
          const prevEv = evaluateHand(state.dealerCards.slice(0, -1), false);
          expect(prevEv.total).toBeLessThan(17);
        }
      }
    }

    totalInitialWagered += BET;
    totalNet += state.lastRoundNet;

    state = transitionTable(state, { type: 'NEW_ROUND' }, rng);
  }

  expect(Math.round((state.bankroll - START_BANKROLL) * 100) / 100).toBe(
    Math.round(totalNet * 100) / 100
  );

  return {
    evPct: (totalNet / totalInitialWagered) * 100,
    finalBankroll: state.bankroll,
  };
}

describe('Table State Machine — Property & Monte Carlo Simulation', () => {
  it('upholds bankroll, count, and dealer invariants across 6D S17, 6D H17, 2D H17, and 1D H17', () => {
    const s17Res = simulateRounds(RULE_PRESETS.vegas_s17_6d.config, 25_000, 101);
    const h17Res = simulateRounds(RULE_PRESETS.vegas_strip_6d.config, 25_000, 202);
    const ddRes = simulateRounds(RULE_PRESETS.vegas_double_deck.config, 15_000, 303);
    const sdRes = simulateRounds(
      { ...RULE_PRESETS.vegas_double_deck.config, decks: 1, penetration: 0.75 },
      15_000,
      404
    );

    // Empirical EV over 25k hands (1σ ≈ 0.73%) should sit in realistic Vegas Basic Strategy range
    expect(s17Res.evPct).toBeGreaterThan(-2.5);
    expect(s17Res.evPct).toBeLessThan(2.0);
    expect(h17Res.evPct).toBeGreaterThan(-2.8);
    expect(h17Res.evPct).toBeLessThan(1.8);
    expect(ddRes.evPct).toBeGreaterThan(-3.0);
    expect(ddRes.evPct).toBeLessThan(2.5);
    expect(sdRes.evPct).toBeGreaterThan(-3.0);
    expect(sdRes.evPct).toBeLessThan(2.5);
  });

  it('verifies 6:5 blackjack payout measurably degrades EV vs 3:2 on the exact same shoes', () => {
    const res32 = simulateRounds(RULE_PRESETS.vegas_strip_6d.config, 20_000, 777);
    const res65 = simulateRounds(
      { ...RULE_PRESETS.vegas_strip_6d.config, blackjackPayout: '6:5' },
      20_000,
      777
    );

    // Exact same RNG seed & decisions -> difference is purely the 0.3x BJ payout (~1.39% house edge delta)
    const deltaPct = res32.evPct - res65.evPct;
    expect(deltaPct).toBeGreaterThan(1.0);
    expect(deltaPct).toBeLessThan(1.8);
  });
});

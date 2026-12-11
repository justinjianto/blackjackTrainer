import { describe, expect, it } from 'vitest';
import {
  findCancellingPair,
  generateCountdown52Drill,
  generateSpeedCountDrill,
  generateTrueCountQuestion,
  gradeTrueCountAnswer,
} from '../counting';
import { generateStrategyDrillHand } from '../drill';
import { RULE_PRESETS } from '../rules';
import { createSeededRng, getHiLoValue } from '../shoe';
import type { Card } from '../types';

describe('counting drills & strategy drill generator', () => {
  it('detects cancelling pairs (+1 and -1) accurately', () => {
    const cards: Card[] = [
      { rank: '5', suit: 'spades' },
      { rank: '8', suit: 'hearts' },
      { rank: 'K', suit: 'clubs' },
    ];
    expect(findCancellingPair(cards)).toEqual([0, 2]);

    const noCancel: Card[] = [
      { rank: '2', suit: 'spades' },
      { rank: '6', suit: 'hearts' },
      { rank: '7', suit: 'clubs' },
    ];
    expect(findCancellingPair(noCancel)).toBeNull();
  });

  it('computes accurate running count across speed count steps', () => {
    const drill = generateSpeedCountDrill(2, 10, 6, createSeededRng(123));
    expect(drill.steps.length).toBe(10);
    expect(drill.totalCards).toBe(20);
    const manualRc = drill.steps
      .flatMap((s) => s.cards)
      .reduce((sum, c) => sum + getHiLoValue(c.rank), 0);
    expect(drill.finalRunningCount).toBe(manualRc);
  });

  it('guarantees 52-card countdown shown + held-back cards balance to 0', () => {
    const drill = generateCountdown52Drill(2, true, createSeededRng(55));
    expect(drill.deck.length).toBe(52);
    const heldSum = drill.remainingCards.reduce((sum, c) => sum + getHiLoValue(c.rank), 0);
    expect(drill.expectedCountAtStop + heldSum).toBe(0);
  });

  it('generates and grades True Count estimation drills accurately', () => {
    const q = generateTrueCountQuestion(6, 'floor', createSeededRng(77));
    expect(q.expectedDecksRemaining).toBeGreaterThanOrEqual(0.5);
    expect(q.expectedDecksRemaining).toBeLessThanOrEqual(6);

    const exact = gradeTrueCountAnswer(q, q.expectedDecksRemaining, q.expectedTrueCount);
    expect(exact.fullyCorrect).toBe(true);
    expect(exact.formulaText).toContain('floor');

    const wrong = gradeTrueCountAnswer(q, q.expectedDecksRemaining, q.expectedTrueCount + 2);
    expect(wrong.fullyCorrect).toBe(false);
    expect(wrong.decksCorrect).toBe(true);
    expect(wrong.trueCountCorrect).toBe(false);
  });

  it('generates valid strategy drill hands across all categories including weak spots', () => {
    const rules = RULE_PRESETS.vegas_strip_6d.config;
    const rng = createSeededRng(101);
    const fakeStats = { S18_vs_9: { correct: 1, missed: 5 } };

    for (const cat of ['all', 'hard', 'soft', 'pairs', 'weak_spots'] as const) {
      const hand = generateStrategyDrillHand(cat, rules, fakeStats, rng);
      expect(hand.playerCards.length).toBe(2);
      expect(hand.legalActions).toContain(hand.advice.resolvedAction);
      expect(hand.advice.explanation.length).toBeGreaterThan(20);
    }
  });
});

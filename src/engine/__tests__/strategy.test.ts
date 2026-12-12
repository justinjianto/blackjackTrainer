import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from '../rules';
import { UPCARD_KEYS } from '../shoe';
import {
  buildStrategyCharts,
  getExplanation,
  getInsuranceAdvice,
  getOptimalPlay,
  resolveChartCode,
} from '../strategy';
import type { Card, PlayerAction, Rank, RulesConfig, UpcardKey } from '../types';

const card = (rank: Rank): Card => ({ rank, suit: 'hearts' });

const ALL_ACTIONS: PlayerAction[] = ['HIT', 'STAND', 'DOUBLE', 'SPLIT', 'SURRENDER'];
const THREE_CARD_ACTIONS: PlayerAction[] = ['HIT', 'STAND'];

describe('Basic Strategy — published charts & rule variations', () => {
  it('matches all 6 H17 vs S17 differences for 6-deck Vegas shoes', () => {
    const s17 = RULE_PRESETS.vegas_s17_6d.config;
    const h17 = RULE_PRESETS.vegas_strip_6d.config;

    // 1. Hard 11 vs A: Hit in 6D S17, Double in 6D H17
    expect(getOptimalPlay([card('6'), card('5')], 'A', s17, ALL_ACTIONS).resolvedAction).toBe('HIT');
    expect(getOptimalPlay([card('6'), card('5')], 'A', h17, ALL_ACTIONS).resolvedAction).toBe('DOUBLE');

    // 2. Hard 15 vs A: Hit in S17, Surrender in H17
    expect(getOptimalPlay([card('10'), card('5')], 'A', s17, ALL_ACTIONS).resolvedAction).toBe('HIT');
    expect(getOptimalPlay([card('10'), card('5')], 'A', h17, ALL_ACTIONS).resolvedAction).toBe('SURRENDER');

    // 3. Hard 17 vs A: Stand in S17, Surrender in H17
    expect(getOptimalPlay([card('10'), card('7')], 'A', s17, ALL_ACTIONS).resolvedAction).toBe('STAND');
    expect(getOptimalPlay([card('10'), card('7')], 'A', h17, ALL_ACTIONS).resolvedAction).toBe('SURRENDER');

    // 4. Soft 18 (A,7) vs 2: Stand in S17, Double in H17
    expect(getOptimalPlay([card('A'), card('7')], '2', s17, ALL_ACTIONS).resolvedAction).toBe('STAND');
    expect(getOptimalPlay([card('A'), card('7')], '2', h17, ALL_ACTIONS).resolvedAction).toBe('DOUBLE');

    // 5. Soft 19 (A,8) vs 6: Stand in S17, Double in H17
    expect(getOptimalPlay([card('A'), card('8')], '6', s17, ALL_ACTIONS).resolvedAction).toBe('STAND');
    expect(getOptimalPlay([card('A'), card('8')], '6', h17, ALL_ACTIONS).resolvedAction).toBe('DOUBLE');

    // 6. Pair 8,8 vs A: Split in S17, Surrender in H17 (with LS)
    expect(getOptimalPlay([card('8'), card('8')], 'A', s17, ALL_ACTIONS).resolvedAction).toBe('SPLIT');
    expect(getOptimalPlay([card('8'), card('8')], 'A', h17, ALL_ACTIONS).resolvedAction).toBe('SURRENDER');
  });

  it('respects DAS on vs off for 2,2, 3,3, 4,4, and 6,6', () => {
    const withDas = RULE_PRESETS.vegas_strip_6d.config;
    const noDas: RulesConfig = { ...withDas, doubleAfterSplit: false };

    // 2,2 vs 2,3
    expect(getOptimalPlay([card('2'), card('2')], '2', withDas, ALL_ACTIONS).resolvedAction).toBe('SPLIT');
    expect(getOptimalPlay([card('2'), card('2')], '2', noDas, ALL_ACTIONS).resolvedAction).toBe('HIT');
    expect(getOptimalPlay([card('2'), card('2')], '4', noDas, ALL_ACTIONS).resolvedAction).toBe('SPLIT');

    // 3,3 vs 2,3
    expect(getOptimalPlay([card('3'), card('3')], '3', withDas, ALL_ACTIONS).resolvedAction).toBe('SPLIT');
    expect(getOptimalPlay([card('3'), card('3')], '3', noDas, ALL_ACTIONS).resolvedAction).toBe('HIT');

    // 4,4 vs 5,6
    expect(getOptimalPlay([card('4'), card('4')], '5', withDas, ALL_ACTIONS).resolvedAction).toBe('SPLIT');
    expect(getOptimalPlay([card('4'), card('4')], '5', noDas, ALL_ACTIONS).resolvedAction).toBe('HIT');
    expect(getOptimalPlay([card('4'), card('4')], '6', withDas, ALL_ACTIONS).resolvedAction).toBe('SPLIT');
    expect(getOptimalPlay([card('4'), card('4')], '6', noDas, ALL_ACTIONS).resolvedAction).toBe('HIT');

    // 6,6 vs 2
    expect(getOptimalPlay([card('6'), card('6')], '2', withDas, ALL_ACTIONS).resolvedAction).toBe('SPLIT');
    expect(getOptimalPlay([card('6'), card('6')], '2', noDas, ALL_ACTIONS).resolvedAction).toBe('HIT');
  });

  it('respects Late Surrender off fallbacks (Rh->HIT, Rs->STAND, Rp->SPLIT)', () => {
    const noLs: RulesConfig = { ...RULE_PRESETS.vegas_strip_6d.config, lateSurrender: false };
    const legalNoLs: PlayerAction[] = ['HIT', 'STAND', 'DOUBLE', 'SPLIT'];

    expect(getOptimalPlay([card('10'), card('6')], '10', noLs, legalNoLs).resolvedAction).toBe('HIT');
    expect(getOptimalPlay([card('10'), card('5')], 'A', noLs, legalNoLs).resolvedAction).toBe('HIT');
    expect(getOptimalPlay([card('10'), card('7')], 'A', noLs, legalNoLs).resolvedAction).toBe('STAND');
    expect(getOptimalPlay([card('8'), card('8')], 'A', noLs, legalNoLs).resolvedAction).toBe('SPLIT');
  });

  it('resolves 3-card fallbacks cleanly (Ds->STAND, Dh->HIT, Rh->HIT)', () => {
    const h17 = RULE_PRESETS.vegas_strip_6d.config;

    // 3-card Soft 18 (A, 2, 5) vs 6 -> Ds falls back to STAND
    const soft18 = getOptimalPlay([card('A'), card('2'), card('5')], '6', h17, THREE_CARD_ACTIONS);
    expect(soft18.resolvedAction).toBe('STAND');
    expect(soft18.fallbackNote).toBeTruthy();

    // 3-card Hard 11 (4, 3, 4) vs 6 -> Dh falls back to HIT
    const hard11 = getOptimalPlay([card('4'), card('3'), card('4')], '6', h17, THREE_CARD_ACTIONS);
    expect(hard11.resolvedAction).toBe('HIT');

    // 3-card Hard 16 (6, 4, 6) vs 10 -> Rh falls back to HIT
    const hard16 = getOptimalPlay([card('6'), card('4'), card('6')], '10', h17, THREE_CARD_ACTIONS);
    expect(hard16.resolvedAction).toBe('HIT');
  });

  it('falls back to Hard total when a pair cannot be split (e.g. max 4 split hands)', () => {
    const h17 = RULE_PRESETS.vegas_strip_6d.config;
    const noSplitActions: PlayerAction[] = ['HIT', 'STAND', 'DOUBLE'];

    // 8,8 vs 6 when split is illegal -> Hard 16 vs 6 -> STAND
    const res = getOptimalPlay([card('8'), card('8')], '6', h17, noSplitActions, true);
    expect(res.resolvedAction).toBe('STAND');

    // 8,8 vs 10 when split & surrender are illegal -> Hard 16 vs 10 -> HIT
    const res10 = getOptimalPlay([card('8'), card('8')], '10', h17, noSplitActions, true);
    expect(res10.resolvedAction).toBe('HIT');
  });

  it('applies 2-deck and 1-deck rule-delta overlays accurately', () => {
    const ddH17 = RULE_PRESETS.vegas_double_deck.config;
    const ddS17: RulesConfig = { ...ddH17, dealerHitsSoft17: false };
    const sdH17: RulesConfig = { ...ddH17, decks: 1 };

    // 2D: 9 vs 2 -> Double; 11 vs A -> Double in 2D H17, Hit in 2D S17; Soft 18 vs A -> Hit in both 2D H17 & S17
    expect(getOptimalPlay([card('5'), card('4')], '2', ddH17, ALL_ACTIONS).resolvedAction).toBe('DOUBLE');
    expect(getOptimalPlay([card('6'), card('5')], 'A', ddH17, ALL_ACTIONS).resolvedAction).toBe('DOUBLE');
    expect(getOptimalPlay([card('6'), card('5')], 'A', ddS17, ALL_ACTIONS).resolvedAction).toBe('HIT');
    expect(getOptimalPlay([card('A'), card('7')], 'A', ddS17, ALL_ACTIONS).resolvedAction).toBe('HIT');
    expect(getOptimalPlay([card('A'), card('7')], 'A', ddH17, ALL_ACTIONS).resolvedAction).toBe('HIT');

    // 1D: 8 vs 5,6 -> Double; A,6 vs 2 -> Double; 7,7 vs 8 -> Split (DAS); 1D S17 11 vs A -> Double, Soft 18 vs A -> Stand
    const sdS17: RulesConfig = { ...sdH17, dealerHitsSoft17: false };
    expect(getOptimalPlay([card('5'), card('3')], '6', sdH17, ALL_ACTIONS).resolvedAction).toBe('DOUBLE');
    expect(getOptimalPlay([card('A'), card('6')], '2', sdH17, ALL_ACTIONS).resolvedAction).toBe('DOUBLE');
    expect(getOptimalPlay([card('7'), card('7')], '8', sdH17, ALL_ACTIONS).resolvedAction).toBe('SPLIT');
    expect(getOptimalPlay([card('6'), card('5')], 'A', sdS17, ALL_ACTIONS).resolvedAction).toBe('DOUBLE');
    expect(getOptimalPlay([card('A'), card('7')], 'A', sdS17, ALL_ACTIONS).resolvedAction).toBe('STAND');
  });

  it('upholds strict anti-hallucination invariants across all presets and all cells', () => {
    const ruleVariants: RulesConfig[] = [
      RULE_PRESETS.vegas_strip_6d.config,
      RULE_PRESETS.vegas_s17_6d.config,
      RULE_PRESETS.vegas_double_deck.config,
      { ...RULE_PRESETS.vegas_strip_6d.config, doubleAfterSplit: false, lateSurrender: false },
      { ...RULE_PRESETS.vegas_strip_6d.config, decks: 1 },
    ];

    for (const rules of ruleVariants) {
      const charts = buildStrategyCharts(rules);

      // Every Hard 5..21 x 2..A exists
      for (let h = 5; h <= 21; h++) {
        for (const up of UPCARD_KEYS) {
          expect(charts.hard[h][up]).toBeDefined();
          if (h <= 7) expect(charts.hard[h][up]).toBe('H');
          if (h >= 18) expect(charts.hard[h][up]).toBe('S');
        }
      }

      // Every Soft 13..21 x 2..A exists; Soft 20-21 always Stand
      for (let s = 13; s <= 21; s++) {
        for (const up of UPCARD_KEYS) {
          expect(charts.soft[s][up]).toBeDefined();
          if (s >= 20) expect(charts.soft[s][up]).toBe('S');
        }
      }

      // Pairs invariants: never split 5s or 10s, always split Aces
      for (const up of UPCARD_KEYS) {
        expect(charts.pairs['5'][up]).not.toBe('P');
        expect(charts.pairs['5'][up]).not.toBe('Ph');
        expect(charts.pairs['10'][up]).toBe('S');
        expect(charts.pairs['A'][up]).toBe('P');
      }

      // Every resolved action from getOptimalPlay must be in legalActions and have a non-empty explanation
      const legalForRules: PlayerAction[] = rules.lateSurrender
        ? ['HIT', 'STAND', 'DOUBLE', 'SPLIT', 'SURRENDER']
        : ['HIT', 'STAND', 'DOUBLE', 'SPLIT'];

      const samplePairs: UpcardKey[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A'];
      for (const p of samplePairs) {
        const rank: Rank = p === '10' ? 'K' : p;
        for (const up of UPCARD_KEYS) {
          const advice = getOptimalPlay([card(rank), card(rank)], up, rules, legalForRules);
          expect(legalForRules).toContain(advice.resolvedAction);
          expect(advice.explanation.length).toBeGreaterThan(20);
        }
      }
    }

    // Basic Strategy ALWAYS declines insurance
    expect(getInsuranceAdvice().optimalAction).toBe('DECLINE_INSURANCE');
  });

  it('never claims Hard 12+ cannot bust and gives accurate explanations across all hard totals', () => {
    const ruleVariants: RulesConfig[] = [
      RULE_PRESETS.vegas_strip_6d.config,
      RULE_PRESETS.vegas_s17_6d.config,
      RULE_PRESETS.vegas_double_deck.config,
      { ...RULE_PRESETS.vegas_strip_6d.config, doubleAfterSplit: false, lateSurrender: false },
      { ...RULE_PRESETS.vegas_strip_6d.config, decks: 1 },
    ];

    for (const rules of ruleVariants) {
      const charts = buildStrategyCharts(rules);
      const legalForRules: PlayerAction[] = rules.lateSurrender
        ? ['HIT', 'STAND', 'DOUBLE', 'SPLIT', 'SURRENDER']
        : ['HIT', 'STAND', 'DOUBLE', 'SPLIT'];

      for (let h = 12; h <= 21; h++) {
        for (const up of UPCARD_KEYS) {
          const code = charts.hard[h][up];
          const { action } = resolveChartCode(code, legalForRules, rules);
          const explanation = getExplanation('hard', h, up, action, rules);
          expect(explanation.toLowerCase()).not.toContain('cannot bust');
          expect(explanation.toLowerCase()).not.toContain('always hit');
        }
      }
    }

    // Specific check: Hard 12 vs 7-A gives a hitting explanation mentioning 10-values busting 12
    const h17 = RULE_PRESETS.vegas_strip_6d.config;
    for (const up of ['7', '8', '9', '10', 'A'] as UpcardKey[]) {
      const advice = getOptimalPlay([card('10'), card('2')], up, h17, ALL_ACTIONS);
      expect(advice.resolvedAction).toBe('HIT');
      expect(advice.explanation).toContain(`Hit Hard 12 vs. ${up}`);
      expect(advice.explanation.toLowerCase()).not.toContain('cannot bust');
    }
  });
});

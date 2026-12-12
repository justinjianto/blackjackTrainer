import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from '../rules';
import { UPCARD_KEYS } from '../shoe';
import {
  buildStrategyCharts,
  getDealerBustPct,
  getExplanation,
  getHardBustPct,
  getInsuranceAdvice,
  getMemoryRule,
  getMistakeFeedback,
  getOptimalPlay,
  resolveChartCode,
} from '../strategy';
import type { Card, DeckCount, PlayerAction, Rank, RulesConfig } from '../types';

const card = (rank: Rank): Card => ({ rank, suit: 'hearts' });

function allRulePermutations(): RulesConfig[] {
  const base = RULE_PRESETS.vegas_strip_6d.config;
  const out: RulesConfig[] = [];
  for (const decks of [1, 2, 6, 8] as DeckCount[]) {
    for (const dealerHitsSoft17 of [true, false]) {
      for (const doubleAfterSplit of [true, false]) {
        for (const lateSurrender of [true, false]) {
          out.push({
            ...base,
            decks,
            dealerHitsSoft17,
            doubleAfterSplit,
            lateSurrender,
          });
        }
      }
    }
  }
  return out;
}

describe('Exhaustive Explanation, Coaching & Chart Audit', () => {
  const allRules = allRulePermutations();

  it('verifies getDealerBustPct matches independent probability solver within 1% for every upcard (S17 & H17)', () => {
    const vals = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
    const prob: Record<number, number> = {
      2: 1 / 13, 3: 1 / 13, 4: 1 / 13, 5: 1 / 13, 6: 1 / 13,
      7: 1 / 13, 8: 1 / 13, 9: 1 / 13, 10: 4 / 13, 11: 1 / 13,
    };
    function add(t: number, s: boolean, c: number) {
      let nt = t + c;
      let ns = s;
      if (c === 11) {
        if (nt > 21) nt -= 10;
        else ns = true;
      }
      if (nt > 21 && ns) {
        nt -= 10;
        ns = false;
      }
      return { t: nt, s: ns };
    }

    for (const h17 of [false, true]) {
      const memo = new Map<string, number>();
      function bustProb(t: number, s: boolean): number {
        if (t > 21) return 1;
        if (!(t < 17 || (h17 && t === 17 && s))) return 0;
        const k = `${t}_${s}`;
        const cached = memo.get(k);
        if (cached !== undefined) return cached;
        let b = 0;
        for (const c of vals) {
          const n = add(t, s, c);
          b += prob[c] * bustProb(n.t, n.s);
        }
        memo.set(k, b);
        return b;
      }

      for (const up of UPCARD_KEYS) {
        const uv = up === 'A' ? 11 : Number(up);
        const us = up === 'A';
        const norm = up === '10' ? 1 - prob[11] : up === 'A' ? 1 - prob[10] : 1;
        let exact = 0;
        for (const hole of vals) {
          if (up === '10' && hole === 11) continue;
          if (up === 'A' && hole === 10) continue;
          const n = add(uv, us, hole);
          exact += (prob[hole] / norm) * bustProb(n.t, n.s);
        }
        const reported = getDealerBustPct(up, h17);
        expect(Math.abs(reported - exact * 100)).toBeLessThan(1.0);
      }
    }
  });

  it('verifies getHardBustPct is exact for all hard totals 4..21', () => {
    for (let t = 4; t <= 11; t++) {
      expect(getHardBustPct(t)).toBe(0);
    }
    expect(getHardBustPct(12)).toBe(31); // 4/13
    expect(getHardBustPct(13)).toBe(38); // 5/13
    expect(getHardBustPct(14)).toBe(46); // 6/13
    expect(getHardBustPct(15)).toBe(54); // 7/13
    expect(getHardBustPct(16)).toBe(62); // 8/13
    expect(getHardBustPct(17)).toBe(69); // 9/13
    expect(getHardBustPct(18)).toBe(77); // 10/13
    expect(getHardBustPct(19)).toBe(85); // 11/13
    expect(getHardBustPct(20)).toBe(92); // 12/13
    expect(getHardBustPct(21)).toBe(100);
  });

  it('guarantees Strategy Chart merged UI rows never hide differing cells across all 32 rule sets', () => {
    for (const rules of allRules) {
      const charts = buildStrategyCharts(rules);
      // Hard 18..21 must always be identical (so "18+" or "17+" when 17===18 is lossless)
      for (let h = 19; h <= 21; h++) {
        expect(charts.hard[h]).toEqual(charts.hard[18]);
      }
      // Hard 5..7 must always be identical (so "5-7" or "5-8" when 8===7 is lossless)
      for (let h = 5; h <= 6; h++) {
        expect(charts.hard[h]).toEqual(charts.hard[7]);
      }
    }
  });

  it('audits EVERY reachable explanation, memoryRule, and mistakeFeedback across all 32 rule sets', () => {
    const checkCommon = (text: string, context: string, rules: RulesConfig) => {
      expect(text.trim().length, `Empty text for ${context}`).toBeGreaterThan(20);
      expect(text, `Undefined/NaN in ${context}: ${text}`).not.toMatch(/undefined|NaN|null/);
      if (!rules.dealerHitsSoft17) {
        expect(text, `Mentioned H17 under S17 in ${context}: ${text}`).not.toMatch(/\bH17\b/);
      }
      if (rules.dealerHitsSoft17) {
        expect(text, `Mentioned S17 under H17 in ${context}: ${text}`).not.toMatch(/\bS17\b/);
      }
      if (rules.decks !== 1) {
        expect(text, `Mentioned 1D/Single Deck under ${rules.decks}D in ${context}: ${text}`).not.toMatch(
          /\b(1D|1-deck|Single Deck)\b/i
        );
      }
    };

    const checkActionAlignment = (
      explanation: string,
      action: PlayerAction,
      context: string
    ) => {
      const lower = explanation.toLowerCase();
      if (action === 'HIT') {
        expect(lower, `HIT explanation starts with wrong verb (${context}): ${explanation}`).not.toMatch(
          /^(stand|double|split|surrender|always stand)/
        );
      } else if (action === 'STAND') {
        expect(lower, `STAND explanation starts with wrong verb (${context}): ${explanation}`).not.toMatch(
          /^(hit|double|split|surrender|always hit)/
        );
      } else if (action === 'DOUBLE') {
        expect(lower, `DOUBLE explanation misses doubling (${context}): ${explanation}`).toMatch(/double|doubling/);
      } else if (action === 'SPLIT') {
        expect(lower, `SPLIT explanation misses splitting (${context}): ${explanation}`).toMatch(/split/);
        expect(lower, `SPLIT explanation says never split (${context}): ${explanation}`).not.toContain('never split');
      } else if (action === 'SURRENDER') {
        expect(lower, `SURRENDER explanation misses surrender (${context}): ${explanation}`).toMatch(/surrender/);
      }
    };

    for (const rules of allRules) {
      const charts = buildStrategyCharts(rules);
      const legal2Card: PlayerAction[] = rules.lateSurrender
        ? ['HIT', 'STAND', 'DOUBLE', 'SPLIT', 'SURRENDER']
        : ['HIT', 'STAND', 'DOUBLE', 'SPLIT'];
      const legal3Card: PlayerAction[] = ['HIT', 'STAND'];

      // 1. All Hard totals 5..21 (2-card and 3-card fallbacks)
      for (let h = 5; h <= 21; h++) {
        const mem = getMemoryRule('hard', h, rules);
        checkCommon(mem, `${rules.decks}D Hard ${h} memoryRule`, rules);

        for (const up of UPCARD_KEYS) {
          const code = charts.hard[h][up];
          for (const legal of [legal2Card, legal3Card]) {
            const { action } = resolveChartCode(code, legal, rules);
            const ctx = `${rules.decks}D ${rules.dealerHitsSoft17 ? 'H17' : 'S17'} Hard ${h} vs ${up} (${action})`;
            const exp = getExplanation('hard', h, up, action, rules);
            checkCommon(exp, ctx, rules);
            checkActionAlignment(exp, action, ctx);

            // Hard 12+ MUST NEVER claim you cannot bust or "always hit"
            if (h >= 12) {
              expect(exp.toLowerCase(), `False cannot-bust claim on ${ctx}: ${exp}`).not.toMatch(
                /cannot bust|can't bust|bust-free|unbustable|zero bust risk|always hit/
              );
            }
            // In 1D, Hard 8 vs 5/6 doubles on 2 cards so must not say "always hit"
            if (h === 8 && rules.decks === 1 && (up === '5' || up === '6')) {
              expect(exp.toLowerCase(), `False always-hit on 1D Hard 8 vs ${up}: ${exp}`).not.toContain('always hit');
            }

            // Verify every wrong legal action produces valid mistake feedback
            for (const wrong of legal) {
              if (wrong === action || wrong === 'SPLIT') continue;
              const fb = getMistakeFeedback('hard', h, up, wrong, action, rules);
              checkCommon(fb, `${ctx} mistake=${wrong}`, rules);
              if (h >= 12) {
                expect(fb.toLowerCase(), `False cannot-bust in mistake feedback (${ctx} wrong=${wrong}): ${fb}`).not.toMatch(
                  /cannot bust|can't bust|bust-free/
                );
              }
            }
          }
        }
      }

      // 2. All Soft totals 13..21 (2-card and 3-card fallbacks)
      for (let s = 13; s <= 21; s++) {
        const mem = getMemoryRule('soft', s, rules);
        checkCommon(mem, `${rules.decks}D Soft ${s} memoryRule`, rules);

        for (const up of UPCARD_KEYS) {
          const code = charts.soft[s][up];
          for (const legal of [legal2Card, legal3Card]) {
            const { action } = resolveChartCode(code, legal, rules);
            const ctx = `${rules.decks}D ${rules.dealerHitsSoft17 ? 'H17' : 'S17'} Soft ${s} vs ${up} (${action})`;
            const exp = getExplanation('soft', s, up, action, rules);
            checkCommon(exp, ctx, rules);
            checkActionAlignment(exp, action, ctx);

            for (const wrong of legal) {
              if (wrong === action || wrong === 'SPLIT') continue;
              const fb = getMistakeFeedback('soft', s, up, wrong, action, rules);
              checkCommon(fb, `${ctx} mistake=${wrong}`, rules);
            }
          }
        }
      }

      // 3. All Pairs 2..A (2-card with split, and no-split fallback via getOptimalPlay)
      for (const p of UPCARD_KEYS) {
        const mem = getMemoryRule('pair', p, rules);
        checkCommon(mem, `${rules.decks}D Pair ${p},${p} memoryRule`, rules);
        const rank: Rank = p === '10' ? 'K' : p;

        for (const up of UPCARD_KEYS) {
          for (const legal of [legal2Card, ['HIT', 'STAND', 'DOUBLE'] as PlayerAction[]]) {
            const advice = getOptimalPlay([card(rank), card(rank)], up, rules, legal, !legal.includes('SPLIT'));
            const ctx = `${rules.decks}D ${rules.dealerHitsSoft17 ? 'H17' : 'S17'} Pair ${p},${p} vs ${up} (${advice.resolvedAction})`;
            checkCommon(advice.explanation, ctx, rules);
            checkCommon(advice.memoryRule, `${ctx} memoryRule`, rules);
            checkActionAlignment(advice.explanation, advice.resolvedAction, ctx);

            for (const wrong of legal) {
              if (wrong === advice.resolvedAction) continue;
              const fb = getMistakeFeedback(
                advice.category,
                advice.handKey,
                up,
                wrong,
                advice.resolvedAction,
                rules
              );
              checkCommon(fb, `${ctx} mistake=${wrong}`, rules);
            }
          }
        }
      }
    }

    // 4. Insurance advice check
    const ins = getInsuranceAdvice();
    expect(ins.explanation.length).toBeGreaterThan(40);
    expect(ins.mistakeFeedback.length).toBeGreaterThan(40);
    expect(ins.memoryRule.length).toBeGreaterThan(20);
  });
});

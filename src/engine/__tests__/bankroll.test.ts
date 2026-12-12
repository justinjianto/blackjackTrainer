import { describe, expect, it } from 'vitest';
import {
  computeCountingPlan,
  computeRecreationalPlan,
  getRecommendedBet,
  getTrueCountDistribution,
  runBankrollSimulation,
  type BankrollPlannerInput,
} from '../bankroll';
import { RULE_PRESETS } from '../rules';

const BASE_INPUT: BankrollPlannerInput = {
  bankroll: 5000,
  unitSize: 25,
  tableMax: 500,
  handsPerHour: 70,
  sessionHours: 3,
  stopLossUnits: 20,
  winGoalUnits: 25,
  spreadPreset: '1_8',
  kellyFraction: 0.5,
};

describe('Bankroll Planner & Simulator Engine', () => {
  it('computes recreational session swings, hourly cost, and bankroll health accurately', () => {
    const rules = RULE_PRESETS.vegas_strip_6d.config;
    const plan = computeRecreationalPlan(BASE_INPUT, rules);

    expect(plan.totalUnits).toBe(200);
    expect(plan.handsPerSession).toBe(210);
    expect(plan.healthRating).toBe('comfortable');
    expect(plan.expectedHourlyLoss).toBeGreaterThan(0);
    expect(plan.expectedSessionNet).toBeLessThan(0);
    expect(plan.sessionOneSd).toBeGreaterThan(300);
    expect(plan.sessionRange68[0]).toBeLessThan(plan.expectedSessionNet);
    expect(plan.sessionRange68[1]).toBeGreaterThan(plan.expectedSessionNet);
    expect(plan.sessionRange95[0]).toBeLessThan(plan.sessionRange68[0]);
    expect(plan.sessionRange95[1]).toBeGreaterThan(plan.sessionRange68[1]);

    // Underfunded session check (10 units)
    const tight = computeRecreationalPlan({ ...BASE_INPUT, bankroll: 250, unitSize: 25 }, rules);
    expect(tight.healthRating).toBe('underfunded');
    expect(tight.recommendedSessionUnit).toBeLessThan(25);
  });

  it('normalizes True Count distributions to 1.0 across all deck/penetration configs', () => {
    for (const rules of Object.values(RULE_PRESETS).map((p) => p.config)) {
      const dist = getTrueCountDistribution(rules);
      const sum = dist.reduce((acc, r) => acc + r.freq, 0);
      expect(sum).toBeCloseTo(1.0, 6);
    }
  });

  it('shows positive EV & falling Risk of Ruin with larger bankroll under 3:2 Hi-Lo, and flags 6:5 as unprofitable', () => {
    const s17 = RULE_PRESETS.vegas_s17_6d.config;
    const smallBr = computeCountingPlan({ ...BASE_INPUT, bankroll: 5000, unitSize: 25, spreadPreset: '1_12' }, s17);
    const largeBr = computeCountingPlan({ ...BASE_INPUT, bankroll: 25000, unitSize: 25, spreadPreset: '1_12' }, s17);

    expect(smallBr.isProfitable).toBe(true);
    expect(smallBr.evPerHour).toBeGreaterThan(0);
    expect(smallBr.n0Hands).toBeGreaterThan(0);
    expect(largeBr.riskOfRuinPct).toBeLessThan(smallBr.riskOfRuinPct);

    // 6:5 payout destroys Hi-Lo profitability even with 1-12 spread
    const rules65 = { ...RULE_PRESETS.vegas_strip_6d.config, blackjackPayout: '6:5' as const };
    const plan65 = computeCountingPlan({ ...BASE_INPUT, bankroll: 20000, spreadPreset: '1_12' }, rules65);
    expect(plan65.isProfitable).toBe(false);
    expect(plan65.riskOfRuinPct).toBe(100);
    expect(plan65.warningNote).toContain('6:5');
  });

  it('sizes live recommended bets safely within table max and bankroll', () => {
    const s17 = RULE_PRESETS.vegas_s17_6d.config;

    // Negative / neutral count -> stays at 1u
    const tc0 = getRecommendedBet({
      bankroll: 10000,
      trueCount: 0,
      rules: s17,
      unitSize: 25,
      tableMax: 500,
      spreadPreset: '1_8',
      kellyFraction: 0.5,
      mode: 'hilo_spread',
    });
    expect(tc0.bet).toBe(25);

    // TC +4 under 1-8 spread -> 6u = $150
    const tc4 = getRecommendedBet({
      bankroll: 10000,
      trueCount: 4,
      rules: s17,
      unitSize: 25,
      tableMax: 500,
      spreadPreset: '1_8',
      kellyFraction: 0.5,
      mode: 'hilo_spread',
    });
    expect(tc4.bet).toBe(150);

    // Kelly bet respects bankroll cap and scales up with TC
    const kLow = getRecommendedBet({
      bankroll: 10000,
      trueCount: 2,
      rules: s17,
      unitSize: 25,
      tableMax: 500,
      spreadPreset: '1_12',
      kellyFraction: 0.5,
      mode: 'kelly_hilo',
    });
    const kHigh = getRecommendedBet({
      bankroll: 10000,
      trueCount: 5,
      rules: s17,
      unitSize: 25,
      tableMax: 500,
      spreadPreset: '1_12',
      kellyFraction: 0.5,
      mode: 'kelly_hilo',
    });
    expect(kHigh.bet).toBeGreaterThan(kLow.bet);
    expect(kHigh.bet).toBeLessThanOrEqual(500);

    // Never exceeds current bankroll
    const lowBr = getRecommendedBet({
      bankroll: 40,
      trueCount: 5,
      rules: s17,
      unitSize: 25,
      tableMax: 500,
      spreadPreset: '1_12',
      kellyFraction: 1,
      mode: 'hilo_spread',
    });
    expect(lowBr.bet).toBeLessThanOrEqual(40);
  });

  it('runs deterministic real-engine bankroll simulations across all 5 strategies with stop-loss/win-goal', () => {
    const rules = RULE_PRESETS.vegas_strip_6d.config;
    const report = runBankrollSimulation({
      rules,
      startingBankroll: 2000,
      unitSize: 25,
      tableMax: 500,
      spreadPreset: '1_8',
      kellyFraction: 0.5,
      handsPerSession: 120,
      numSessions: 24,
      strategies: ['flat', 'hilo_spread', 'kelly_hilo', 'martingale', 'progression_1326'],
      seed: 1234,
    });

    expect(report.results).toHaveLength(5);
    expect(report.xAxisHands[0]).toBe(0);
    expect(report.xAxisHands[report.xAxisHands.length - 1]).toBe(120);

    for (const r of report.results) {
      expect(r.medianPath).toHaveLength(report.xAxisHands.length);
      expect(r.medianPath[0]).toBe(2000);
      expect(r.samplePaths.length).toBeGreaterThan(0);
      expect(r.avgBetSize).toBeGreaterThanOrEqual(25);
      expect(r.takeaway.length).toBeGreaterThan(20);
    }

    // Martingale should escalate max bet higher than Flat 1u
    const flat = report.results.find((r) => r.strategyId === 'flat')!;
    const mart = report.results.find((r) => r.strategyId === 'martingale')!;
    expect(mart.maxBetHit).toBeGreaterThan(flat.maxBetHit);

    // Stop-loss enforcement keeps sessions bounded near stop floor
    const guarded = runBankrollSimulation({
      rules,
      startingBankroll: 2000,
      unitSize: 25,
      tableMax: 500,
      spreadPreset: '1_8',
      kellyFraction: 0.5,
      handsPerSession: 150,
      numSessions: 20,
      strategies: ['flat'],
      enforceStopLoss: true,
      stopLossUnits: 15, // floor = $1,625
      enforceWinGoal: true,
      winGoalUnits: 15, // ceiling = $2,375
      seed: 42,
    });
    const flatGuarded = guarded.results[0];
    expect(flatGuarded.ruinRatePct).toBe(0);
    // Final bankrolls shouldn't fall far below floor (at most one split/double swing past stop-loss)
    expect(flatGuarded.medianEndingBankroll).toBeGreaterThan(1400);
  });
});

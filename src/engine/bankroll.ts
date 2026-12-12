import { estimateHouseEdgePct } from './rules';
import { createSeededRng, getShoeMetrics } from './shoe';
import { getOptimalPlay } from './strategy';
import { createInitialTableState, getLegalActions, MIN_BET, transitionTable } from './table';
import type {
  BettingStrategyId,
  KellyFraction,
  RulesConfig,
  SpreadPresetId,
} from './types';

export const SINGLE_HAND_SD = 1.15;
export const SINGLE_HAND_VARIANCE = SINGLE_HAND_SD * SINGLE_HAND_SD; // ~1.3225
export const EDGE_GAIN_PER_TC = 0.005; // ~+0.50% per True Count point in Hi-Lo

export interface BankrollPlannerInput {
  bankroll: number;
  unitSize: number;
  tableMax: number;
  handsPerHour: number;
  sessionHours: number;
  stopLossUnits: number;
  winGoalUnits: number;
  spreadPreset: SpreadPresetId;
  kellyFraction: KellyFraction;
}

export interface RecreationalPlanResult {
  totalUnits: number;
  houseEdgePct: number;
  handsPerSession: number;
  expectedHourlyLoss: number;
  expectedSessionNet: number;
  sessionOneSd: number;
  sessionRange68: [number, number];
  sessionRange95: [number, number];
  recommendedSessionUnit: number;
  recommendedTripUnit: number;
  stopLossAmount: number;
  winGoalAmount: number;
  healthRating: 'comfortable' | 'tight' | 'underfunded';
  healthSummary: string;
}

export interface SpreadRampRow {
  tcLabel: string;
  tc: number;
  frequencyPct: number;
  edgePct: number;
  spreadUnits: number;
  spreadBet: number;
  kellyBet: number;
}

export interface CountingPlanResult {
  baseHouseEdgePct: number;
  isProfitable: boolean;
  avgBetUnits: number;
  avgBetDollars: number;
  evPerHandPct: number; // relative to average bet
  evPerHour: number;
  hourlySd: number;
  riskOfRuinPct: number;
  n0Hands: number | null;
  recommendedSafeUnitFor5PctRor: number | null;
  ramp: SpreadRampRow[];
  warningNote: string | null;
}

export interface StrategyMeta {
  id: BettingStrategyId;
  name: string;
  shortName: string;
  category: 'recreational' | 'counting' | 'progression';
  color: string;
  description: string;
}

export const BETTING_STRATEGIES: Record<BettingStrategyId, StrategyMeta> = {
  flat: {
    id: 'flat',
    name: 'Flat Betting (1u)',
    shortName: 'Flat 1u',
    category: 'recreational',
    color: '#34d399', // emerald-400
    description: 'Bet 1 base unit every hand. Lowest variance for recreational play.',
  },
  hilo_spread: {
    id: 'hilo_spread',
    name: 'Hi-Lo Bet Spread',
    shortName: 'Hi-Lo Spread',
    category: 'counting',
    color: '#fbbf24', // amber-400
    description: 'Ramp your bet smoothly with the live Hi-Lo True Count to press positive-edge shoes.',
  },
  kelly_hilo: {
    id: 'kelly_hilo',
    name: 'Fractional Kelly (Hi-Lo)',
    shortName: 'Kelly Hi-Lo',
    category: 'counting',
    color: '#38bdf8', // sky-400
    description: 'Dynamically sizes bets to a fraction of current bankroll × TC advantage, reducing Risk of Ruin.',
  },
  martingale: {
    id: 'martingale',
    name: 'Martingale (2× on Loss)',
    shortName: 'Martingale',
    category: 'progression',
    color: '#fb7185', // rose-400
    description: 'Double after every loss until a win (capped by table max/bankroll). Wins many small sessions, blows up hard.',
  },
  progression_1326: {
    id: 'progression_1326',
    name: '1-3-2-6 Positive Progression',
    shortName: '1-3-2-6',
    category: 'progression',
    color: '#c084fc', // purple-400
    description: 'Step through 1u → 3u → 2u → 6u on consecutive wins, resetting on any loss. Same long-run EV as flat betting.',
  },
};

export const SPREAD_RAMPS: Record<SpreadPresetId, { label: string; maxUnits: number; multByTc: Record<number, number> }> = {
  '1_6': {
    label: '1–6 Spread (Conservative / 2D)',
    maxUnits: 6,
    multByTc: { [-2]: 1, [-1]: 1, 0: 1, 1: 1, 2: 2, 3: 4, 4: 5, 5: 6, 6: 6 },
  },
  '1_8': {
    label: '1–8 Spread (Standard Vegas)',
    maxUnits: 8,
    multByTc: { [-2]: 1, [-1]: 1, 0: 1, 1: 1, 2: 2, 3: 4, 4: 6, 5: 8, 6: 8 },
  },
  '1_12': {
    label: '1–12 Spread (Aggressive 6D Shoe)',
    maxUnits: 12,
    multByTc: { [-2]: 1, [-1]: 1, 0: 1, 1: 2, 2: 4, 3: 6, 4: 8, 5: 10, 6: 12 },
  },
};

export function roundToChip(amount: number, minBet = MIN_BET): number {
  const rounded = Math.round(amount / 5) * 5;
  return Math.max(minBet, rounded);
}

export function getSpreadMultiplier(trueCount: number, spreadPreset: SpreadPresetId): number {
  const ramp = SPREAD_RAMPS[spreadPreset].multByTc;
  if (trueCount <= -2) return ramp[-2];
  if (trueCount >= 6) return ramp[6];
  return ramp[Math.trunc(trueCount)] ?? 1;
}

export function estimatePlayerEdgeAtTrueCount(trueCount: number, rules: RulesConfig): number {
  const baseHouseEdge = estimateHouseEdgePct(rules) / 100;
  return -baseHouseEdge + trueCount * EDGE_GAIN_PER_TC;
}

/**
 * Returns an educational Hi-Lo True Count frequency distribution for TC buckets -2..+6
 * calibrated to standard multi-deck/pitch blackjack penetration. Sums to 1.0.
 */
export function getTrueCountDistribution(rules: RulesConfig): { tc: number; tcLabel: string; freq: number }[] {
  // Base 6-deck 75% penetration frequencies
  const base: { tc: number; tcLabel: string; freq: number }[] = [
    { tc: -2, tcLabel: '≤ -2', freq: 0.22 },
    { tc: -1, tcLabel: '-1', freq: 0.15 },
    { tc: 0, tcLabel: '0', freq: 0.36 },
    { tc: 1, tcLabel: '+1', freq: 0.12 },
    { tc: 2, tcLabel: '+2', freq: 0.07 },
    { tc: 3, tcLabel: '+3', freq: 0.04 },
    { tc: 4, tcLabel: '+4', freq: 0.022 },
    { tc: 5, tcLabel: '+5', freq: 0.011 },
    { tc: 6, tcLabel: '≥ +6', freq: 0.007 },
  ];

  // Deeper penetration and fewer decks widen the True Count tails
  const penFactor = 0.75 + ((rules.penetration - 0.5) / 0.35) * 0.5; // ~0.75 at 50%, ~1.11 at 75%, ~1.25 at 85%
  const deckFactor = rules.decks === 1 ? 1.25 : rules.decks === 2 ? 1.12 : 1.0;
  const tailScale = penFactor * deckFactor;

  const adjusted = base.map((b) => {
    if (b.tc === 0) return { ...b };
    const distance = Math.abs(b.tc);
    const scale = 1 + (tailScale - 1) * Math.min(1.5, distance * 0.35);
    return { ...b, freq: Math.max(0.002, b.freq * scale) };
  });

  const sum = adjusted.reduce((acc, row) => acc + row.freq, 0);
  return adjusted.map((row) => ({ ...row, freq: row.freq / sum }));
}

export function getRecommendedBet(params: {
  bankroll: number;
  trueCount: number;
  rules: RulesConfig;
  unitSize: number;
  tableMax: number;
  spreadPreset: SpreadPresetId;
  kellyFraction: KellyFraction;
  mode: 'flat' | 'hilo_spread' | 'kelly_hilo';
}): { bet: number; reason: string; edgePct: number } {
  const { bankroll, trueCount, rules, unitSize, tableMax, spreadPreset, kellyFraction, mode } = params;
  const maxAllowed = Math.min(tableMax, bankroll);
  const edge = estimatePlayerEdgeAtTrueCount(trueCount, rules);
  const edgePct = Math.round(edge * 1000) / 10;

  if (bankroll < MIN_BET) {
    return { bet: 0, reason: 'Bankroll below table minimum.', edgePct };
  }

  const baseUnit = Math.min(roundToChip(unitSize, MIN_BET), maxAllowed);

  if (mode === 'flat') {
    return {
      bet: baseUnit,
      reason: `Flat 1-unit bet (${baseUnit >= unitSize ? '1u' : 'capped by bankroll'})`,
      edgePct,
    };
  }

  if (mode === 'hilo_spread') {
    const mult = getSpreadMultiplier(trueCount, spreadPreset);
    const target = Math.min(roundToChip(unitSize * mult, MIN_BET), maxAllowed);
    return {
      bet: target,
      reason:
        mult === 1
          ? `TC ${trueCount >= 0 ? `+${trueCount}` : trueCount}: table min (1u) while edge is ≤ 0`
          : `TC +${trueCount}: ${mult}u ramp (${SPREAD_RAMPS[spreadPreset].maxUnits}u max spread)`,
      edgePct,
    };
  }

  // Fractional Kelly Hi-Lo
  if (edge <= 0) {
    return {
      bet: baseUnit,
      reason: `TC ${trueCount >= 0 ? `+${trueCount}` : trueCount} (${edgePct.toFixed(1)}% edge): wait at table min (1u)`,
      edgePct,
    };
  }

  const maxSpreadDollars = unitSize * SPREAD_RAMPS[spreadPreset].maxUnits;
  const rawKelly = bankroll * (edge / SINGLE_HAND_VARIANCE) * kellyFraction;
  const clamped = Math.max(baseUnit, Math.min(rawKelly, maxSpreadDollars, maxAllowed));
  const bet = Math.min(roundToChip(clamped, MIN_BET), maxAllowed);
  const kellyLabel = kellyFraction === 1 ? 'Full' : kellyFraction === 0.5 ? 'Half' : 'Quarter';
  return {
    bet,
    reason: `TC +${trueCount} (+${edgePct.toFixed(1)}% edge): ${kellyLabel}-Kelly size`,
    edgePct,
  };
}

export function computeRecreationalPlan(
  input: BankrollPlannerInput,
  rules: RulesConfig
): RecreationalPlanResult {
  const bankroll = Math.max(MIN_BET, input.bankroll);
  const unitSize = Math.max(MIN_BET, input.unitSize);
  const totalUnits = Math.round((bankroll / unitSize) * 10) / 10;
  const houseEdgePct = estimateHouseEdgePct(rules);
  const houseEdge = houseEdgePct / 100;

  const handsPerSession = Math.max(10, Math.round(input.handsPerHour * input.sessionHours));
  const expectedHourlyLoss = Math.round(input.handsPerHour * unitSize * houseEdge * 100) / 100;
  const expectedSessionNet = Math.round(-handsPerSession * unitSize * houseEdge * 100) / 100;
  const sessionOneSd = Math.round(SINGLE_HAND_SD * unitSize * Math.sqrt(handsPerSession));

  const sessionRange68: [number, number] = [
    Math.round(expectedSessionNet - sessionOneSd),
    Math.round(expectedSessionNet + sessionOneSd),
  ];
  const sessionRange95: [number, number] = [
    Math.round(expectedSessionNet - 2 * sessionOneSd),
    Math.round(expectedSessionNet + 2 * sessionOneSd),
  ];

  const recommendedSessionUnit = Math.max(MIN_BET, Math.floor(bankroll / 30 / 5) * 5 || MIN_BET);
  const recommendedTripUnit = Math.max(MIN_BET, Math.floor(bankroll / 100 / 5) * 5 || MIN_BET);
  const stopLossAmount = Math.min(bankroll, input.stopLossUnits * unitSize);
  const winGoalAmount = input.winGoalUnits * unitSize;

  let healthRating: RecreationalPlanResult['healthRating'];
  let healthSummary: string;
  if (totalUnits >= 40) {
    healthRating = 'comfortable';
    healthSummary = `Solid cushion (${totalUnits} units). Normal downswings won't easily wipe out your session.`;
  } else if (totalUnits >= 20) {
    healthRating = 'tight';
    healthSummary = `Playable for a single session (${totalUnits} units), though a 1.5–2 SD cold streak can test your stop-loss.`;
  } else {
    healthRating = 'underfunded';
    healthSummary = `High bust risk (${totalUnits} units). Drop your base unit to $${recommendedSessionUnit} (30+ units) to survive normal variance.`;
  }

  return {
    totalUnits,
    houseEdgePct,
    handsPerSession,
    expectedHourlyLoss,
    expectedSessionNet,
    sessionOneSd,
    sessionRange68,
    sessionRange95,
    recommendedSessionUnit,
    recommendedTripUnit,
    stopLossAmount,
    winGoalAmount,
    healthRating,
    healthSummary,
  };
}

export function computeCountingPlan(
  input: BankrollPlannerInput,
  rules: RulesConfig
): CountingPlanResult {
  const bankroll = Math.max(MIN_BET, input.bankroll);
  const unitSize = Math.max(MIN_BET, input.unitSize);
  const tableMax = Math.max(unitSize, input.tableMax);
  const baseHouseEdgePct = estimateHouseEdgePct(rules);
  const dist = getTrueCountDistribution(rules);

  let avgBetUnits = 0;
  let evPerHandUnits = 0;
  let variancePerHandUnits = 0;

  const ramp: SpreadRampRow[] = dist.map((bucket) => {
    const edge = estimatePlayerEdgeAtTrueCount(bucket.tc, rules);
    const rawMult = getSpreadMultiplier(bucket.tc, input.spreadPreset);
    const cappedSpreadBet = Math.min(roundToChip(unitSize * rawMult, MIN_BET), tableMax);
    const effMult = cappedSpreadBet / unitSize;

    const kellyRec = getRecommendedBet({
      bankroll,
      trueCount: bucket.tc,
      rules,
      unitSize,
      tableMax,
      spreadPreset: input.spreadPreset,
      kellyFraction: input.kellyFraction,
      mode: 'kelly_hilo',
    });

    avgBetUnits += bucket.freq * effMult;
    evPerHandUnits += bucket.freq * effMult * edge;
    variancePerHandUnits += bucket.freq * effMult * effMult * SINGLE_HAND_VARIANCE;

    return {
      tcLabel: bucket.tcLabel,
      tc: bucket.tc,
      frequencyPct: Math.round(bucket.freq * 1000) / 10,
      edgePct: Math.round(edge * 1000) / 10,
      spreadUnits: Math.round(effMult * 10) / 10,
      spreadBet: cappedSpreadBet,
      kellyBet: kellyRec.bet,
    };
  });

  const isProfitable = evPerHandUnits > 0;
  const avgBetDollars = Math.round(avgBetUnits * unitSize * 100) / 100;
  const evPerHandPct = Math.round((evPerHandUnits / Math.max(0.01, avgBetUnits)) * 10000) / 100;
  const evPerHour = Math.round(evPerHandUnits * unitSize * input.handsPerHour * 100) / 100;
  const hourlySd = Math.round(Math.sqrt(variancePerHandUnits) * unitSize * Math.sqrt(input.handsPerHour));

  const bankrollUnits = bankroll / unitSize;
  let riskOfRuinPct = 100;
  let n0Hands: number | null = null;
  let recommendedSafeUnitFor5PctRor: number | null = null;

  if (isProfitable) {
    const rawRor = Math.exp((-2 * evPerHandUnits * bankrollUnits) / variancePerHandUnits);
    riskOfRuinPct = Math.round(Math.max(0.01, Math.min(100, rawRor * 100)) * 10) / 10;
    n0Hands = Math.round(variancePerHandUnits / (evPerHandUnits * evPerHandUnits));

    // Solve exp(-2 * EV * B_u / Var) = 0.05 -> B_u = -ln(0.05) * Var / (2 * EV)
    const reqUnitsFor5Pct = (-Math.log(0.05) * variancePerHandUnits) / (2 * evPerHandUnits);
    recommendedSafeUnitFor5PctRor = Math.max(MIN_BET, Math.floor(bankroll / reqUnitsFor5Pct / 5) * 5 || MIN_BET);
  }

  let warningNote: string | null = null;
  if (rules.blackjackPayout === '6:5') {
    warningNote =
      '6:5 blackjack adds +1.39% house edge, making Hi-Lo counting unprofitable even with a 1–12 spread. Switch to a 3:2 table in Stats & Rules!';
  } else if (!isProfitable) {
    warningNote =
      'With current table rules and spread, your average EV is still negative. Use a wider spread (1–8 or 1–12), deeper penetration, or better rules (3:2 / S17).';
  } else if (riskOfRuinPct > 15) {
    warningNote = `High Risk of Ruin (${riskOfRuinPct}%). Lower your base unit to ~$${recommendedSafeUnitFor5PctRor} or increase your bankroll to stay under 5% RoR.`;
  }

  return {
    baseHouseEdgePct,
    isProfitable,
    avgBetUnits: Math.round(avgBetUnits * 100) / 100,
    avgBetDollars,
    evPerHandPct,
    evPerHour,
    hourlySd,
    riskOfRuinPct,
    n0Hands,
    recommendedSafeUnitFor5PctRor,
    ramp,
    warningNote,
  };
}

export interface SimulationParams {
  rules: RulesConfig;
  startingBankroll: number;
  unitSize: number;
  tableMax: number;
  spreadPreset: SpreadPresetId;
  kellyFraction: KellyFraction;
  handsPerSession: number;
  numSessions: number;
  strategies: BettingStrategyId[];
  enforceStopLoss?: boolean;
  stopLossUnits?: number;
  enforceWinGoal?: boolean;
  winGoalUnits?: number;
  seed?: number;
}

export interface StrategySimulationResult {
  strategyId: BettingStrategyId;
  medianPath: number[];
  samplePaths: number[][];
  avgEndingBankroll: number;
  medianEndingBankroll: number;
  avgNetProfit: number;
  ruinRatePct: number;
  winSessionRatePct: number;
  avgMaxDrawdownPct: number;
  empiricalEvPct: number;
  avgBetSize: number;
  maxBetHit: number;
  takeaway: string;
}

export interface BankrollSimulationReport {
  handsPerSession: number;
  numSessions: number;
  startingBankroll: number;
  xAxisHands: number[];
  results: StrategySimulationResult[];
}

const PROGRESSION_1326 = [1, 3, 2, 6] as const;

function pickStrategyTakeaway(res: Omit<StrategySimulationResult, 'takeaway'>, rules: RulesConfig): string {
  switch (res.strategyId) {
    case 'flat':
      return `Baseline control: lowest variance (${res.avgMaxDrawdownPct}% avg drawdown) with ${res.empiricalEvPct >= 0 ? '+' : ''}${res.empiricalEvPct}% empirical EV on these rules.`;
    case 'hilo_spread':
      return rules.blackjackPayout === '6:5'
        ? 'Even ramping bets with True Count cannot overcome a 6:5 payout penalty.'
        : `Ramping with True Count raises avg bet to $${res.avgBetSize} and shifts EV to ${res.empiricalEvPct >= 0 ? '+' : ''}${res.empiricalEvPct}% (with bigger short-term swings).`;
    case 'kelly_hilo':
      return `Resizes bets dynamically with your live bankroll & TC edge — keeping ruin rate at ${res.ruinRatePct}% while capturing positive-count value.`;
    case 'martingale':
      return `Classic Martingale illusion: won ${res.winSessionRatePct}% of short sessions, but doubling after losses hit up to $${res.maxBetHit}/hand (${res.avgMaxDrawdownPct}% avg drawdown, ${res.ruinRatePct}% ruin).`;
    case 'progression_1326':
      return `1-3-2-6 feels disciplined on streaks, yet long-run EV (${res.empiricalEvPct >= 0 ? '+' : ''}${res.empiricalEvPct}%) stays anchored to the house edge—progressions only reshape variance.`;
  }
}

/**
 * Runs real blackjack hands through the actual table state machine (`transitionTable`)
 * and `getOptimalPlay` so bankroll comparisons reflect genuine splits, doubles,
 * blackjacks, surrenders, and Hi-Lo shoe composition.
 */
export function runBankrollSimulation(params: SimulationParams): BankrollSimulationReport {
  const {
    rules,
    startingBankroll,
    unitSize,
    tableMax,
    spreadPreset,
    kellyFraction,
    handsPerSession,
    numSessions,
    strategies,
    enforceStopLoss = false,
    stopLossUnits = 20,
    enforceWinGoal = false,
    winGoalUnits = 25,
    seed = 2026,
  } = params;

  const samplePoints = Math.min(handsPerSession, 50);
  const stepInterval = Math.max(1, Math.floor(handsPerSession / samplePoints));
  const xAxisHands: number[] = [0];
  for (let h = stepInterval; h < handsPerSession; h += stepInterval) {
    xAxisHands.push(h);
  }
  if (xAxisHands[xAxisHands.length - 1] !== handsPerSession) {
    xAxisHands.push(handsPerSession);
  }

  const stopFloor = enforceStopLoss ? Math.max(0, startingBankroll - stopLossUnits * unitSize) : 0;
  const winCeiling = enforceWinGoal ? startingBankroll + winGoalUnits * unitSize : Infinity;

  const results: StrategySimulationResult[] = strategies.map((strategyId) => {
    const endingBankrolls: number[] = [];
    const allPaths: number[][] = [];
    let ruinCount = 0;
    let winSessionCount = 0;
    let totalMaxDrawdownPct = 0;
    let totalWagered = 0;
    let totalNet = 0;
    let totalHandsPlayed = 0;
    let maxBetHit = 0;

    for (let s = 0; s < numSessions; s++) {
      // Same per-session RNG seed across strategies for apples-to-apples comparison
      const rng = createSeededRng(seed + s * 7919);
      let state = createInitialTableState(rules, startingBankroll, undefined, rng);

      let martingaleMult = 1;
      let progStep = 0;
      let peakBankroll = startingBankroll;
      let maxDrawdownPct = 0;

      const path: number[] = [startingBankroll];
      let nextSampleIdx = 1;
      let stopped = false;

      for (let h = 1; h <= handsPerSession; h++) {
        if (!stopped) {
          if (state.bankroll < MIN_BET) {
            stopped = true;
          } else if (enforceStopLoss && state.bankroll <= stopFloor) {
            stopped = true;
          } else if (enforceWinGoal && state.bankroll >= winCeiling) {
            stopped = true;
          }
        }

        if (!stopped) {
          const metrics = getShoeMetrics(state.shoe, 0, rules.trueCountMethod);
          let targetBet = unitSize;

          if (strategyId === 'flat') {
            targetBet = unitSize;
          } else if (strategyId === 'hilo_spread') {
            targetBet = getRecommendedBet({
              bankroll: state.bankroll,
              trueCount: metrics.trueCount,
              rules,
              unitSize,
              tableMax,
              spreadPreset,
              kellyFraction,
              mode: 'hilo_spread',
            }).bet;
          } else if (strategyId === 'kelly_hilo') {
            targetBet = getRecommendedBet({
              bankroll: state.bankroll,
              trueCount: metrics.trueCount,
              rules,
              unitSize,
              tableMax,
              spreadPreset,
              kellyFraction,
              mode: 'kelly_hilo',
            }).bet;
          } else if (strategyId === 'martingale') {
            targetBet = unitSize * martingaleMult;
          } else if (strategyId === 'progression_1326') {
            targetBet = unitSize * PROGRESSION_1326[progStep];
          }

          const clampedBet = Math.max(
            MIN_BET,
            Math.min(Math.floor(state.bankroll), tableMax, Math.floor(targetBet))
          );

          if (clampedBet > maxBetHit) maxBetHit = clampedBet;

          state = transitionTable(state, { type: 'SET_BET', amount: clampedBet }, rng);
          state = transitionTable(state, { type: 'DEAL' }, rng);

          if (state.phase === 'INSURANCE') {
            state = transitionTable(state, { type: 'DECLINE_INSURANCE' }, rng);
          }

          let safety = 0;
          while (state.phase === 'PLAYER_TURN' && safety < 40) {
            safety++;
            const legal = getLegalActions(state);
            const hand = state.playerHands[state.activeHandIndex];
            const advice = getOptimalPlay(
              hand.cards,
              state.dealerCards[0],
              rules,
              legal,
              hand.isFromSplit
            );
            state = transitionTable(state, { type: 'PLAYER_ACTION', action: advice.resolvedAction }, rng);
          }

          const roundWagered = state.playerHands.reduce((sum, ph) => sum + ph.bet, 0);
          totalWagered += roundWagered;
          totalNet += state.lastRoundNet;
          totalHandsPlayed += 1;

          // Update progression trackers based on round net
          if (state.lastRoundNet > 0) {
            martingaleMult = 1;
            progStep = (progStep + 1) % PROGRESSION_1326.length;
          } else if (state.lastRoundNet < 0) {
            martingaleMult = Math.min(64, martingaleMult * 2);
            progStep = 0;
          }

          if (state.bankroll > peakBankroll) {
            peakBankroll = state.bankroll;
          } else if (peakBankroll > 0) {
            const dd = ((peakBankroll - state.bankroll) / peakBankroll) * 100;
            if (dd > maxDrawdownPct) maxDrawdownPct = dd;
          }

          state = transitionTable(state, { type: 'NEW_ROUND' }, rng);
        }

        if (nextSampleIdx < xAxisHands.length && h === xAxisHands[nextSampleIdx]) {
          path.push(Math.round(state.bankroll));
          nextSampleIdx++;
        }
      }

      while (path.length < xAxisHands.length) {
        path.push(Math.round(state.bankroll));
      }

      if (state.bankroll < MIN_BET) ruinCount++;
      if (state.bankroll > startingBankroll) winSessionCount++;
      totalMaxDrawdownPct += maxDrawdownPct;
      endingBankrolls.push(state.bankroll);
      allPaths.push(path);
    }

    const sortedEnds = [...endingBankrolls].sort((a, b) => a - b);
    const mid = Math.floor(sortedEnds.length / 2);
    const medianEndingBankroll = Math.round(
      sortedEnds.length % 2 === 0 ? (sortedEnds[mid - 1] + sortedEnds[mid]) / 2 : sortedEnds[mid]
    );
    const avgEndingBankroll = Math.round(
      endingBankrolls.reduce((a, b) => a + b, 0) / Math.max(1, numSessions)
    );

    const medianPath = xAxisHands.map((_, idx) => {
      const vals = allPaths.map((p) => p[idx]).sort((a, b) => a - b);
      const m = Math.floor(vals.length / 2);
      return Math.round(vals.length % 2 === 0 ? (vals[m - 1] + vals[m]) / 2 : vals[m]);
    });

    const baseRes = {
      strategyId,
      medianPath,
      samplePaths: allPaths.slice(0, 4),
      avgEndingBankroll,
      medianEndingBankroll,
      avgNetProfit: Math.round(avgEndingBankroll - startingBankroll),
      ruinRatePct: Math.round((ruinCount / Math.max(1, numSessions)) * 1000) / 10,
      winSessionRatePct: Math.round((winSessionCount / Math.max(1, numSessions)) * 1000) / 10,
      avgMaxDrawdownPct: Math.round((totalMaxDrawdownPct / Math.max(1, numSessions)) * 10) / 10,
      empiricalEvPct:
        totalWagered > 0 ? Math.round((totalNet / totalWagered) * 10000) / 100 : 0,
      avgBetSize:
        totalHandsPlayed > 0 ? Math.round(totalWagered / totalHandsPlayed) : unitSize,
      maxBetHit,
    };

    return {
      ...baseRes,
      takeaway: pickStrategyTakeaway(baseRes, rules),
    };
  });

  return {
    handsPerSession,
    numSessions,
    startingBankroll,
    xAxisHands,
    results,
  };
}

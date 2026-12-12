export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank =
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K'
  | 'A';

export type UpcardKey = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'A';

export interface Card {
  rank: Rank;
  suit: Suit;
}

export interface HandEvaluation {
  total: number;
  isSoft: boolean;
  isBlackjack: boolean;
  isBust: boolean;
  isPair: boolean;
  pairValue: UpcardKey | null;
}

export type HandOutcome = 'blackjack' | 'win' | 'loss' | 'push' | 'surrender';

export interface PlayerHand {
  id: string;
  cards: Card[];
  bet: number;
  isFromSplit: boolean;
  isSplitAce: boolean;
  isDoubled: boolean;
  isSurrendered: boolean;
  isStood: boolean;
  outcome?: HandOutcome;
  payout?: number;
}

export type DeckCount = 1 | 2 | 6 | 8;
export type BlackjackPayout = '3:2' | '6:5';
export type TrueCountMethod = 'floor' | 'truncate';
export type RulePresetId = 'vegas_strip_6d' | 'vegas_s17_6d' | 'vegas_double_deck' | 'custom';

export interface RulesConfig {
  presetId: RulePresetId;
  decks: DeckCount;
  dealerHitsSoft17: boolean;
  blackjackPayout: BlackjackPayout;
  doubleAfterSplit: boolean;
  lateSurrender: boolean;
  resplitAces: boolean;
  maxSplitHands: number;
  penetration: number;
  trueCountMethod: TrueCountMethod;
}

export interface ShoeState {
  cards: Card[];
  totalCards: number;
  dealtCount: number;
  cutCardAt: number;
  runningCount: number;
  needsReshuffle: boolean;
}

export type TablePhase =
  | 'BETTING'
  | 'INSURANCE'
  | 'PLAYER_TURN'
  | 'DEALER_TURN'
  | 'SETTLEMENT';

export type PlayerAction = 'HIT' | 'STAND' | 'DOUBLE' | 'SPLIT' | 'SURRENDER';
export type InsuranceAction = 'TAKE_INSURANCE' | 'DECLINE_INSURANCE';
export type DecisionAction = PlayerAction | InsuranceAction;

export type ChartCode = 'H' | 'S' | 'P' | 'Ph' | 'Dh' | 'Ds' | 'Rh' | 'Rs' | 'Rp';

export interface StrategyAdvice {
  chartCode: ChartCode;
  resolvedAction: PlayerAction;
  category: 'hard' | 'soft' | 'pair';
  handKey: number | UpcardKey;
  matchupKey: string;
  handLabel: string;
  explanation: string;
  memoryRule: string;
  fallbackNote?: string;
}

export interface TableState {
  phase: TablePhase;
  rules: RulesConfig;
  shoe: ShoeState;
  bankroll: number;
  currentBet: number;
  lastBet: number;
  dealerCards: Card[];
  dealerHoleRevealed: boolean;
  playerHands: PlayerHand[];
  activeHandIndex: number;
  insuranceBet: number;
  insuranceOffered: boolean;
  insuranceWon: boolean | null;
  roundNumber: number;
  justReshuffled: boolean;
  lastRoundNet: number;
}

export type DrillCategory = 'all' | 'hard' | 'soft' | 'pairs' | 'weak_spots';

export interface MatchupStat {
  correct: number;
  missed: number;
  lastMissedAt?: number;
}

export interface MistakeSnapshot {
  timestamp: number;
  matchupKey: string;
  handLabel: string;
  dealerUpcard: UpcardKey;
  chosenAction: string;
  optimalAction: string;
  source: 'table' | 'drill';
}

export interface CountingDrillRecord {
  timestamp: number;
  drillType: 'speed' | 'countdown_52' | 'true_count';
  correct: boolean;
  durationMs: number;
  cardsSeen: number;
  errorDelta?: number;
}

export type BettingStrategyId =
  | 'flat'
  | 'hilo_spread'
  | 'kelly_hilo'
  | 'martingale'
  | 'progression_1326';

export type SpreadPresetId = '1_6' | '1_8' | '1_12';
export type KellyFraction = 1 | 0.5 | 0.25;

export interface BankrollPlanPreferences {
  mode: 'recreational' | 'counting';
  unitSize: number;
  tableMax: number;
  spreadPreset: SpreadPresetId;
  kellyFraction: KellyFraction;
  stopLossUnits: number;
  winGoalUnits: number;
  showBetAdvisorOnTable: boolean;
}

export interface UserPreferences {
  coachMode: boolean;
  showCountHud: boolean;
  countCheckInterval: number; // 0 = off, 5, or 10 rounds
  bankrollPlan: BankrollPlanPreferences;
}

export interface UserProfile {
  schemaVersion: 1;
  rules: RulesConfig;
  bankroll: number;
  preferences: UserPreferences;
  strategyStats: Record<string, MatchupStat>;
  recentMistakes: MistakeSnapshot[];
  countingStats: {
    totalDrills: number;
    totalCorrect: number;
    bestCountdown52Ms: number | null;
    recentRuns: CountingDrillRecord[];
  };
}

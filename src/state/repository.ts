import { DEFAULT_RULES } from '../engine/rules';
import type {
  BankrollPlanPreferences,
  CountingDrillRecord,
  MistakeSnapshot,
  RulesConfig,
  UserPreferences,
  UserProfile,
} from '../engine/types';

export const MAX_RECENT_MISTAKES = 50;
export const MAX_RECENT_COUNTING_RUNS = 50;
export const DEFAULT_BANKROLL = 1000;

export const DEFAULT_BANKROLL_PLAN: BankrollPlanPreferences = {
  mode: 'recreational',
  unitSize: 25,
  tableMax: 500,
  spreadPreset: '1_8',
  kellyFraction: 0.5,
  stopLossUnits: 20,
  winGoalUnits: 25,
  showBetAdvisorOnTable: true,
};

export function createDefaultProfile(): UserProfile {
  return {
    schemaVersion: 1,
    rules: { ...DEFAULT_RULES },
    bankroll: DEFAULT_BANKROLL,
    preferences: {
      coachMode: true,
      showCountHud: false,
      countCheckInterval: 0,
      bankrollPlan: { ...DEFAULT_BANKROLL_PLAN },
    },
    strategyStats: {},
    recentMistakes: [],
    countingStats: {
      totalDrills: 0,
      totalCorrect: 0,
      bestCountdown52Ms: null,
      recentRuns: [],
    },
  };
}

/**
 * Async persistence boundary (Repository Pattern).
 * v1: LocalStorageRepository (offline, strictly bounded < 50 KB).
 * v2: Swap to ApiRepository (e.g. FastAPI + Postgres) without touching engine or UI.
 */
export interface ProgressRepository {
  loadProfile(): Promise<UserProfile>;
  saveProfile(profile: UserProfile): Promise<void>;
  saveRules(rules: RulesConfig): Promise<UserProfile>;
  saveBankroll(bankroll: number): Promise<UserProfile>;
  savePreferences(prefs: UserPreferences): Promise<UserProfile>;
  recordStrategyDecision(
    matchupKey: string,
    correct: boolean,
    mistake?: MistakeSnapshot
  ): Promise<UserProfile>;
  recordCountingResult(record: CountingDrillRecord): Promise<UserProfile>;
  resetStats(): Promise<UserProfile>;
  exportJson(): Promise<string>;
  importJson(payload: string): Promise<UserProfile>;
}

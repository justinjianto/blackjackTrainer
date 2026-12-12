import { DEFAULT_RULES } from '../engine/rules';
import type {
  CountingDrillRecord,
  DeckCount,
  MistakeSnapshot,
  RulesConfig,
  UserPreferences,
  UserProfile,
} from '../engine/types';
import {
  createDefaultProfile,
  DEFAULT_BANKROLL,
  DEFAULT_BANKROLL_PLAN,
  MAX_RECENT_COUNTING_RUNS,
  MAX_RECENT_MISTAKES,
  type ProgressRepository,
} from './repository';

export const STORAGE_KEY = 'blackjack_trainer_profile_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const VALID_DECKS: readonly DeckCount[] = [1, 2, 6, 8];

export function validateAndSanitizeProfile(raw: unknown): UserProfile {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid profile JSON: expected an object.');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    throw new Error(`Unsupported profile schemaVersion: ${String(obj.schemaVersion)}`);
  }

  const def = createDefaultProfile();

  const rawRules = (obj.rules ?? {}) as Record<string, unknown>;
  const decks = VALID_DECKS.includes(rawRules.decks as DeckCount)
    ? (rawRules.decks as DeckCount)
    : DEFAULT_RULES.decks;
  const rules: RulesConfig = {
    presetId:
      rawRules.presetId === 'vegas_strip_6d' ||
      rawRules.presetId === 'vegas_s17_6d' ||
      rawRules.presetId === 'vegas_double_deck' ||
      rawRules.presetId === 'custom'
        ? rawRules.presetId
        : DEFAULT_RULES.presetId,
    decks,
    dealerHitsSoft17:
      typeof rawRules.dealerHitsSoft17 === 'boolean'
        ? rawRules.dealerHitsSoft17
        : DEFAULT_RULES.dealerHitsSoft17,
    blackjackPayout:
      rawRules.blackjackPayout === '3:2' || rawRules.blackjackPayout === '6:5'
        ? rawRules.blackjackPayout
        : DEFAULT_RULES.blackjackPayout,
    doubleAfterSplit:
      typeof rawRules.doubleAfterSplit === 'boolean'
        ? rawRules.doubleAfterSplit
        : DEFAULT_RULES.doubleAfterSplit,
    lateSurrender:
      typeof rawRules.lateSurrender === 'boolean'
        ? rawRules.lateSurrender
        : DEFAULT_RULES.lateSurrender,
    resplitAces:
      typeof rawRules.resplitAces === 'boolean'
        ? rawRules.resplitAces
        : DEFAULT_RULES.resplitAces,
    maxSplitHands:
      typeof rawRules.maxSplitHands === 'number' && rawRules.maxSplitHands >= 2 && rawRules.maxSplitHands <= 4
        ? Math.floor(rawRules.maxSplitHands)
        : DEFAULT_RULES.maxSplitHands,
    penetration:
      typeof rawRules.penetration === 'number' && rawRules.penetration >= 0.5 && rawRules.penetration <= 0.85
        ? rawRules.penetration
        : DEFAULT_RULES.penetration,
    trueCountMethod:
      rawRules.trueCountMethod === 'floor' || rawRules.trueCountMethod === 'truncate'
        ? rawRules.trueCountMethod
        : 'floor',
  };

  const bankroll =
    typeof obj.bankroll === 'number' && Number.isFinite(obj.bankroll) && obj.bankroll >= 0
      ? Math.round(obj.bankroll * 100) / 100
      : DEFAULT_BANKROLL;

  const rawPrefs = (obj.preferences ?? {}) as Record<string, unknown>;
  const rawPlan = (rawPrefs.bankrollPlan ?? {}) as Record<string, unknown>;
  const bankrollPlan = {
    mode: rawPlan.mode === 'counting' ? ('counting' as const) : ('recreational' as const),
    unitSize:
      typeof rawPlan.unitSize === 'number' && rawPlan.unitSize >= 5 && rawPlan.unitSize <= 5000
        ? Math.floor(rawPlan.unitSize)
        : DEFAULT_BANKROLL_PLAN.unitSize,
    tableMax:
      typeof rawPlan.tableMax === 'number' && rawPlan.tableMax >= 25 && rawPlan.tableMax <= 50000
        ? Math.floor(rawPlan.tableMax)
        : DEFAULT_BANKROLL_PLAN.tableMax,
    spreadPreset:
      rawPlan.spreadPreset === '1_6' || rawPlan.spreadPreset === '1_8' || rawPlan.spreadPreset === '1_12'
        ? rawPlan.spreadPreset
        : DEFAULT_BANKROLL_PLAN.spreadPreset,
    kellyFraction:
      rawPlan.kellyFraction === 1 || rawPlan.kellyFraction === 0.5 || rawPlan.kellyFraction === 0.25
        ? rawPlan.kellyFraction
        : DEFAULT_BANKROLL_PLAN.kellyFraction,
    stopLossUnits:
      typeof rawPlan.stopLossUnits === 'number' && rawPlan.stopLossUnits >= 5 && rawPlan.stopLossUnits <= 500
        ? Math.floor(rawPlan.stopLossUnits)
        : DEFAULT_BANKROLL_PLAN.stopLossUnits,
    winGoalUnits:
      typeof rawPlan.winGoalUnits === 'number' && rawPlan.winGoalUnits >= 5 && rawPlan.winGoalUnits <= 500
        ? Math.floor(rawPlan.winGoalUnits)
        : DEFAULT_BANKROLL_PLAN.winGoalUnits,
    showBetAdvisorOnTable:
      typeof rawPlan.showBetAdvisorOnTable === 'boolean'
        ? rawPlan.showBetAdvisorOnTable
        : DEFAULT_BANKROLL_PLAN.showBetAdvisorOnTable,
  };

  const preferences: UserPreferences = {
    coachMode: typeof rawPrefs.coachMode === 'boolean' ? rawPrefs.coachMode : def.preferences.coachMode,
    showCountHud:
      typeof rawPrefs.showCountHud === 'boolean' ? rawPrefs.showCountHud : def.preferences.showCountHud,
    countCheckInterval:
      typeof rawPrefs.countCheckInterval === 'number' && rawPrefs.countCheckInterval >= 0
        ? Math.floor(rawPrefs.countCheckInterval)
        : 0,
    bankrollPlan,
  };

  const strategyStats: UserProfile['strategyStats'] = {};
  if (obj.strategyStats && typeof obj.strategyStats === 'object') {
    for (const [k, v] of Object.entries(obj.strategyStats as Record<string, unknown>)) {
      if (v && typeof v === 'object') {
        const s = v as Record<string, unknown>;
        const correct = typeof s.correct === 'number' && s.correct >= 0 ? Math.floor(s.correct) : 0;
        const missed = typeof s.missed === 'number' && s.missed >= 0 ? Math.floor(s.missed) : 0;
        strategyStats[k] = {
          correct,
          missed,
          lastMissedAt: typeof s.lastMissedAt === 'number' ? s.lastMissedAt : undefined,
        };
      }
    }
  }

  const recentMistakes = Array.isArray(obj.recentMistakes)
    ? (obj.recentMistakes.slice(0, MAX_RECENT_MISTAKES) as MistakeSnapshot[])
    : [];

  const rawCounting = (obj.countingStats ?? {}) as Record<string, unknown>;
  const countingStats: UserProfile['countingStats'] = {
    totalDrills:
      typeof rawCounting.totalDrills === 'number' && rawCounting.totalDrills >= 0
        ? Math.floor(rawCounting.totalDrills)
        : 0,
    totalCorrect:
      typeof rawCounting.totalCorrect === 'number' && rawCounting.totalCorrect >= 0
        ? Math.floor(rawCounting.totalCorrect)
        : 0,
    bestCountdown52Ms:
      typeof rawCounting.bestCountdown52Ms === 'number' && rawCounting.bestCountdown52Ms > 0
        ? rawCounting.bestCountdown52Ms
        : null,
    recentRuns: Array.isArray(rawCounting.recentRuns)
      ? (rawCounting.recentRuns.slice(0, MAX_RECENT_COUNTING_RUNS) as CountingDrillRecord[])
      : [],
  };

  return {
    schemaVersion: 1,
    rules,
    bankroll,
    preferences,
    strategyStats,
    recentMistakes,
    countingStats,
  };
}

export class LocalStorageRepository implements ProgressRepository {
  private readonly storage: StorageLike;

  constructor(storage?: StorageLike) {
    if (storage) {
      this.storage = storage;
    } else if (typeof window !== 'undefined' && window.localStorage) {
      this.storage = window.localStorage;
    } else {
      // Fallback in-memory storage for non-DOM environments
      const map = new Map<string, string>();
      this.storage = {
        getItem: (k) => map.get(k) ?? null,
        setItem: (k, v) => map.set(k, v),
        removeItem: (k) => map.delete(k),
      };
    }
  }

  async loadProfile(): Promise<UserProfile> {
    const raw = this.storage.getItem(STORAGE_KEY);
    if (!raw) {
      return createDefaultProfile();
    }
    try {
      return validateAndSanitizeProfile(JSON.parse(raw));
    } catch {
      return createDefaultProfile();
    }
  }

  async saveProfile(profile: UserProfile): Promise<void> {
    const bounded: UserProfile = {
      ...profile,
      recentMistakes: profile.recentMistakes.slice(0, MAX_RECENT_MISTAKES),
      countingStats: {
        ...profile.countingStats,
        recentRuns: profile.countingStats.recentRuns.slice(0, MAX_RECENT_COUNTING_RUNS),
      },
    };
    this.storage.setItem(STORAGE_KEY, JSON.stringify(bounded));
  }

  async saveRules(rules: RulesConfig): Promise<UserProfile> {
    const profile = await this.loadProfile();
    const updated: UserProfile = { ...profile, rules: { ...rules } };
    await this.saveProfile(updated);
    return updated;
  }

  async saveBankroll(bankroll: number): Promise<UserProfile> {
    const profile = await this.loadProfile();
    const updated: UserProfile = {
      ...profile,
      bankroll: Math.max(0, Math.round(bankroll * 100) / 100),
    };
    await this.saveProfile(updated);
    return updated;
  }

  async savePreferences(preferences: UserPreferences): Promise<UserProfile> {
    const profile = await this.loadProfile();
    const updated: UserProfile = { ...profile, preferences: { ...preferences } };
    await this.saveProfile(updated);
    return updated;
  }

  async recordStrategyDecision(
    matchupKey: string,
    correct: boolean,
    mistake?: MistakeSnapshot
  ): Promise<UserProfile> {
    const profile = await this.loadProfile();
    const prev = profile.strategyStats[matchupKey] ?? { correct: 0, missed: 0 };
    const nextStat = {
      correct: prev.correct + (correct ? 1 : 0),
      missed: prev.missed + (correct ? 0 : 1),
      lastMissedAt: correct ? prev.lastMissedAt : Date.now(),
    };

    const nextMistakes =
      !correct && mistake
        ? [mistake, ...profile.recentMistakes].slice(0, MAX_RECENT_MISTAKES)
        : profile.recentMistakes;

    const updated: UserProfile = {
      ...profile,
      strategyStats: {
        ...profile.strategyStats,
        [matchupKey]: nextStat,
      },
      recentMistakes: nextMistakes,
    };

    await this.saveProfile(updated);
    return updated;
  }

  async recordCountingResult(record: CountingDrillRecord): Promise<UserProfile> {
    const profile = await this.loadProfile();
    const prev = profile.countingStats;

    let bestCountdown52Ms = prev.bestCountdown52Ms;
    if (
      record.drillType === 'countdown_52' &&
      record.correct &&
      (bestCountdown52Ms === null || record.durationMs < bestCountdown52Ms)
    ) {
      bestCountdown52Ms = record.durationMs;
    }

    const updated: UserProfile = {
      ...profile,
      countingStats: {
        totalDrills: prev.totalDrills + 1,
        totalCorrect: prev.totalCorrect + (record.correct ? 1 : 0),
        bestCountdown52Ms,
        recentRuns: [record, ...prev.recentRuns].slice(0, MAX_RECENT_COUNTING_RUNS),
      },
    };

    await this.saveProfile(updated);
    return updated;
  }

  async resetStats(): Promise<UserProfile> {
    const profile = await this.loadProfile();
    const updated: UserProfile = {
      ...profile,
      strategyStats: {},
      recentMistakes: [],
      countingStats: {
        totalDrills: 0,
        totalCorrect: 0,
        bestCountdown52Ms: null,
        recentRuns: [],
      },
    };
    await this.saveProfile(updated);
    return updated;
  }

  async exportJson(): Promise<string> {
    const profile = await this.loadProfile();
    return JSON.stringify(profile, null, 2);
  }

  async importJson(payload: string): Promise<UserProfile> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(payload);
    } catch {
      throw new Error('Could not parse JSON file. Make sure you selected a valid backup.');
    }
    const sanitized = validateAndSanitizeProfile(parsed);
    await this.saveProfile(sanitized);
    return sanitized;
  }
}

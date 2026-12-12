import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createInitialTableState, transitionTable, type TableCommand } from '../engine/table';
import type {
  CountingDrillRecord,
  DrillCategory,
  MistakeSnapshot,
  RulesConfig,
  TableState,
  UserPreferences,
  UserProfile,
} from '../engine/types';
import { LocalStorageRepository } from './localStorageRepo';
import { createDefaultProfile, type ProgressRepository } from './repository';

export type NavTab = 'table' | 'strategy' | 'counting' | 'bankroll' | 'stats';

interface AppContextValue {
  profile: UserProfile;
  loaded: boolean;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  strategyDrillFilter: DrillCategory;
  setStrategyDrillFilter: (cat: DrillCategory) => void;
  jumpToWeakSpotsDrill: () => void;
  tableState: TableState;
  dispatchTable: (cmd: TableCommand) => void;
  updateRules: (rules: RulesConfig) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  recordDecision: (matchupKey: string, correct: boolean, mistake?: MistakeSnapshot) => Promise<void>;
  recordCountingResult: (record: CountingDrillRecord) => Promise<void>;
  resetStats: () => Promise<void>;
  exportProfileJson: () => Promise<string>;
  importProfileJson: (json: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  children,
  repository,
}: {
  children: React.ReactNode;
  repository?: ProgressRepository;
}) {
  const repo = useMemo(() => repository ?? new LocalStorageRepository(), [repository]);
  const [profile, setProfile] = useState<UserProfile>(() => createDefaultProfile());
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('table');
  const [strategyDrillFilter, setStrategyDrillFilter] = useState<DrillCategory>('all');
  const [tableState, setTableState] = useState<TableState>(() =>
    createInitialTableState(createDefaultProfile().rules, createDefaultProfile().bankroll)
  );

  const lastSavedBankrollRef = useRef<number>(createDefaultProfile().bankroll);

  useEffect(() => {
    let active = true;
    repo.loadProfile().then((loadedProfile) => {
      if (!active) return;
      setProfile(loadedProfile);
      lastSavedBankrollRef.current = loadedProfile.bankroll;
      setTableState(createInitialTableState(loadedProfile.rules, loadedProfile.bankroll));
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [repo]);

  // Persist bankroll whenever table settles or tops up
  useEffect(() => {
    if (!loaded) return;
    if (
      (tableState.phase === 'BETTING' || tableState.phase === 'SETTLEMENT') &&
      tableState.bankroll !== lastSavedBankrollRef.current
    ) {
      lastSavedBankrollRef.current = tableState.bankroll;
      repo.saveBankroll(tableState.bankroll).then((updated) => setProfile(updated));
    }
  }, [loaded, tableState.phase, tableState.bankroll, repo]);

  const dispatchTable = useCallback((cmd: TableCommand) => {
    setTableState((prev) => transitionTable(prev, cmd));
  }, []);

  const updateRules = useCallback(
    async (rules: RulesConfig) => {
      const updated = await repo.saveRules(rules);
      setProfile(updated);
      setTableState((prev) => transitionTable(prev, { type: 'SET_RULES', rules }));
    },
    [repo]
  );

  const updatePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      const nextPrefs: UserPreferences = { ...profile.preferences, ...patch };
      const updated = await repo.savePreferences(nextPrefs);
      setProfile(updated);
    },
    [profile.preferences, repo]
  );

  const recordDecision = useCallback(
    async (matchupKey: string, correct: boolean, mistake?: MistakeSnapshot) => {
      const updated = await repo.recordStrategyDecision(matchupKey, correct, mistake);
      setProfile(updated);
    },
    [repo]
  );

  const recordCountingResult = useCallback(
    async (record: CountingDrillRecord) => {
      const updated = await repo.recordCountingResult(record);
      setProfile(updated);
    },
    [repo]
  );

  const resetStats = useCallback(async () => {
    const updated = await repo.resetStats();
    setProfile(updated);
  }, [repo]);

  const exportProfileJson = useCallback(() => repo.exportJson(), [repo]);

  const importProfileJson = useCallback(
    async (json: string) => {
      const imported = await repo.importJson(json);
      setProfile(imported);
      lastSavedBankrollRef.current = imported.bankroll;
      setTableState(createInitialTableState(imported.rules, imported.bankroll));
    },
    [repo]
  );

  const jumpToWeakSpotsDrill = useCallback(() => {
    setStrategyDrillFilter('weak_spots');
    setActiveTab('strategy');
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      profile,
      loaded,
      activeTab,
      setActiveTab,
      strategyDrillFilter,
      setStrategyDrillFilter,
      jumpToWeakSpotsDrill,
      tableState,
      dispatchTable,
      updateRules,
      updatePreferences,
      recordDecision,
      recordCountingResult,
      resetStats,
      exportProfileJson,
      importProfileJson,
    }),
    [
      profile,
      loaded,
      activeTab,
      strategyDrillFilter,
      jumpToWeakSpotsDrill,
      tableState,
      dispatchTable,
      updateRules,
      updatePreferences,
      recordDecision,
      recordCountingResult,
      resetStats,
      exportProfileJson,
      importProfileJson,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

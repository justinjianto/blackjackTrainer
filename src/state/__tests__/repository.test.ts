import { describe, expect, it } from 'vitest';
import {
  LocalStorageRepository,
  type StorageLike,
} from '../localStorageRepo';
import { MAX_RECENT_COUNTING_RUNS, MAX_RECENT_MISTAKES } from '../repository';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
}

describe('LocalStorageRepository — bounded persistence & JSON backup', () => {
  it('enforces strict ring buffer caps for recent mistakes and counting runs', async () => {
    const repo = new LocalStorageRepository(createMemoryStorage());

    for (let i = 0; i < 80; i++) {
      await repo.recordStrategyDecision('S18_vs_9', false, {
        timestamp: i,
        matchupKey: 'S18_vs_9',
        handLabel: 'Soft 18',
        dealerUpcard: '9',
        chosenAction: 'STAND',
        optimalAction: 'HIT',
        source: 'drill',
      });
    }

    for (let i = 0; i < 75; i++) {
      await repo.recordCountingResult({
        timestamp: i,
        drillType: 'countdown_52',
        correct: true,
        durationMs: 30000 - i * 100,
        cardsSeen: 50,
      });
    }

    const profile = await repo.loadProfile();
    expect(profile.strategyStats['S18_vs_9'].missed).toBe(80);
    expect(profile.recentMistakes.length).toBe(MAX_RECENT_MISTAKES);
    expect(profile.recentMistakes[0].timestamp).toBe(79); // newest first

    expect(profile.countingStats.totalDrills).toBe(75);
    expect(profile.countingStats.recentRuns.length).toBe(MAX_RECENT_COUNTING_RUNS);
    expect(profile.countingStats.bestCountdown52Ms).toBe(30000 - 74 * 100);
  });

  it('round-trips Export/Import JSON and rejects invalid backups cleanly', async () => {
    const repoA = new LocalStorageRepository(createMemoryStorage());
    await repoA.saveBankroll(2450);
    await repoA.recordStrategyDecision('H16_vs_10', true);
    const exported = await repoA.exportJson();

    const repoB = new LocalStorageRepository(createMemoryStorage());
    const imported = await repoB.importJson(exported);
    expect(imported.bankroll).toBe(2450);
    expect(imported.strategyStats['H16_vs_10'].correct).toBe(1);

    await expect(repoB.importJson('{bad json')).rejects.toThrow();
    await expect(repoB.importJson(JSON.stringify({ schemaVersion: 99 }))).rejects.toThrow();
  });
});

import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  SlidersHorizontal,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import { estimateHouseEdgePct, RULE_PRESETS } from '../../engine/rules';
import type { DeckCount, RulesConfig } from '../../engine/types';
import { useApp } from '../../state/AppContext';

export function StatsRulesView() {
  const {
    profile,
    updateRules,
    updatePreferences,
    resetStats,
    exportProfileJson,
    importProfileJson,
    jumpToWeakSpotsDrill,
  } = useApp();

  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Aggregate strategy metrics
  const metrics = useMemo(() => {
    const entries = Object.entries(profile.strategyStats);
    let totalCorrect = 0;
    let totalMissed = 0;
    const byCat = {
      hard: { correct: 0, missed: 0 },
      soft: { correct: 0, missed: 0 },
      pair: { correct: 0, missed: 0 },
    };

    const missedList: { key: string; correct: number; missed: number; pct: number }[] = [];

    for (const [key, stat] of entries) {
      totalCorrect += stat.correct;
      totalMissed += stat.missed;

      if (key.startsWith('H')) {
        byCat.hard.correct += stat.correct;
        byCat.hard.missed += stat.missed;
      } else if (key.startsWith('S')) {
        byCat.soft.correct += stat.correct;
        byCat.soft.missed += stat.missed;
      } else if (key.startsWith('P')) {
        byCat.pair.correct += stat.correct;
        byCat.pair.missed += stat.missed;
      }

      if (stat.missed > 0) {
        const total = stat.correct + stat.missed;
        missedList.push({
          key,
          correct: stat.correct,
          missed: stat.missed,
          pct: Math.round((stat.correct / total) * 100),
        });
      }
    }

    missedList.sort((a, b) => b.missed - a.missed || a.pct - b.pct);

    const pct = (c: number, m: number) => (c + m === 0 ? null : Math.round((c / (c + m)) * 100));

    return {
      totalDecisions: totalCorrect + totalMissed,
      overallPct: pct(totalCorrect, totalMissed),
      hardPct: pct(byCat.hard.correct, byCat.hard.missed),
      softPct: pct(byCat.soft.correct, byCat.soft.missed),
      pairPct: pct(byCat.pair.correct, byCat.pair.missed),
      topMissed: missedList.slice(0, 8),
    };
  }, [profile.strategyStats]);

  const storageKb = useMemo(() => {
    const bytes = new Blob([JSON.stringify(profile)]).size;
    return (bytes / 1024).toFixed(1);
  }, [profile]);

  const houseEdge = useMemo(() => estimateHouseEdgePct(profile.rules), [profile.rules]);

  const applyCustomRule = (patch: Partial<RulesConfig>) => {
    updateRules({
      ...profile.rules,
      ...patch,
      presetId: 'custom',
    });
  };

  const handleExport = async () => {
    const json = await exportProfileJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vegas-blackjack-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg({ ok: true, text: 'Exported JSON backup file.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importProfileJson(text);
      setBackupMsg({ ok: true, text: 'Profile restored from JSON backup!' });
    } catch (err) {
      setBackupMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to import backup.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const formatMatchupLabel = (key: string) => {
    if (key === 'INSURANCE') return 'Insurance vs. A';
    const m = key.match(/^([HSP])(10|A|\d+)_vs_(10|A|\d)$/);
    if (!m) return key;
    const [, cat, val, up] = m;
    if (cat === 'P') return `Pair ${val},${val} vs. ${up}`;
    if (cat === 'S') return `Soft ${val} vs. ${up}`;
    return `Hard ${val} vs. ${up}`;
  };

  const countingPct =
    profile.countingStats.totalDrills === 0
      ? null
      : Math.round((profile.countingStats.totalCorrect / profile.countingStats.totalDrills) * 100);

  return (
    <div className="flex flex-col gap-5 max-w-4xl mx-auto w-full">
      {/* SECTION 1: PROGRESS OVERVIEW */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-amber-300">Training Progress</h2>
          <button
            onClick={jumpToWeakSpotsDrill}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs cursor-pointer shadow"
          >
            <Target className="w-3.5 h-3.5" />
            Drill My Weak Spots
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            {
              label: 'Basic Strategy',
              value: metrics.overallPct === null ? '—' : `${metrics.overallPct}%`,
              sub: `${metrics.totalDecisions} hands`,
              accent: 'text-emerald-300',
            },
            {
              label: 'Hard Totals',
              value: metrics.hardPct === null ? '—' : `${metrics.hardPct}%`,
              sub: 'Hard hands',
              accent: 'text-white',
            },
            {
              label: 'Soft Totals',
              value: metrics.softPct === null ? '—' : `${metrics.softPct}%`,
              sub: 'Ace hands',
              accent: 'text-white',
            },
            {
              label: 'Pairs',
              value: metrics.pairPct === null ? '—' : `${metrics.pairPct}%`,
              sub: 'Splits',
              accent: 'text-white',
            },
            {
              label: 'Counting',
              value: countingPct === null ? '—' : `${countingPct}%`,
              sub:
                profile.countingStats.bestCountdown52Ms !== null
                  ? `Best 52: ${(profile.countingStats.bestCountdown52Ms / 1000).toFixed(1)}s`
                  : `${profile.countingStats.totalDrills} drills`,
              accent: 'text-sky-300',
            },
          ].map((card) => (
            <div
              key={card.label}
              className="bg-slate-900/85 border border-emerald-900/60 rounded-xl p-3 flex flex-col justify-between"
            >
              <span className="text-[11px] text-slate-400 font-semibold">{card.label}</span>
              <span className={`text-2xl font-extrabold font-mono mt-1 ${card.accent}`}>{card.value}</span>
              <span className="text-[11px] text-slate-500 mt-0.5">{card.sub}</span>
            </div>
          ))}
        </div>

        {/* Most Missed Hands */}
        <div className="bg-slate-900/85 border border-emerald-900/60 rounded-2xl p-4">
          <h3 className="text-sm font-bold text-white mb-2.5">Most Missed Hands</h3>
          {metrics.topMissed.length === 0 ? (
            <p className="text-xs text-slate-400">
              No mistakes logged yet—play hands at the Table or run Strategy Drills to track weak spots.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {metrics.topMissed.map((m) => (
                <div
                  key={m.key}
                  className="flex items-center justify-between bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs"
                >
                  <span className="font-bold text-slate-200">{formatMatchupLabel(m.key)}</span>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-rose-400 font-bold">{m.missed} missed</span>
                    <span className="text-slate-400">({m.pct}% acc)</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: VEGAS TABLE RULES CONFIGURATOR */}
      <section className="bg-slate-900/85 border border-emerald-900/70 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-amber-300" />
            <h2 className="text-base font-bold text-amber-300">Vegas Table Rules</h2>
          </div>

          <div
            className={`px-3 py-1 rounded-full text-xs font-mono font-bold border ${
              profile.rules.blackjackPayout === '6:5'
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/50'
                : 'bg-emerald-950 text-emerald-300 border-emerald-600/50'
            }`}
          >
            Est. House Edge: {houseEdge >= 0 ? `${houseEdge.toFixed(2)}%` : `${houseEdge.toFixed(2)}% (Player Edge)`}
          </div>
        </div>

        {profile.rules.blackjackPayout === '6:5' && (
          <div className="flex items-start gap-2 rounded-xl bg-rose-950/70 border border-rose-500/50 p-3 text-xs text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <span>
              <strong>Vegas Warning:</strong> 6:5 blackjack adds <strong>+1.39%</strong> to the house edge (more than
              tripling the casino&apos;s advantage). Always look for <strong>3:2</strong> tables on the Strip or Downtown!
            </span>
          </div>
        )}

        {/* Presets */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {Object.values(RULE_PRESETS).map((preset) => {
            const active = profile.rules.presetId === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => updateRules({ ...preset.config })}
                className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                  active
                    ? 'bg-emerald-950/90 border-amber-400 shadow'
                    : 'bg-slate-950/50 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className={`text-sm font-bold ${active ? 'text-amber-300' : 'text-white'}`}>
                  {preset.name}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">{preset.subtitle}</div>
              </button>
            );
          })}
        </div>

        {/* Custom Rule Switches */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800 text-sm">
          <div className="flex items-center justify-between bg-slate-950/50 rounded-xl px-3 py-2.5">
            <span className="text-slate-300 font-medium">Decks in Shoe</span>
            <div className="flex gap-1">
              {([1, 2, 6, 8] as DeckCount[]).map((d) => (
                <button
                  key={d}
                  onClick={() => applyCustomRule({ decks: d })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    profile.rules.decks === d
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {d}D
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between bg-slate-950/50 rounded-xl px-3 py-2.5">
            <span className="text-slate-300 font-medium">Dealer Soft 17</span>
            <div className="flex gap-1">
              <button
                onClick={() => applyCustomRule({ dealerHitsSoft17: true })}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  profile.rules.dealerHitsSoft17 ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                H17
              </button>
              <button
                onClick={() => applyCustomRule({ dealerHitsSoft17: false })}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  !profile.rules.dealerHitsSoft17 ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                S17
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between bg-slate-950/50 rounded-xl px-3 py-2.5">
            <span className="text-slate-300 font-medium">Blackjack Payout</span>
            <div className="flex gap-1">
              {(['3:2', '6:5'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => applyCustomRule({ blackjackPayout: p })}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    profile.rules.blackjackPayout === p
                      ? p === '6:5'
                        ? 'bg-rose-500 text-white'
                        : 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between bg-slate-950/50 rounded-xl px-3 py-2.5">
            <span className="text-slate-300 font-medium">True Count Rounding</span>
            <div className="flex gap-1">
              {(['floor', 'truncate'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => applyCustomRule({ trueCountMethod: m })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                    profile.rules.trueCountMethod === m
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between bg-slate-950/50 rounded-xl px-3 py-2.5 cursor-pointer">
            <span className="text-slate-300 font-medium">Double After Split (DAS)</span>
            <input
              type="checkbox"
              checked={profile.rules.doubleAfterSplit}
              onChange={(e) => applyCustomRule({ doubleAfterSplit: e.target.checked })}
              className="accent-amber-400 w-4 h-4"
            />
          </label>

          <label className="flex items-center justify-between bg-slate-950/50 rounded-xl px-3 py-2.5 cursor-pointer">
            <span className="text-slate-300 font-medium">Late Surrender (LS)</span>
            <input
              type="checkbox"
              checked={profile.rules.lateSurrender}
              onChange={(e) => applyCustomRule({ lateSurrender: e.target.checked })}
              className="accent-amber-400 w-4 h-4"
            />
          </label>

          <label className="flex items-center justify-between bg-slate-950/50 rounded-xl px-3 py-2.5 cursor-pointer">
            <span className="text-slate-300 font-medium">Resplit Aces (RSA)</span>
            <input
              type="checkbox"
              checked={profile.rules.resplitAces}
              onChange={(e) => applyCustomRule({ resplitAces: e.target.checked })}
              className="accent-amber-400 w-4 h-4"
            />
          </label>

          <div className="flex items-center justify-between bg-slate-950/50 rounded-xl px-3 py-2.5 gap-3">
            <span className="text-slate-300 font-medium">
              Penetration ({Math.round(profile.rules.penetration * 100)}%)
            </span>
            <input
              type="range"
              min={50}
              max={85}
              step={5}
              value={Math.round(profile.rules.penetration * 100)}
              onChange={(e) => applyCustomRule({ penetration: Number(e.target.value) / 100 })}
              className="accent-amber-400 w-28"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-between bg-slate-950/50 rounded-xl px-3 py-2.5">
            <span className="text-slate-300 font-medium">Table Auto Count Quiz Interval</span>
            <div className="flex gap-1">
              {[0, 5, 10].map((n) => (
                <button
                  key={n}
                  onClick={() => updatePreferences({ countCheckInterval: n })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    profile.preferences.countCheckInterval === n
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {n === 0 ? 'Off' : `Every ${n} hands`}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: LOCAL BACKUP & STORAGE */}
      <section className="bg-slate-900/85 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-200">Data & Device Backup</h2>
          <span className="text-xs font-mono text-slate-400">Local storage used: {storageKb} KB / 5,000 KB</span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />

          {!confirmReset ? (
            <button
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-950/80 hover:bg-rose-900/80 text-rose-300 border border-rose-500/40 text-xs font-bold cursor-pointer ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Reset Stats
            </button>
          ) : (
            <div className="flex items-center gap-1.5 ml-auto">
              <button
                onClick={async () => {
                  await resetStats();
                  setConfirmReset(false);
                  setBackupMsg({ ok: true, text: 'Training stats cleared.' });
                }}
                className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {backupMsg && (
          <div className={`text-xs font-medium ${backupMsg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
            {backupMsg.text}
          </div>
        )}
      </section>
    </div>
  );
}

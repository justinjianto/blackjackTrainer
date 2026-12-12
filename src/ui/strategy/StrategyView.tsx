import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Flame, Target, XCircle } from 'lucide-react';
import { generateStrategyDrillHand, type StrategyDrillHand } from '../../engine/drill';
import { evaluateHand, formatHandTotal } from '../../engine/hand';
import { formatRulesBadge } from '../../engine/rules';
import { getUpcardKey, UPCARD_KEYS } from '../../engine/shoe';
import {
  buildStrategyCharts,
  formatActionName,
  formatChartCodeDetail,
  getExplanation,
  getMemoryRule,
  getMistakeFeedback,
  resolveChartCode,
} from '../../engine/strategy';
import type { ChartCode, DrillCategory, PlayerAction, UpcardKey } from '../../engine/types';
import { useApp } from '../../state/AppContext';
import { PlayingCard } from '../components/PlayingCard';

type StrategySubTab = 'drill' | 'charts';

const FILTER_OPTIONS: { id: DrillCategory; label: string }[] = [
  { id: 'all', label: 'All Hands' },
  { id: 'hard', label: 'Hard' },
  { id: 'soft', label: 'Soft' },
  { id: 'pairs', label: 'Pairs' },
  { id: 'weak_spots', label: 'Weak Spots' },
];

const CODE_COLORS: Record<ChartCode, string> = {
  H: 'bg-emerald-700/85 text-white',
  S: 'bg-rose-700/85 text-white',
  Dh: 'bg-amber-400 text-slate-950',
  Ds: 'bg-amber-300 text-slate-950',
  P: 'bg-sky-500 text-slate-950',
  Ph: 'bg-sky-300 text-slate-950',
  Rh: 'bg-purple-500 text-white',
  Rs: 'bg-purple-400 text-slate-950',
  Rp: 'bg-fuchsia-500 text-white',
};

interface SelectedCell {
  category: 'hard' | 'soft' | 'pair';
  rowLabel: string;
  handKey: number | UpcardKey;
  upcard: UpcardKey;
}

export function StrategyView() {
  const { profile, strategyDrillFilter, setStrategyDrillFilter, recordDecision } = useApp();
  const [subTab, setSubTab] = useState<StrategySubTab>('drill');

  // Drill state
  const [drillHand, setDrillHand] = useState<StrategyDrillHand>(() =>
    generateStrategyDrillHand(strategyDrillFilter, profile.rules, profile.strategyStats)
  );
  const [answered, setAnswered] = useState<{
    chosen: PlayerAction;
    correct: boolean;
  } | null>(null);
  const [streak, setStreak] = useState(0);
  const [sessionStats, setSessionStats] = useState({ correct: 0, total: 0 });

  // Charts state
  const [selectedCell, setSelectedCell] = useState<SelectedCell | null>(null);

  const charts = useMemo(() => buildStrategyCharts(profile.rules), [profile.rules]);

  const dealNextDrill = useCallback(
    (category: DrillCategory = strategyDrillFilter) => {
      setDrillHand(generateStrategyDrillHand(category, profile.rules, profile.strategyStats));
      setAnswered(null);
    },
    [strategyDrillFilter, profile.rules, profile.strategyStats]
  );

  // Refresh hand only when filter or actual rule values change (not when stats update)
  const rulesKey = JSON.stringify(profile.rules);
  useEffect(() => {
    setDrillHand(generateStrategyDrillHand(strategyDrillFilter, profile.rules, profile.strategyStats));
    setAnswered(null);
    setSelectedCell(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strategyDrillFilter, rulesKey]);

  const handleDrillChoice = useCallback(
    (action: PlayerAction) => {
      if (answered || !drillHand.legalActions.includes(action)) return;
      const correct = action === drillHand.advice.resolvedAction;
      setAnswered({ chosen: action, correct });
      setStreak((s) => (correct ? s + 1 : 0));
      setSessionStats((st) => ({
        correct: st.correct + (correct ? 1 : 0),
        total: st.total + 1,
      }));

      const upKey = getUpcardKey(drillHand.dealerUpcard.rank);
      recordDecision(
        drillHand.advice.matchupKey,
        correct,
        correct
          ? undefined
          : {
              timestamp: Date.now(),
              matchupKey: drillHand.advice.matchupKey,
              handLabel: drillHand.advice.handLabel,
              dealerUpcard: upKey,
              chosenAction: formatActionName(action),
              optimalAction: formatActionName(drillHand.advice.resolvedAction),
              source: 'drill',
            }
      );
    },
    [answered, drillHand, recordDecision]
  );

  // Keyboard shortcuts for fast drill reps
  useEffect(() => {
    if (subTab !== 'drill') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const key = e.key.toLowerCase();
      if (answered) {
        if (key === ' ' || key === 'enter') {
          e.preventDefault();
          dealNextDrill();
        }
        return;
      }
      if (key === 'h') handleDrillChoice('HIT');
      else if (key === 's') handleDrillChoice('STAND');
      else if (key === 'd') handleDrillChoice('DOUBLE');
      else if (key === 'p') handleDrillChoice('SPLIT');
      else if (key === 'r') handleDrillChoice('SURRENDER');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [subTab, answered, dealNextDrill, handleDrillChoice]);

  const handEval = useMemo(() => evaluateHand(drillHand.playerCards, false), [drillHand.playerCards]);

  const selectedCellDetail = useMemo(() => {
    if (!selectedCell) return null;
    const liveCode: ChartCode =
      selectedCell.category === 'hard'
        ? charts.hard[selectedCell.handKey as number][selectedCell.upcard]
        : selectedCell.category === 'soft'
          ? charts.soft[selectedCell.handKey as number][selectedCell.upcard]
          : charts.pairs[selectedCell.handKey as UpcardKey][selectedCell.upcard];
    const legal: PlayerAction[] = profile.rules.lateSurrender
      ? ['HIT', 'STAND', 'DOUBLE', 'SPLIT', 'SURRENDER']
      : ['HIT', 'STAND', 'DOUBLE', 'SPLIT'];
    const resolved = resolveChartCode(liveCode, legal, profile.rules);
    const explanation = getExplanation(
      selectedCell.category,
      selectedCell.handKey,
      selectedCell.upcard,
      resolved.action,
      profile.rules
    );
    const memoryRule = getMemoryRule(selectedCell.category, selectedCell.handKey, profile.rules);
    return {
      detail: formatChartCodeDetail(liveCode),
      explanation,
      memoryRule,
    };
  }, [selectedCell, charts, profile.rules]);

  const hardChartRows = useMemo(() => {
    const split17 = UPCARD_KEYS.some((up) => charts.hard[17][up] !== charts.hard[18][up]);
    const split8 = UPCARD_KEYS.some((up) => charts.hard[8][up] !== charts.hard[7][up]);
    const rows: { key: number; label: string; cells: Record<UpcardKey, ChartCode> }[] = [];
    if (split17) {
      rows.push({ key: 18, label: '18+', cells: charts.hard[18] });
      rows.push({ key: 17, label: '17', cells: charts.hard[17] });
    } else {
      rows.push({ key: 17, label: '17+', cells: charts.hard[17] });
    }
    for (const t of [16, 15, 14, 13, 12, 11, 10, 9]) {
      rows.push({ key: t, label: String(t), cells: charts.hard[t] });
    }
    if (split8) {
      rows.push({ key: 8, label: '8', cells: charts.hard[8] });
      rows.push({ key: 7, label: '5–7', cells: charts.hard[7] });
    } else {
      rows.push({ key: 8, label: '5–8', cells: charts.hard[8] });
    }
    return rows;
  }, [charts]);

  return (
    <div className="flex flex-col gap-4 max-w-4xl mx-auto w-full">
      {/* Sub-tab header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex bg-slate-900/90 border border-emerald-900/70 rounded-xl p-1">
          <button
            onClick={() => setSubTab('drill')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition cursor-pointer ${
              subTab === 'drill'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Target className="w-4 h-4" />
            Focused Drill
          </button>
          <button
            onClick={() => setSubTab('charts')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition cursor-pointer ${
              subTab === 'charts'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Strategy Charts
          </button>
        </div>

        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-950/90 text-emerald-200 border border-emerald-700/60">
          Active Rules: {formatRulesBadge(profile.rules)}
        </span>
      </div>

      {/* DRILL MODE */}
      {subTab === 'drill' && (
        <div className="flex flex-col gap-3">
          {/* Filter pills + streak */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {FILTER_OPTIONS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setStrategyDrillFilter(f.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                    strategyDrillFilter === f.id
                      ? 'bg-amber-400 text-slate-950 shadow'
                      : 'bg-slate-900 text-slate-300 border border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1 text-amber-300">
                <Flame className="w-4 h-4" /> Streak: {streak}
              </span>
              {sessionStats.total > 0 && (
                <span className="text-emerald-300 font-mono">
                  {Math.round((sessionStats.correct / sessionStats.total) * 100)}% ({sessionStats.correct}/{sessionStats.total})
                </span>
              )}
            </div>
          </div>

          {/* Drill Felt Card */}
          <div className="felt-surface rounded-2xl border-2 border-amber-500/30 p-5 sm:p-7 flex flex-col items-center gap-6 shadow-2xl">
            {/* Dealer Upcard */}
            <div className="flex flex-col items-center gap-2">
              <span className="text-xs uppercase tracking-widest text-emerald-200/80 font-semibold">
                Dealer Upcard
              </span>
              <PlayingCard card={drillHand.dealerUpcard} size="md" />
            </div>

            {/* Player Hand */}
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center justify-center">
                <PlayingCard card={drillHand.playerCards[0]} size="lg" />
                <PlayingCard card={drillHand.playerCards[1]} size="lg" overlap />
              </div>
              <span className="px-3 py-1 rounded-full bg-slate-950/75 border border-amber-400/40 text-sm font-bold text-white">
                {drillHand.advice.handLabel} ({formatHandTotal(handEval)})
              </span>
            </div>

            {/* Instant Feedback Panel */}
            {answered && (
              <div
                className={`w-full max-w-lg rounded-xl p-4 border space-y-2.5 ${
                  answered.correct
                    ? 'bg-emerald-950/90 border-emerald-400/60'
                    : 'bg-rose-950/90 border-rose-400/60'
                }`}
              >
                <div className="flex items-center gap-2 font-bold text-base">
                  {answered.correct ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      <span className="text-emerald-300">
                        Spot on! {formatActionName(drillHand.advice.resolvedAction)}
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-5 h-5 text-rose-400" />
                      <span className="text-rose-200">
                        Optimal play is {formatActionName(drillHand.advice.resolvedAction)} (you picked{' '}
                        {formatActionName(answered.chosen)})
                      </span>
                    </>
                  )}
                </div>
                <p className="text-sm text-slate-100 leading-relaxed">{drillHand.advice.explanation}</p>
                {!answered.correct && (
                  <p className="text-sm text-rose-100/95 bg-rose-900/40 border border-rose-500/30 rounded-lg px-3 py-2 leading-relaxed">
                    <span className="font-bold text-rose-300">Why {formatActionName(answered.chosen)} loses: </span>
                    {getMistakeFeedback(
                      drillHand.advice.category,
                      drillHand.advice.handKey,
                      getUpcardKey(drillHand.dealerUpcard.rank),
                      answered.chosen,
                      drillHand.advice.resolvedAction,
                      profile.rules
                    )}
                  </p>
                )}
                <p className="text-xs sm:text-sm text-amber-100 bg-amber-950/45 border border-amber-500/35 rounded-lg px-3 py-2 leading-relaxed">
                  <span className="font-bold text-amber-300 uppercase tracking-wider text-[11px] mr-1">
                    Rule to Remember:
                  </span>
                  {drillHand.advice.memoryRule}
                </p>
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="bg-slate-900/90 border border-emerald-900/70 rounded-2xl p-3 sm:p-4">
            {!answered ? (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <button
                  onClick={() => handleDrillChoice('HIT')}
                  className="py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-base cursor-pointer"
                >
                  Hit <span className="hidden sm:inline text-xs opacity-70">[H]</span>
                </button>
                <button
                  onClick={() => handleDrillChoice('STAND')}
                  className="py-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-base cursor-pointer"
                >
                  Stand <span className="hidden sm:inline text-xs opacity-70">[S]</span>
                </button>
                <button
                  onClick={() => handleDrillChoice('DOUBLE')}
                  className="py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-base cursor-pointer"
                >
                  Double <span className="hidden sm:inline text-xs opacity-70">[D]</span>
                </button>
                <button
                  onClick={() => handleDrillChoice('SPLIT')}
                  disabled={!drillHand.legalActions.includes('SPLIT')}
                  className="py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-25 text-slate-950 font-bold text-base cursor-pointer"
                >
                  Split <span className="hidden sm:inline text-xs opacity-70">[P]</span>
                </button>
                <button
                  onClick={() => handleDrillChoice('SURRENDER')}
                  disabled={!drillHand.legalActions.includes('SURRENDER')}
                  className="col-span-2 sm:col-span-1 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 disabled:opacity-25 text-slate-100 font-bold text-sm sm:text-base cursor-pointer"
                >
                  Surrender <span className="hidden sm:inline text-xs opacity-70">[R]</span>
                </button>
              </div>
            ) : (
              <button
                onClick={() => dealNextDrill()}
                className="w-full py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-base cursor-pointer"
              >
                Next Hand <span className="hidden sm:inline text-xs opacity-70 ml-1">[Space]</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* INTERACTIVE CHARTS MODE */}
      {subTab === 'charts' && (
        <div className="flex flex-col gap-4">
          {/* Legend */}
          <div className="flex flex-wrap gap-2 text-xs bg-slate-900/80 border border-slate-800 rounded-xl p-3">
            <span className="text-slate-400 font-semibold mr-1">Tap any cell to see why:</span>
            {[
              ['H', 'Hit'],
              ['S', 'Stand'],
              ['Dh', 'Double / Hit'],
              ['Ds', 'Double / Stand'],
              ['P', 'Split'],
              ['Ph', 'Split if DAS'],
              ['Rh', 'Surrender / Hit'],
              ['Rs', 'Surrender / Stand'],
              ['Rp', 'Surrender / Split'],
            ].map(([code, label]) => (
              <span key={code} className="inline-flex items-center gap-1">
                <span
                  className={`px-1.5 py-0.5 rounded font-bold text-[11px] ${CODE_COLORS[code as ChartCode]}`}
                >
                  {code}
                </span>
                <span className="text-slate-300">{label}</span>
              </span>
            ))}
          </div>

          {/* Selected Cell Explanation Banner */}
          {selectedCell && selectedCellDetail && (
            <div className="bg-emerald-950/90 border border-amber-400/60 rounded-xl p-4 shadow-lg space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold text-amber-300">
                  {selectedCell.rowLabel} vs. Dealer {selectedCell.upcard} → {selectedCellDetail.detail}
                </div>
                <button
                  onClick={() => setSelectedCell(null)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <p className="text-sm text-emerald-100 leading-relaxed">{selectedCellDetail.explanation}</p>
              <p className="text-xs text-amber-100/95 bg-amber-950/40 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                <span className="font-bold text-amber-300 uppercase tracking-wider text-[10px] mr-1.5">
                  Rule to Remember:
                </span>
                {selectedCellDetail.memoryRule}
              </p>
            </div>
          )}

          {/* Chart Tables */}
          {(
            [
              {
                title: 'Hard Totals',
                category: 'hard' as const,
                rows: hardChartRows,
              },
              {
                title: 'Soft Totals (Ace = 11)',
                category: 'soft' as const,
                rows: [20, 19, 18, 17, 16, 15, 14, 13].map((t) => ({
                  key: t,
                  label: `A,${t - 11} (S${t})`,
                  cells: charts.soft[t],
                })),
              },
              {
                title: 'Pairs',
                category: 'pair' as const,
                rows: (['A', '10', '9', '8', '7', '6', '5', '4', '3', '2'] as UpcardKey[]).map((p) => ({
                  key: p,
                  label: `${p},${p}`,
                  cells: charts.pairs[p],
                })),
              },
            ] as const
          ).map((section) => (
            <div
              key={section.title}
              className="bg-slate-900/85 border border-emerald-900/60 rounded-2xl p-3 sm:p-4 overflow-x-auto"
            >
              <h3 className="text-sm font-bold text-amber-300 mb-2.5">{section.title}</h3>
              <table className="w-full min-w-[440px] border-collapse text-center text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="py-1.5 px-2 text-left font-semibold">Hand</th>
                    {UPCARD_KEYS.map((up) => (
                      <th key={up} className="py-1.5 px-1 font-bold">
                        {up}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.rows.map((r) => (
                    <tr key={String(r.key)} className="border-b border-slate-800/60">
                      <td className="py-1.5 px-2 text-left font-bold text-slate-200 whitespace-nowrap">
                        {r.label}
                      </td>
                      {UPCARD_KEYS.map((up) => {
                        const code = r.cells[up];
                        const isSelected =
                          selectedCell?.category === section.category &&
                          selectedCell?.handKey === r.key &&
                          selectedCell?.upcard === up;
                        return (
                          <td key={up} className="p-0.5">
                            <button
                              onClick={() =>
                                setSelectedCell({
                                  category: section.category,
                                  rowLabel:
                                    section.category === 'hard'
                                      ? `Hard ${r.label}`
                                      : section.category === 'soft'
                                        ? `Soft ${r.key}`
                                        : `Pair ${r.label}`,
                                  handKey: r.key,
                                  upcard: up,
                                })
                              }
                              className={`w-full py-1.5 rounded font-bold transition cursor-pointer ${
                                CODE_COLORS[code]
                              } ${isSelected ? 'ring-2 ring-white scale-105' : 'hover:brightness-110'}`}
                            >
                              {code}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

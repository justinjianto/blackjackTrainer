import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Coins,
  Play,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  BETTING_STRATEGIES,
  computeCountingPlan,
  computeRecreationalPlan,
  runBankrollSimulation,
  SPREAD_RAMPS,
  type BankrollSimulationReport,
} from '../../engine/bankroll';
import { formatRulesBadge } from '../../engine/rules';
import type {
  BettingStrategyId,
  KellyFraction,
  SpreadPresetId,
} from '../../engine/types';
import { useApp } from '../../state/AppContext';

type BankrollSubTab = 'planner' | 'simulator';

const ALL_STRATEGY_IDS: BettingStrategyId[] = [
  'flat',
  'hilo_spread',
  'kelly_hilo',
  'martingale',
  'progression_1326',
];

const BANKROLL_PRESETS = [1000, 2500, 5000, 10000, 25000];
const UNIT_PRESETS = [5, 10, 25, 50, 100];

function formatMoney(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  return abs % 1 === 0
    ? `${sign}$${abs.toLocaleString()}`
    : `${sign}$${abs.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatSignedMoney(n: number): string {
  if (n > 0) return `+${formatMoney(n)}`;
  return formatMoney(n);
}

export function BankrollView() {
  const { profile, tableState, updatePreferences } = useApp();
  const planPrefs = profile.preferences.bankrollPlan;

  const [subTab, setSubTab] = useState<BankrollSubTab>('planner');
  const [plannerBankroll, setPlannerBankroll] = useState<number>(() =>
    planPrefs.mode === 'counting' ? Math.max(5000, Math.round(tableState.bankroll)) : Math.max(1000, Math.round(tableState.bankroll))
  );
  const [handsPerHour, setHandsPerHour] = useState(70);
  const [sessionHours, setSessionHours] = useState(3);

  // Simulator controls
  const [selectedStrategies, setSelectedStrategies] = useState<BettingStrategyId[]>([
    'flat',
    'hilo_spread',
    'kelly_hilo',
    'martingale',
  ]);
  const [simHands, setSimHands] = useState(200);
  const [simSessions, setSimSessions] = useState(60);
  const [enforceGuards, setEnforceGuards] = useState(false);
  const [simSeed, setSimSeed] = useState(2026);
  const [simReport, setSimReport] = useState<BankrollSimulationReport | null>(null);

  const updatePlan = (patch: Partial<typeof planPrefs>) => {
    updatePreferences({
      bankrollPlan: { ...planPrefs, ...patch },
    });
  };

  const plannerInput = useMemo(
    () => ({
      bankroll: Math.max(50, plannerBankroll),
      unitSize: planPrefs.unitSize,
      tableMax: Math.max(planPrefs.unitSize * 2, planPrefs.tableMax),
      handsPerHour,
      sessionHours,
      stopLossUnits: planPrefs.stopLossUnits,
      winGoalUnits: planPrefs.winGoalUnits,
      spreadPreset: planPrefs.spreadPreset,
      kellyFraction: planPrefs.kellyFraction,
    }),
    [plannerBankroll, planPrefs, handsPerHour, sessionHours]
  );

  const recPlan = useMemo(
    () => computeRecreationalPlan(plannerInput, profile.rules),
    [plannerInput, profile.rules]
  );

  const countPlan = useMemo(
    () => computeCountingPlan(plannerInput, profile.rules),
    [plannerInput, profile.rules]
  );

  const toggleStrategy = (id: BettingStrategyId) => {
    setSelectedStrategies((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((s) => s !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleRunSim = (nextSeed = simSeed) => {
    const report = runBankrollSimulation({
      rules: profile.rules,
      startingBankroll: Math.max(50, plannerBankroll),
      unitSize: planPrefs.unitSize,
      tableMax: Math.max(planPrefs.unitSize * 2, planPrefs.tableMax),
      spreadPreset: planPrefs.spreadPreset,
      kellyFraction: planPrefs.kellyFraction,
      handsPerSession: simHands,
      numSessions: simSessions,
      strategies: selectedStrategies,
      enforceStopLoss: enforceGuards,
      stopLossUnits: planPrefs.stopLossUnits,
      enforceWinGoal: enforceGuards,
      winGoalUnits: planPrefs.winGoalUnits,
      seed: nextSeed,
    });
    setSimReport(report);
  };

  // Auto-run an initial simulation the first time the user opens the Simulator sub-tab
  const openSimulator = () => {
    setSubTab('simulator');
    if (!simReport) {
      handleRunSim(simSeed);
    }
  };

  // SVG chart bounds
  const chartGeometry = useMemo(() => {
    if (!simReport || simReport.results.length === 0) return null;
    const allVals: number[] = [simReport.startingBankroll];
    for (const r of simReport.results) {
      allVals.push(...r.medianPath);
      if (simReport.results.length === 1) {
        for (const sp of r.samplePaths) allVals.push(...sp);
      }
    }
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    const pad = Math.max(planPrefs.unitSize * 4, (rawMax - rawMin) * 0.12);
    const minY = Math.max(0, Math.floor((rawMin - pad) / 50) * 50);
    const maxY = Math.ceil((rawMax + pad) / 50) * 50;
    const spanY = Math.max(100, maxY - minY);

    const W = 680;
    const H = 260;
    const padL = 62;
    const padR = 18;
    const padT = 16;
    const padB = 30;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const toX = (idx: number) =>
      padL + (idx / Math.max(1, simReport.xAxisHands.length - 1)) * innerW;
    const toY = (val: number) => padT + (1 - (val - minY) / spanY) * innerH;

    const pathD = (vals: number[]) =>
      vals
        .map((v, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(v).toFixed(1)}`)
        .join(' ');

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(minY + t * spanY));

    return { W, H, padL, padR, padT, padB, toX, toY, pathD, yTicks, minY, maxY };
  }, [simReport, planPrefs.unitSize]);

  return (
    <div className="flex flex-col gap-4 max-w-4xl mx-auto w-full">
      {/* Sub-tab header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex bg-slate-900/90 border border-emerald-900/70 rounded-xl p-1">
          <button
            onClick={() => setSubTab('planner')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition cursor-pointer ${
              subTab === 'planner'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Wallet className="w-4 h-4" />
            Bankroll Planner
          </button>
          <button
            onClick={openSimulator}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition cursor-pointer ${
              subTab === 'simulator'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-4 h-4" />
            Strategy Simulator
          </button>
        </div>

        <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-950/90 text-emerald-200 border border-emerald-700/60">
          Rules: {formatRulesBadge(profile.rules)}
        </span>
      </div>

      {/* Shared Bankroll & Table Limits Card */}
      <section className="bg-slate-900/85 border border-emerald-900/70 rounded-2xl p-4 flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-amber-300" />
            <h2 className="text-sm font-bold text-amber-300">Bankroll &amp; Stakes Setup</h2>
          </div>

          <button
            onClick={() => setPlannerBankroll(Math.max(50, Math.round(tableState.bankroll)))}
            className="text-xs px-2.5 py-1 rounded-lg bg-emerald-950/90 text-emerald-200 border border-emerald-700/60 hover:border-amber-400/60 cursor-pointer font-semibold"
          >
            Sync Table Bankroll ({formatMoney(tableState.bankroll)})
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Total Bankroll */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 flex flex-col gap-2">
            <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
              <span>Bankroll ($)</span>
              <span className="font-mono text-amber-300 font-bold">{formatMoney(plannerBankroll)}</span>
            </label>
            <input
              type="number"
              min={50}
              max={1000000}
              step={100}
              value={plannerBankroll}
              onChange={(e) => setPlannerBankroll(Math.max(50, Number(e.target.value) || 50))}
              className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm font-mono text-white"
            />
            <div className="flex flex-wrap gap-1">
              {BANKROLL_PRESETS.map((amt) => (
                <button
                  key={amt}
                  onClick={() => setPlannerBankroll(amt)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold cursor-pointer ${
                    plannerBankroll === amt
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  ${amt >= 1000 ? `${amt / 1000}k` : amt}
                </button>
              ))}
            </div>
          </div>

          {/* Base Unit Size */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 flex flex-col gap-2">
            <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
              <span>Base Unit / Table Min</span>
              <span className="font-mono text-emerald-300 font-bold">{formatMoney(planPrefs.unitSize)}</span>
            </label>
            <input
              type="number"
              min={5}
              max={5000}
              step={5}
              value={planPrefs.unitSize}
              onChange={(e) => updatePlan({ unitSize: Math.max(5, Number(e.target.value) || 5) })}
              className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm font-mono text-white"
            />
            <div className="flex flex-wrap gap-1">
              {UNIT_PRESETS.map((u) => (
                <button
                  key={u}
                  onClick={() => updatePlan({ unitSize: u })}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold cursor-pointer ${
                    planPrefs.unitSize === u
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  ${u}
                </button>
              ))}
            </div>
          </div>

          {/* Table Max */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 flex flex-col gap-2">
            <label className="text-xs font-semibold text-slate-300 flex items-center justify-between">
              <span>Table Max Bet</span>
              <span className="font-mono text-sky-300 font-bold">{formatMoney(planPrefs.tableMax)}</span>
            </label>
            <input
              type="number"
              min={25}
              max={50000}
              step={50}
              value={planPrefs.tableMax}
              onChange={(e) => updatePlan({ tableMax: Math.max(25, Number(e.target.value) || 100) })}
              className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm font-mono text-white"
            />
            <div className="flex flex-wrap gap-1">
              {[200, 500, 1000, 2500].map((m) => (
                <button
                  key={m}
                  onClick={() => updatePlan({ tableMax: m })}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold cursor-pointer ${
                    planPrefs.tableMax === m
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  ${m >= 1000 ? `${m / 1000}k` : m}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SUB-TAB 1: PLANNER */}
      {subTab === 'planner' && (
        <div className="flex flex-col gap-4">
          {/* Playstyle Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/75 border border-slate-800 rounded-xl p-2.5">
            <div className="flex gap-1.5">
              <button
                onClick={() => updatePlan({ mode: 'recreational' })}
                className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                  planPrefs.mode === 'recreational'
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                Recreational (Basic Strategy)
              </button>
              <button
                onClick={() => updatePlan({ mode: 'counting' })}
                className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
                  planPrefs.mode === 'counting'
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                Card Counting (Hi-Lo &amp; Kelly)
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-300 font-semibold cursor-pointer px-2">
              <input
                type="checkbox"
                checked={planPrefs.showBetAdvisorOnTable}
                onChange={(e) => updatePlan({ showBetAdvisorOnTable: e.target.checked })}
                className="accent-amber-400 w-4 h-4"
              />
              Show Bet Advisor on Table
            </label>
          </div>

          {/* RECREATIONAL PLANNER */}
          {planPrefs.mode === 'recreational' && (
            <div className="flex flex-col gap-4">
              {/* Health Banner */}
              <div
                className={`rounded-2xl p-4 border flex items-start gap-3 ${
                  recPlan.healthRating === 'comfortable'
                    ? 'bg-emerald-950/75 border-emerald-500/50 text-emerald-100'
                    : recPlan.healthRating === 'tight'
                      ? 'bg-amber-950/60 border-amber-500/50 text-amber-100'
                      : 'bg-rose-950/75 border-rose-500/50 text-rose-100'
                }`}
              >
                {recPlan.healthRating === 'comfortable' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      recPlan.healthRating === 'tight' ? 'text-amber-400' : 'text-rose-400'
                    }`}
                  />
                )}
                <div className="text-sm leading-relaxed">
                  <div className="font-bold mb-0.5">
                    {recPlan.healthRating === 'comfortable'
                      ? 'Bankroll Health: Comfortable'
                      : recPlan.healthRating === 'tight'
                        ? 'Bankroll Health: Tight for Variance'
                        : 'Bankroll Health: Underfunded'}
                  </div>
                  <p className="text-xs sm:text-sm opacity-90">{recPlan.healthSummary}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs font-mono">
                    <span className="px-2.5 py-1 rounded-lg bg-black/25 border border-white/10">
                      Recommended Session Unit (30u): <strong>{formatMoney(recPlan.recommendedSessionUnit)}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-black/25 border border-white/10">
                      Multi-Day Trip Unit (100u): <strong>{formatMoney(recPlan.recommendedTripUnit)}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Session Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 text-xs">
                <label className="flex flex-col gap-1 text-slate-300 font-semibold">
                  Hands / Hour ({handsPerHour})
                  <input
                    type="range"
                    min={40}
                    max={120}
                    step={10}
                    value={handsPerHour}
                    onChange={(e) => setHandsPerHour(Number(e.target.value))}
                    className="accent-amber-400"
                  />
                </label>
                <label className="flex flex-col gap-1 text-slate-300 font-semibold">
                  Session Length ({sessionHours} hrs)
                  <input
                    type="range"
                    min={1}
                    max={8}
                    step={1}
                    value={sessionHours}
                    onChange={(e) => setSessionHours(Number(e.target.value))}
                    className="accent-amber-400"
                  />
                </label>
                <label className="flex flex-col gap-1 text-slate-300 font-semibold">
                  Stop-Loss ({planPrefs.stopLossUnits}u = {formatMoney(recPlan.stopLossAmount)})
                  <input
                    type="range"
                    min={10}
                    max={60}
                    step={5}
                    value={planPrefs.stopLossUnits}
                    onChange={(e) => updatePlan({ stopLossUnits: Number(e.target.value) })}
                    className="accent-rose-400"
                  />
                </label>
                <label className="flex flex-col gap-1 text-slate-300 font-semibold">
                  Win Goal ({planPrefs.winGoalUnits}u = {formatMoney(recPlan.winGoalAmount)})
                  <input
                    type="range"
                    min={10}
                    max={80}
                    step={5}
                    value={planPrefs.winGoalUnits}
                    onChange={(e) => updatePlan({ winGoalUnits: Number(e.target.value) })}
                    className="accent-emerald-400"
                  />
                </label>
              </div>

              {/* Recreational KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  {
                    label: 'Units in Bankroll',
                    value: `${recPlan.totalUnits}u`,
                    sub: `${formatMoney(planPrefs.unitSize)}/hand flat`,
                    accent: 'text-amber-300',
                  },
                  {
                    label: 'Est. Hourly Cost',
                    value: formatMoney(recPlan.expectedHourlyLoss),
                    sub: `${recPlan.houseEdgePct.toFixed(2)}% house edge`,
                    accent: recPlan.houseEdgePct > 1 ? 'text-rose-400' : 'text-slate-100',
                  },
                  {
                    label: `Expected (${recPlan.handsPerSession} hands)`,
                    value: formatSignedMoney(recPlan.expectedSessionNet),
                    sub: `${sessionHours}h session avg`,
                    accent: 'text-slate-200',
                  },
                  {
                    label: 'Typical Swing (±1 SD)',
                    value: `±${formatMoney(recPlan.sessionOneSd)}`,
                    sub: 'Normal 68% variance',
                    accent: 'text-sky-300',
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-slate-900/85 border border-emerald-900/60 rounded-xl p-3.5 flex flex-col justify-between"
                  >
                    <span className="text-[11px] text-slate-400 font-semibold">{kpi.label}</span>
                    <span className={`text-xl font-extrabold font-mono mt-1 ${kpi.accent}`}>{kpi.value}</span>
                    <span className="text-[11px] text-slate-500 mt-0.5">{kpi.sub}</span>
                  </div>
                ))}
              </div>

              {/* Visual Variance Band */}
              <div className="bg-slate-900/85 border border-emerald-900/60 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white">
                    Expected {sessionHours}-Hour Session Outcome Range ({recPlan.handsPerSession} hands)
                  </h3>
                  <span className="text-xs text-slate-400">Variance dwarfs the house edge short-term</span>
                </div>

                <div className="space-y-2 text-xs font-mono">
                  <div className="flex items-center justify-between bg-slate-950/60 rounded-xl px-3 py-2.5 border border-slate-800">
                    <span className="text-slate-300 font-sans font-semibold">68% of sessions (±1 SD)</span>
                    <span>
                      <span className="text-rose-300 font-bold">{formatSignedMoney(recPlan.sessionRange68[0])}</span>
                      <span className="text-slate-500 mx-2">to</span>
                      <span className="text-emerald-300 font-bold">{formatSignedMoney(recPlan.sessionRange68[1])}</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between bg-slate-950/60 rounded-xl px-3 py-2.5 border border-slate-800">
                    <span className="text-slate-300 font-sans font-semibold">95% of sessions (±2 SD)</span>
                    <span>
                      <span className="text-rose-400 font-bold">{formatSignedMoney(recPlan.sessionRange95[0])}</span>
                      <span className="text-slate-500 mx-2">to</span>
                      <span className="text-emerald-400 font-bold">{formatSignedMoney(recPlan.sessionRange95[1])}</span>
                    </span>
                  </div>
                </div>

                <div className="bg-emerald-950/40 border border-emerald-800/40 rounded-xl p-3 text-xs text-emerald-100/90 leading-relaxed space-y-1">
                  <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    Why Flat Betting + Stop-Loss Beats Betting Systems
                  </div>
                  <p>
                    Without card counting, every hand has the same negative expectation ({recPlan.houseEdgePct.toFixed(2)}% house edge).
                    Systems like Martingale or 1-3-2-6 cannot overcome that math—they only increase average bet size and Risk of Ruin.
                    Stick to flat 1u bets on <strong>3:2 tables</strong> and use your <strong>{formatMoney(recPlan.stopLossAmount)}</strong> stop-loss to protect your trip bankroll.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* CARD COUNTING / KELLY PLANNER */}
          {planPrefs.mode === 'counting' && (
            <div className="flex flex-col gap-4">
              {/* Counting Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-slate-300">Hi-Lo Bet Spread</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['1_6', '1_8', '1_12'] as SpreadPresetId[]).map((id) => (
                      <button
                        key={id}
                        onClick={() => updatePlan({ spreadPreset: id })}
                        className={`py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
                          planPrefs.spreadPreset === id
                            ? 'bg-amber-400 text-slate-950 shadow'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        1–{SPREAD_RAMPS[id].maxUnits}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-slate-300">Kelly Risk Tolerance</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        [0.25, 'Quarter (Safe)'],
                        [0.5, 'Half (Std)'],
                        [1, 'Full (Agg.)'],
                      ] as [KellyFraction, string][]
                    ).map(([frac, label]) => (
                      <button
                        key={frac}
                        onClick={() => updatePlan({ kellyFraction: frac })}
                        className={`py-2 rounded-lg text-xs font-bold cursor-pointer transition ${
                          planPrefs.kellyFraction === frac
                            ? 'bg-sky-400 text-slate-950 shadow'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Warning Banner if Unprofitable or High RoR */}
              {countPlan.warningNote && (
                <div className="rounded-2xl p-4 border bg-rose-950/75 border-rose-500/50 text-rose-100 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm leading-relaxed">{countPlan.warningNote}</div>
                </div>
              )}

              {/* Counting KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  {
                    label: 'Est. EV / Hour',
                    value: formatSignedMoney(countPlan.evPerHour),
                    sub: `${countPlan.evPerHandPct >= 0 ? '+' : ''}${countPlan.evPerHandPct}% edge on ${formatMoney(countPlan.avgBetDollars)} avg`,
                    accent: countPlan.evPerHour > 0 ? 'text-emerald-300' : 'text-rose-400',
                  },
                  {
                    label: 'Risk of Ruin (RoR)',
                    value: `${countPlan.riskOfRuinPct}%`,
                    sub:
                      countPlan.recommendedSafeUnitFor5PctRor !== null
                        ? `≤5% RoR unit: ${formatMoney(countPlan.recommendedSafeUnitFor5PctRor)}`
                        : 'Negative EV game',
                    accent:
                      countPlan.riskOfRuinPct <= 5
                        ? 'text-emerald-300'
                        : countPlan.riskOfRuinPct <= 15
                          ? 'text-amber-300'
                          : 'text-rose-400',
                  },
                  {
                    label: 'Hourly Swing (1 SD)',
                    value: `±${formatMoney(countPlan.hourlySd)}`,
                    sub: `${handsPerHour} hands/hr`,
                    accent: 'text-sky-300',
                  },
                  {
                    label: 'N0 (Overcome Variance)',
                    value: countPlan.n0Hands ? `${(countPlan.n0Hands / 1000).toFixed(1)}k` : '∞',
                    sub: countPlan.n0Hands ? `~${Math.round(countPlan.n0Hands / handsPerHour)} hrs to 1 SD` : 'Needs positive EV',
                    accent: 'text-amber-300',
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-slate-900/85 border border-emerald-900/60 rounded-xl p-3.5 flex flex-col justify-between"
                  >
                    <span className="text-[11px] text-slate-400 font-semibold">{kpi.label}</span>
                    <span className={`text-xl font-extrabold font-mono mt-1 ${kpi.accent}`}>{kpi.value}</span>
                    <span className="text-[11px] text-slate-500 mt-0.5">{kpi.sub}</span>
                  </div>
                ))}
              </div>

              {/* True Count Bet Ramp Table */}
              <div className="bg-slate-900/85 border border-emerald-900/60 rounded-2xl p-4 overflow-x-auto">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4" />
                    Hi-Lo Bet Spread vs. Fractional Kelly Ramp
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Each +1 TC adds ~+0.50% player edge
                  </span>
                </div>
                <table className="w-full min-w-[460px] text-xs border-collapse">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800 text-left">
                      <th className="py-2 px-2">True Count</th>
                      <th className="py-2 px-2 text-right">Freq %</th>
                      <th className="py-2 px-2 text-right">Est. Edge</th>
                      <th className="py-2 px-2 text-right">Spread Bet</th>
                      <th className="py-2 px-2 text-right">Kelly Bet</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {countPlan.ramp.map((row) => (
                      <tr
                        key={row.tc}
                        className={`border-b border-slate-800/60 ${
                          row.edgePct > 0 ? 'bg-emerald-950/25' : ''
                        }`}
                      >
                        <td className="py-2 px-2 font-bold text-white">TC {row.tcLabel}</td>
                        <td className="py-2 px-2 text-right text-slate-400">{row.frequencyPct.toFixed(1)}%</td>
                        <td
                          className={`py-2 px-2 text-right font-bold ${
                            row.edgePct > 0 ? 'text-emerald-300' : 'text-rose-300/90'
                          }`}
                        >
                          {row.edgePct > 0 ? `+${row.edgePct.toFixed(1)}%` : `${row.edgePct.toFixed(1)}%`}
                        </td>
                        <td className="py-2 px-2 text-right text-amber-300 font-bold">
                          {formatMoney(row.spreadBet)} <span className="text-slate-500">({row.spreadUnits}u)</span>
                        </td>
                        <td className="py-2 px-2 text-right text-sky-300 font-bold">
                          {formatMoney(row.kellyBet)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: REAL-ENGINE STRATEGY SIMULATOR */}
      {subTab === 'simulator' && (
        <div className="flex flex-col gap-4">
          {/* Strategy Selector + Run Controls */}
          <div className="bg-slate-900/85 border border-emerald-900/70 rounded-2xl p-4 flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Compare Strategies (Real Blackjack Shoes + Basic Strategy)
              </span>
              <span className="text-[11px] text-slate-400">
                All strategies play the exact same dealt shoes per session
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {ALL_STRATEGY_IDS.map((id) => {
                const meta = BETTING_STRATEGIES[id];
                const active = selectedStrategies.includes(id);
                return (
                  <button
                    key={id}
                    onClick={() => toggleStrategy(id)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-slate-800 text-white border-white/30 shadow'
                        : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color, opacity: active ? 1 : 0.35 }}
                    />
                    {meta.shortName}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="flex items-center gap-1.5 text-slate-300 font-semibold">
                  Hands/Session:
                  <select
                    value={simHands}
                    onChange={(e) => setSimHands(Number(e.target.value))}
                    className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-white font-mono"
                  >
                    <option value={100}>100</option>
                    <option value={200}>200</option>
                    <option value={400}>400</option>
                  </select>
                </label>
                <label className="flex items-center gap-1.5 text-slate-300 font-semibold">
                  Sessions:
                  <select
                    value={simSessions}
                    onChange={(e) => setSimSessions(Number(e.target.value))}
                    className="rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-white font-mono"
                  >
                    <option value={40}>40</option>
                    <option value={60}>60</option>
                    <option value={100}>100</option>
                  </select>
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-300 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enforceGuards}
                    onChange={(e) => setEnforceGuards(e.target.checked)}
                    className="accent-amber-400 w-3.5 h-3.5"
                  />
                  Stop-Loss ({planPrefs.stopLossUnits}u) &amp; Win-Goal ({planPrefs.winGoalUnits}u)
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleRunSim(simSeed)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs shadow cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run Simulation
                </button>
                <button
                  onClick={() => {
                    const next = simSeed + 137;
                    setSimSeed(next);
                    handleRunSim(next);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer"
                  title="Run with a fresh batch of random shoes"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  New Shoes
                </button>
              </div>
            </div>
          </div>

          {/* Trajectory SVG Chart */}
          {simReport && chartGeometry && (
            <div className="bg-slate-900/85 border border-emerald-900/60 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-amber-300">
                  Median Bankroll Trajectory ({simReport.numSessions} sessions × {simReport.handsPerSession} hands)
                </h3>
                <div className="flex flex-wrap gap-3 text-[11px]">
                  {simReport.results.map((r) => (
                    <span key={r.strategyId} className="inline-flex items-center gap-1.5 text-slate-200 font-semibold">
                      <span
                        className="w-3 h-1 rounded-full inline-block"
                        style={{ backgroundColor: BETTING_STRATEGIES[r.strategyId].color }}
                      />
                      {BETTING_STRATEGIES[r.strategyId].shortName}
                    </span>
                  ))}
                </div>
              </div>

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
                  className="w-full h-auto min-w-[460px] select-none"
                  role="img"
                  aria-label="Bankroll simulation trajectory chart"
                >
                  {/* Grid lines + Y labels */}
                  {chartGeometry.yTicks.map((val) => {
                    const y = chartGeometry.toY(val);
                    return (
                      <g key={val}>
                        <line
                          x1={chartGeometry.padL}
                          x2={chartGeometry.W - chartGeometry.padR}
                          y1={y}
                          y2={y}
                          stroke="#1e293b"
                          strokeWidth="1"
                        />
                        <text
                          x={chartGeometry.padL - 8}
                          y={y + 4}
                          textAnchor="end"
                          fill="#94a3b8"
                          fontSize="10"
                          fontFamily="monospace"
                        >
                          ${val.toLocaleString()}
                        </text>
                      </g>
                    );
                  })}

                  {/* Starting bankroll dashed line */}
                  <line
                    x1={chartGeometry.padL}
                    x2={chartGeometry.W - chartGeometry.padR}
                    y1={chartGeometry.toY(simReport.startingBankroll)}
                    y2={chartGeometry.toY(simReport.startingBankroll)}
                    stroke="#64748b"
                    strokeDasharray="4 4"
                    strokeWidth="1.2"
                  />

                  {/* Sample individual paths when inspecting a single strategy */}
                  {simReport.results.length === 1 &&
                    simReport.results[0].samplePaths.map((sp, i) => (
                      <path
                        key={i}
                        d={chartGeometry.pathD(sp)}
                        fill="none"
                        stroke={BETTING_STRATEGIES[simReport.results[0].strategyId].color}
                        strokeOpacity="0.25"
                        strokeWidth="1.2"
                      />
                    ))}

                  {/* Median trajectories */}
                  {simReport.results.map((r) => (
                    <path
                      key={r.strategyId}
                      d={chartGeometry.pathD(r.medianPath)}
                      fill="none"
                      stroke={BETTING_STRATEGIES[r.strategyId].color}
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  ))}

                  {/* X-axis labels */}
                  {[0, Math.floor(simReport.xAxisHands.length / 2), simReport.xAxisHands.length - 1].map((idx) => (
                    <text
                      key={idx}
                      x={chartGeometry.toX(idx)}
                      y={chartGeometry.H - 8}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      Hand {simReport.xAxisHands[idx]}
                    </text>
                  ))}
                </svg>
              </div>
            </div>
          )}

          {/* Metrics Comparison Table + Takeaways */}
          {simReport && (
            <div className="flex flex-col gap-3">
              <div className="bg-slate-900/85 border border-emerald-900/60 rounded-2xl p-4 overflow-x-auto">
                <h3 className="text-sm font-bold text-white mb-2.5">Monte Carlo Results Breakdown</h3>
                <table className="w-full min-w-[580px] text-xs border-collapse">
                  <thead>
                    <tr className="text-slate-400 border-b border-slate-800 text-left">
                      <th className="py-2 px-2">Strategy</th>
                      <th className="py-2 px-2 text-right">Avg Net</th>
                      <th className="py-2 px-2 text-right">Median End</th>
                      <th className="py-2 px-2 text-right">Win %</th>
                      <th className="py-2 px-2 text-right">Ruin %</th>
                      <th className="py-2 px-2 text-right">Avg Drawdown</th>
                      <th className="py-2 px-2 text-right">Avg / Max Bet</th>
                      <th className="py-2 px-2 text-right">Realized EV</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {simReport.results.map((r) => {
                      const meta = BETTING_STRATEGIES[r.strategyId];
                      return (
                        <tr key={r.strategyId} className="border-b border-slate-800/60">
                          <td className="py-2.5 px-2 font-sans font-bold text-white">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: meta.color }}
                              />
                              {meta.shortName}
                            </span>
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-bold ${
                              r.avgNetProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {formatSignedMoney(r.avgNetProfit)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-slate-200">
                            {formatMoney(r.medianEndingBankroll)}
                          </td>
                          <td className="py-2.5 px-2 text-right text-slate-200">{r.winSessionRatePct}%</td>
                          <td
                            className={`py-2.5 px-2 text-right font-bold ${
                              r.ruinRatePct > 5 ? 'text-rose-400' : 'text-emerald-300'
                            }`}
                          >
                            {r.ruinRatePct}%
                          </td>
                          <td className="py-2.5 px-2 text-right text-amber-200">{r.avgMaxDrawdownPct}%</td>
                          <td className="py-2.5 px-2 text-right text-slate-300">
                            ${r.avgBetSize} / ${r.maxBetHit}
                          </td>
                          <td
                            className={`py-2.5 px-2 text-right font-bold ${
                              r.empiricalEvPct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {r.empiricalEvPct >= 0 ? `+${r.empiricalEvPct}%` : `${r.empiricalEvPct}%`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Per-Strategy Takeaways */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {simReport.results.map((r) => {
                  const meta = BETTING_STRATEGIES[r.strategyId];
                  return (
                    <div
                      key={r.strategyId}
                      className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 text-xs leading-relaxed"
                    >
                      <div className="font-bold text-white flex items-center gap-1.5 mb-1">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.name}
                      </div>
                      <p className="text-slate-300">{r.takeaway}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

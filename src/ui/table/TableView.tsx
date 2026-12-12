import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  HelpCircle,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { getRecommendedBet } from '../../engine/bankroll';
import { evaluateHand, formatHandTotal } from '../../engine/hand';
import { formatRulesBadge } from '../../engine/rules';
import { getShoeMetrics, getUpcardKey } from '../../engine/shoe';
import {
  formatActionName,
  getInsuranceAdvice,
  getMistakeFeedback,
  getOptimalPlay,
} from '../../engine/strategy';
import { getLegalActions, MIN_BET } from '../../engine/table';
import type { PlayerAction, StrategyAdvice } from '../../engine/types';
import { useApp } from '../../state/AppContext';
import { DiscardTray } from '../components/DiscardTray';
import { PlayingCard } from '../components/PlayingCard';

interface CoachInterruption {
  chosenAction: PlayerAction | 'TAKE_INSURANCE';
  optimalAction: string;
  handLabel: string;
  dealerUpcard: string;
  explanation: string;
  mistakeFeedback: string;
  memoryRule: string;
  fallbackNote?: string;
}

const CHIPS = [
  { value: 5, bg: 'bg-rose-600 border-rose-300', label: '$5' },
  { value: 25, bg: 'bg-emerald-600 border-emerald-300', label: '$25' },
  { value: 100, bg: 'bg-slate-800 border-amber-400', label: '$100' },
  { value: 500, bg: 'bg-purple-700 border-purple-300', label: '$500' },
];

export function TableView() {
  const {
    profile,
    tableState,
    dispatchTable,
    updatePreferences,
    recordDecision,
    setActiveTab,
  } = useApp();

  const [coachModal, setCoachModal] = useState<CoachInterruption | null>(null);
  const [countQuizOpen, setCountQuizOpen] = useState(false);
  const [rcInput, setRcInput] = useState('0');
  const [tcInput, setTcInput] = useState('0');
  const [countQuizResult, setCountQuizResult] = useState<{
    rcOk: boolean;
    tcOk: boolean;
    actualRc: number;
    actualTc: number;
    decksLeft: number;
  } | null>(null);
  const [lastFeedback, setLastFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const { coachMode, showCountHud, countCheckInterval, bankrollPlan } = profile.preferences;

  const legalActions = useMemo(() => getLegalActions(tableState), [tableState]);

  const hiddenCount =
    tableState.dealerCards.length >= 2 && !tableState.dealerHoleRevealed ? 1 : 0;

  const shoeMetrics = useMemo(
    () => getShoeMetrics(tableState.shoe, hiddenCount, tableState.rules.trueCountMethod),
    [tableState.shoe, hiddenCount, tableState.rules.trueCountMethod]
  );

  const recommendedBet = useMemo(
    () =>
      getRecommendedBet({
        bankroll: tableState.bankroll,
        trueCount: shoeMetrics.trueCount,
        rules: tableState.rules,
        unitSize: bankrollPlan.unitSize,
        tableMax: bankrollPlan.tableMax,
        spreadPreset: bankrollPlan.spreadPreset,
        kellyFraction: bankrollPlan.kellyFraction,
        mode: bankrollPlan.mode === 'counting' ? 'hilo_spread' : 'flat',
      }),
    [tableState.bankroll, tableState.rules, shoeMetrics.trueCount, bankrollPlan]
  );

  const recommendedKellyBet = useMemo(
    () =>
      getRecommendedBet({
        bankroll: tableState.bankroll,
        trueCount: shoeMetrics.trueCount,
        rules: tableState.rules,
        unitSize: bankrollPlan.unitSize,
        tableMax: bankrollPlan.tableMax,
        spreadPreset: bankrollPlan.spreadPreset,
        kellyFraction: bankrollPlan.kellyFraction,
        mode: 'kelly_hilo',
      }),
    [tableState.bankroll, tableState.rules, shoeMetrics.trueCount, bankrollPlan]
  );

  // Trigger periodic mid-shoe count check-in on settlement if configured
  useEffect(() => {
    if (
      countCheckInterval > 0 &&
      tableState.phase === 'SETTLEMENT' &&
      tableState.roundNumber > 0 &&
      tableState.roundNumber % countCheckInterval === 0
    ) {
      setCountQuizResult(null);
      setRcInput('0');
      setTcInput('0');
      setCountQuizOpen(true);
    }
  }, [countCheckInterval, tableState.phase, tableState.roundNumber]);

  const dealerEval = useMemo(() => {
    if (tableState.dealerCards.length === 0) return null;
    if (!tableState.dealerHoleRevealed) {
      return evaluateHand([tableState.dealerCards[0]], false);
    }
    return evaluateHand(tableState.dealerCards, false);
  }, [tableState.dealerCards, tableState.dealerHoleRevealed]);

  const handlePlayerDecision = useCallback(
    (action: PlayerAction) => {
      if (tableState.phase !== 'PLAYER_TURN' || !legalActions.includes(action)) return;
      const hand = tableState.playerHands[tableState.activeHandIndex];
      const upcard = tableState.dealerCards[0];
      if (!hand || !upcard) return;

      const advice: StrategyAdvice = getOptimalPlay(
        hand.cards,
        upcard,
        tableState.rules,
        legalActions,
        hand.isFromSplit
      );

      const isCorrect = action === advice.resolvedAction;
      const upKey = getUpcardKey(upcard.rank);

      recordDecision(
        advice.matchupKey,
        isCorrect,
        isCorrect
          ? undefined
          : {
              timestamp: Date.now(),
              matchupKey: advice.matchupKey,
              handLabel: advice.handLabel,
              dealerUpcard: upKey,
              chosenAction: formatActionName(action),
              optimalAction: formatActionName(advice.resolvedAction),
              source: 'table',
            }
      );

      if (!isCorrect && coachMode) {
        setCoachModal({
          chosenAction: action,
          optimalAction: formatActionName(advice.resolvedAction),
          handLabel: advice.handLabel,
          dealerUpcard: upKey,
          explanation: advice.explanation,
          mistakeFeedback: getMistakeFeedback(
            advice.category,
            advice.handKey,
            upKey,
            action,
            advice.resolvedAction,
            tableState.rules
          ),
          memoryRule: advice.memoryRule,
          fallbackNote: advice.fallbackNote,
        });
        return;
      }

      if (coachMode) {
        setLastFeedback({
          ok: true,
          text: `Correct: ${formatActionName(action)} on ${advice.handLabel} vs. ${upKey}`,
        });
      } else {
        setLastFeedback(null);
      }
      dispatchTable({ type: 'PLAYER_ACTION', action });
    },
    [tableState, legalActions, coachMode, recordDecision, dispatchTable]
  );

  const handleInsuranceDecision = useCallback(
    (take: boolean) => {
      if (tableState.phase !== 'INSURANCE') return;
      const insAdvice = getInsuranceAdvice();
      const isCorrect = !take;

      recordDecision(
        insAdvice.matchupKey,
        isCorrect,
        isCorrect
          ? undefined
          : {
              timestamp: Date.now(),
              matchupKey: insAdvice.matchupKey,
              handLabel: 'Insurance vs. A',
              dealerUpcard: 'A',
              chosenAction: 'Take Insurance',
              optimalAction: 'Decline Insurance',
              source: 'table',
            }
      );

      if (take && coachMode) {
        setCoachModal({
          chosenAction: 'TAKE_INSURANCE',
          optimalAction: 'Decline Insurance',
          handLabel: 'Insurance Offer',
          dealerUpcard: 'A',
          explanation: insAdvice.explanation,
          mistakeFeedback: insAdvice.mistakeFeedback,
          memoryRule: insAdvice.memoryRule,
        });
        return;
      }

      dispatchTable({ type: take ? 'TAKE_INSURANCE' : 'DECLINE_INSURANCE' });
    },
    [tableState.phase, coachMode, recordDecision, dispatchTable]
  );

  const handlePlayAnyway = () => {
    if (!coachModal) return;
    const chosen = coachModal.chosenAction;
    setCoachModal(null);
    if (chosen === 'TAKE_INSURANCE') {
      dispatchTable({ type: 'TAKE_INSURANCE' });
    } else {
      dispatchTable({ type: 'PLAYER_ACTION', action: chosen });
    }
  };

  const handleChangeBet = useCallback(() => {
    setLastFeedback(null);
    dispatchTable({ type: 'NEW_ROUND' });
  }, [dispatchTable]);

  const handleRebetAndDeal = useCallback(() => {
    setLastFeedback(null);
    dispatchTable({ type: 'NEW_ROUND' });
    if (tableState.bankroll >= MIN_BET) {
      dispatchTable({ type: 'DEAL' });
    }
  }, [dispatchTable, tableState.bankroll]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (coachModal || countQuizOpen) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();

      if (tableState.phase === 'PLAYER_TURN') {
        if (key === 'h') handlePlayerDecision('HIT');
        else if (key === 's') handlePlayerDecision('STAND');
        else if (key === 'd') handlePlayerDecision('DOUBLE');
        else if (key === 'p') handlePlayerDecision('SPLIT');
        else if (key === 'r') handlePlayerDecision('SURRENDER');
      } else if (tableState.phase === 'BETTING' && (key === ' ' || key === 'enter')) {
        e.preventDefault();
        setLastFeedback(null);
        dispatchTable({ type: 'DEAL' });
      } else if (tableState.phase === 'SETTLEMENT' && (key === ' ' || key === 'enter')) {
        e.preventDefault();
        handleRebetAndDeal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    coachModal,
    countQuizOpen,
    tableState.phase,
    handlePlayerDecision,
    dispatchTable,
    handleRebetAndDeal,
  ]);

  const submitCountQuiz = () => {
    const userRc = Number.parseInt(rcInput, 10);
    const userTc = Number.parseInt(tcInput, 10);
    setCountQuizResult({
      rcOk: userRc === shoeMetrics.runningCount,
      tcOk: userTc === shoeMetrics.trueCount,
      actualRc: shoeMetrics.runningCount,
      actualTc: shoeMetrics.trueCount,
      decksLeft: shoeMetrics.estimatedDecksRemaining,
    });
  };

  const formatMoney = (n: number) =>
    n % 1 === 0 ? `$${n.toLocaleString()}` : `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="flex flex-col gap-3 max-w-4xl mx-auto w-full">
      {/* Top Status & Quick Toggles Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-emerald-900/70 rounded-xl px-3 py-2">
        <div className="flex items-center gap-3">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Bankroll</div>
            <div className="text-lg font-bold text-amber-300 font-mono leading-tight">
              {formatMoney(tableState.bankroll)}
            </div>
          </div>
          {tableState.bankroll < 100 && (
            <button
              onClick={() => dispatchTable({ type: 'TOP_UP_BANKROLL', amount: 1000 })}
              className="text-xs px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-400/40 hover:bg-amber-500/30 font-semibold cursor-pointer"
            >
              +$1,000
            </button>
          )}
          <button
            onClick={() => setActiveTab('stats')}
            className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-950/90 text-emerald-200 border border-emerald-700/60 hover:border-amber-400/50 cursor-pointer"
            title="Configure Vegas table rules"
          >
            {formatRulesBadge(tableState.rules)}
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={() => updatePreferences({ coachMode: !coachMode })}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              coachMode
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                : 'bg-slate-800/80 text-slate-400 border-slate-700'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            Coach {coachMode ? 'ON' : 'OFF'}
          </button>

          <button
            onClick={() => updatePreferences({ showCountHud: !showCountHud })}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              showCountHud
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                : 'bg-slate-800/80 text-slate-400 border-slate-700'
            }`}
            title="Show/hide live Hi-Lo count"
          >
            {showCountHud ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            Count
          </button>

          <button
            onClick={() => {
              setCountQuizResult(null);
              setRcInput('0');
              setTcInput('0');
              setCountQuizOpen(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/40 hover:bg-sky-500/25 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Quiz RC
          </button>
        </div>
      </div>

      {/* Optional Live Count HUD */}
      {showCountHud && (
        <div className="grid grid-cols-3 gap-2 bg-slate-900/90 border border-amber-500/30 rounded-xl px-3 py-2 text-center">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Running Count</div>
            <div className="text-base font-bold font-mono text-amber-300">
              {shoeMetrics.runningCount > 0 ? `+${shoeMetrics.runningCount}` : shoeMetrics.runningCount}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Decks Left (~0.5)</div>
            <div className="text-base font-bold font-mono text-emerald-200">
              {shoeMetrics.estimatedDecksRemaining.toFixed(1)}D
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">
              True Count ({tableState.rules.trueCountMethod})
            </div>
            <div className="text-base font-bold font-mono text-sky-300">
              {shoeMetrics.trueCount > 0 ? `+${shoeMetrics.trueCount}` : shoeMetrics.trueCount}
            </div>
          </div>
        </div>
      )}

      {/* Main Casino Felt Table */}
      <div className="felt-surface relative rounded-2xl border-2 border-amber-500/30 shadow-2xl p-4 sm:p-6 min-h-[370px] sm:min-h-[420px] flex flex-col justify-between overflow-hidden">
        {/* Decorative table text */}
        <div className="pointer-events-none select-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex flex-col items-center opacity-15">
          <div className="text-xs sm:text-sm font-bold tracking-[0.35em] text-amber-200 uppercase">
            Blackjack Pays {tableState.rules.blackjackPayout}
          </div>
          <div className="text-[10px] sm:text-xs tracking-[0.25em] text-emerald-100 uppercase mt-1">
            Dealer {tableState.rules.dealerHitsSoft17 ? 'Hits' : 'Stands On'} Soft 17 · Insurance Pays 2 to 1
          </div>
        </div>

        {/* Reshuffle Notice */}
        {tableState.justReshuffled && (
          <div className="relative z-10 mb-2 mx-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            Cut card reached — fresh {tableState.rules.decks}-deck shoe shuffled (RC reset to 0)
          </div>
        )}

        {/* Top Row: Dealer Area + Discard Tray */}
        <div className="relative z-10 flex items-start justify-between gap-4">
          <div className="flex-1 flex flex-col items-center">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs uppercase tracking-widest text-emerald-200/80 font-semibold">
                Dealer
              </span>
              {dealerEval && (
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-950/70 text-white border border-emerald-500/30">
                  {tableState.dealerHoleRevealed ? formatHandTotal(dealerEval) : `Showing ${tableState.dealerCards[0].rank}`}
                </span>
              )}
            </div>

            <div className="flex items-center justify-center min-h-[112px] sm:min-h-[128px]">
              {tableState.dealerCards.length === 0 ? (
                <div className="w-20 h-28 sm:w-22 sm:h-32 rounded-xl border-2 border-dashed border-emerald-400/25 flex items-center justify-center text-emerald-200/30 text-xs">
                  Dealer
                </div>
              ) : (
                tableState.dealerCards.map((card, i) => (
                  <PlayingCard
                    key={`d-${i}-${card.rank}-${card.suit}`}
                    card={card}
                    faceDown={i === 1 && !tableState.dealerHoleRevealed}
                    overlap={i > 0}
                  />
                ))
              )}
            </div>
          </div>

          {/* Visual Discard Tray */}
          <div className="shrink-0">
            <DiscardTray
              totalDecks={tableState.rules.decks}
              dealtCards={shoeMetrics.seenCards}
              compact
              showNumbers={showCountHud}
            />
          </div>
        </div>

        {/* Center Coach Positive Micro-Feedback / Settlement Banner */}
        <div className="relative z-10 my-3 min-h-[28px] flex items-center justify-center">
          {tableState.phase === 'SETTLEMENT' ? (
            <div
              className={`px-4 py-1.5 rounded-full text-sm font-bold border shadow-lg ${
                tableState.lastRoundNet > 0
                  ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60'
                  : tableState.lastRoundNet < 0
                    ? 'bg-rose-500/25 text-rose-200 border-rose-400/60'
                    : 'bg-slate-800/80 text-slate-200 border-slate-500/50'
              }`}
            >
              {tableState.lastRoundNet > 0
                ? `Round Won: +${formatMoney(tableState.lastRoundNet)}`
                : tableState.lastRoundNet < 0
                  ? `Round Lost: -${formatMoney(Math.abs(tableState.lastRoundNet))}`
                  : 'Push — Bet Returned'}
            </div>
          ) : lastFeedback && coachMode ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 text-xs font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              {lastFeedback.text}
            </div>
          ) : null}
        </div>

        {/* Bottom Felt Row: Player Hand(s) */}
        <div className="relative z-10 flex flex-wrap items-end justify-center gap-4 sm:gap-6">
          {tableState.playerHands.length === 0 ? (
            <div className="flex flex-col items-center gap-2">
              <div className="w-20 h-20 rounded-full border-2 border-amber-400/50 bg-emerald-950/60 flex flex-col items-center justify-center shadow-inner">
                <span className="text-[10px] uppercase tracking-wider text-amber-200/70">Bet</span>
                <span className="text-base font-bold text-amber-300 font-mono">
                  {formatMoney(tableState.currentBet)}
                </span>
              </div>
              <span className="text-xs text-emerald-200/70">Select chips below & tap Deal</span>
            </div>
          ) : (
            tableState.playerHands.map((hand, idx) => {
              const ev = evaluateHand(hand.cards, hand.isFromSplit);
              const isActive =
                tableState.phase === 'PLAYER_TURN' && idx === tableState.activeHandIndex;
              const outcomeColors =
                hand.outcome === 'blackjack'
                  ? 'bg-amber-400 text-slate-950'
                  : hand.outcome === 'win'
                    ? 'bg-emerald-500 text-slate-950'
                    : hand.outcome === 'push'
                      ? 'bg-slate-400 text-slate-950'
                      : hand.outcome === 'surrender'
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-rose-500 text-white';

              return (
                <div
                  key={hand.id}
                  className={`flex flex-col items-center gap-2 p-2.5 rounded-2xl transition ${
                    isActive
                      ? 'gold-glow bg-emerald-950/50'
                      : 'bg-black/15 border border-white/5'
                  }`}
                >
                  <div className="flex items-center justify-center">
                    {hand.cards.map((card, cIdx) => (
                      <PlayingCard
                        key={`${hand.id}-${cIdx}-${card.rank}-${card.suit}`}
                        card={card}
                        overlap={cIdx > 0}
                        size={tableState.playerHands.length > 2 ? 'sm' : 'md'}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap justify-center">
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-slate-950/80 text-white border border-white/15">
                      {formatHandTotal(ev)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-xs font-mono font-semibold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                      {formatMoney(hand.bet)}
                      {hand.isDoubled ? ' (2x)' : ''}
                    </span>
                    {hand.outcome && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wide ${outcomeColors}`}
                      >
                        {hand.outcome}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Action Controls (Thumb Zone) */}
      <div className="bg-slate-900/90 border border-emerald-900/70 rounded-2xl p-3 sm:p-4">
        {tableState.phase === 'BETTING' && (
          <div className="flex flex-col gap-3">
            {bankrollPlan.showBetAdvisorOnTable && recommendedBet.bet >= MIN_BET && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-950/60 border border-emerald-700/40 rounded-xl px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-emerald-300 font-bold uppercase tracking-wider text-[10px]">
                    {bankrollPlan.mode === 'counting' ? 'Hi-Lo Bet Advisor' : 'Bankroll Advisor'}
                  </span>
                  <span className="text-slate-200">{recommendedBet.reason}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => dispatchTable({ type: 'SET_BET', amount: recommendedBet.bet })}
                    className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 border border-amber-400/40 font-mono font-bold cursor-pointer"
                  >
                    Use {formatMoney(recommendedBet.bet)}
                  </button>
                  {bankrollPlan.mode === 'counting' && recommendedKellyBet.bet !== recommendedBet.bet && (
                    <button
                      onClick={() => dispatchTable({ type: 'SET_BET', amount: recommendedKellyBet.bet })}
                      className="px-2.5 py-1 rounded-lg bg-sky-400/20 hover:bg-sky-400/30 text-sky-300 border border-sky-400/40 font-mono font-bold cursor-pointer"
                      title={recommendedKellyBet.reason}
                    >
                      Kelly {formatMoney(recommendedKellyBet.bet)}
                    </button>
                  )}
                  <button
                    onClick={() => setActiveTab('bankroll')}
                    className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer ml-1"
                  >
                    Plan
                  </button>
                </div>
              </div>
            )}
            <div className="flex items-center justify-center gap-2.5 sm:gap-3 flex-wrap">
              {CHIPS.map((chip) => (
                <button
                  key={chip.value}
                  onClick={() => dispatchTable({ type: 'ADD_CHIP', amount: chip.value })}
                  disabled={tableState.currentBet + chip.value > tableState.bankroll}
                  className={`w-13 h-13 sm:w-14 sm:h-14 rounded-full border-4 border-dashed font-bold text-xs sm:text-sm text-white shadow-lg transition active:scale-95 disabled:opacity-35 cursor-pointer ${chip.bg}`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-4 gap-2">
              <button
                onClick={() => dispatchTable({ type: 'CLEAR_BET' })}
                className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-sm cursor-pointer"
              >
                Clear
              </button>
              <button
                onClick={() => dispatchTable({ type: 'REBET' })}
                className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm cursor-pointer"
              >
                Rebet
              </button>
              <button
                onClick={() => {
                  setLastFeedback(null);
                  dispatchTable({ type: 'DEAL' });
                }}
                disabled={tableState.currentBet < MIN_BET || tableState.currentBet > tableState.bankroll}
                className="col-span-2 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-extrabold text-base tracking-wide shadow-lg cursor-pointer"
              >
                Deal ({formatMoney(tableState.currentBet)})
              </button>
            </div>
          </div>
        )}

        {tableState.phase === 'INSURANCE' && (
          <div className="flex flex-col gap-3 text-center">
            <div className="flex items-center justify-center gap-2 text-amber-300 font-semibold text-sm">
              <ShieldAlert className="w-4 h-4" />
              Dealer shows an Ace — Insurance pays 2:1 (costs {formatMoney(tableState.playerHands[0].bet / 2)})
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => handleInsuranceDecision(false)}
                className="py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm sm:text-base cursor-pointer"
              >
                No Insurance
              </button>
              <button
                onClick={() => handleInsuranceDecision(true)}
                className="py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/40 font-bold text-sm sm:text-base cursor-pointer"
              >
                Take Insurance
              </button>
            </div>
          </div>
        )}

        {tableState.phase === 'PLAYER_TURN' && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <button
                onClick={() => handlePlayerDecision('HIT')}
                disabled={!legalActions.includes('HIT')}
                className="py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-30 text-white font-bold text-base shadow cursor-pointer"
              >
                Hit <span className="hidden sm:inline text-xs opacity-70 ml-1">[H]</span>
              </button>
              <button
                onClick={() => handlePlayerDecision('STAND')}
                disabled={!legalActions.includes('STAND')}
                className="py-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-30 text-white font-bold text-base shadow cursor-pointer"
              >
                Stand <span className="hidden sm:inline text-xs opacity-70 ml-1">[S]</span>
              </button>
              <button
                onClick={() => handlePlayerDecision('DOUBLE')}
                disabled={!legalActions.includes('DOUBLE')}
                className="py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-25 text-slate-950 font-bold text-base shadow cursor-pointer"
              >
                Double <span className="hidden sm:inline text-xs opacity-70 ml-1">[D]</span>
              </button>
              <button
                onClick={() => handlePlayerDecision('SPLIT')}
                disabled={!legalActions.includes('SPLIT')}
                className="py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-25 text-slate-950 font-bold text-base shadow cursor-pointer"
              >
                Split <span className="hidden sm:inline text-xs opacity-70 ml-1">[P]</span>
              </button>
              <button
                onClick={() => handlePlayerDecision('SURRENDER')}
                disabled={!legalActions.includes('SURRENDER')}
                className="col-span-2 sm:col-span-1 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 disabled:opacity-25 text-slate-100 font-bold text-sm sm:text-base shadow cursor-pointer"
              >
                Surrender <span className="hidden sm:inline text-xs opacity-70 ml-1">[R]</span>
              </button>
            </div>
          </div>
        )}

        {tableState.phase === 'SETTLEMENT' && (
          <div className="grid grid-cols-3 gap-2.5">
            <button
              onClick={handleChangeBet}
              className="py-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              Change Bet
            </button>
            <button
              onClick={handleRebetAndDeal}
              disabled={tableState.bankroll < MIN_BET}
              className="col-span-2 py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-extrabold text-base shadow-lg cursor-pointer"
            >
              Rebet & Deal (
              {formatMoney(
                tableState.bankroll >= tableState.lastBet
                  ? tableState.lastBet
                  : tableState.bankroll >= MIN_BET
                    ? Math.floor(tableState.bankroll / 5) * 5 || MIN_BET
                    : 0
              )}
              )
              <span className="hidden sm:inline text-xs opacity-70 ml-1.5">[Space]</span>
            </button>
          </div>
        )}
      </div>

      {/* Coach Mode Pause Modal */}
      {coachModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-amber-400/60 rounded-2xl max-w-md w-full p-5 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-300 font-bold text-lg mb-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              Basic Strategy Coach
            </div>
            <p className="text-sm text-slate-300 mb-3">
              On <span className="font-bold text-white">{coachModal.handLabel}</span> vs. Dealer{' '}
              <span className="font-bold text-white">{coachModal.dealerUpcard}</span>, you chose{' '}
              <span className="text-rose-400 font-bold">{formatActionName(coachModal.chosenAction)}</span>.
              The optimal Basic Strategy play is{' '}
              <span className="text-emerald-400 font-extrabold">{coachModal.optimalAction}</span>.
            </p>
            <div className="space-y-2.5 mb-4">
              <div className="bg-emerald-950/60 border border-emerald-700/50 rounded-xl p-3 text-sm text-emerald-100 leading-relaxed">
                <div className="text-[11px] uppercase tracking-wider text-emerald-400 font-bold mb-1">
                  Why {coachModal.optimalAction} Works
                </div>
                {coachModal.explanation}
                {coachModal.fallbackNote && (
                  <div className="mt-1.5 text-xs text-amber-200/90">{coachModal.fallbackNote}</div>
                )}
              </div>

              <div className="bg-rose-950/45 border border-rose-700/40 rounded-xl p-3 text-sm text-rose-100 leading-relaxed">
                <div className="text-[11px] uppercase tracking-wider text-rose-300 font-bold mb-1">
                  Why {formatActionName(coachModal.chosenAction)} Loses Here
                </div>
                {coachModal.mistakeFeedback}
              </div>

              <div className="bg-amber-950/40 border border-amber-500/40 rounded-xl p-3 text-xs sm:text-sm text-amber-100 leading-relaxed">
                <span className="uppercase tracking-wider text-amber-300 font-bold text-[11px] mr-1.5">
                  Rule to Remember:
                </span>
                {coachModal.memoryRule}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => setCoachModal(null)}
                className="py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm cursor-pointer"
              >
                Try Again
              </button>
              <button
                onClick={handlePlayAnyway}
                className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-sm cursor-pointer"
              >
                Play Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mid-Shoe Count Quiz Modal */}
      {countQuizOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-sky-500/50 rounded-2xl max-w-sm w-full p-5 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-1">Mid-Shoe Count Check</h3>
            <p className="text-xs text-slate-400 mb-4">
              Based on visible cards dealt so far ({shoeMetrics.seenCards} seen of {tableState.shoe.totalCards}):
            </p>

            {!countQuizResult ? (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-xs text-slate-300">
                    Running Count
                    <input
                      type="number"
                      value={rcInput}
                      onChange={(e) => setRcInput(e.target.value)}
                      className="rounded-lg bg-slate-800 border border-slate-600 px-3 py-2 text-base font-mono text-white"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-slate-300">
                    True Count ({tableState.rules.trueCountMethod})
                    <input
                      type="number"
                      value={tcInput}
                      onChange={(e) => setTcInput(e.target.value)}
                      className="rounded-lg bg-slate-800 border border-slate-600 px-3 py-2 text-base font-mono text-white"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-1">
                  <button
                    onClick={() => setCountQuizOpen(false)}
                    className="py-2.5 rounded-xl bg-slate-800 text-slate-300 text-sm font-semibold cursor-pointer"
                  >
                    Skip
                  </button>
                  <button
                    onClick={submitCountQuiz}
                    className="py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-bold cursor-pointer"
                  >
                    Check Answer
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <div className="rounded-xl bg-slate-800/80 p-3 text-sm space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Running Count:</span>
                    <span className={countQuizResult.rcOk ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      {countQuizResult.actualRc >= 0 ? `+${countQuizResult.actualRc}` : countQuizResult.actualRc}{' '}
                      {countQuizResult.rcOk ? '✓' : '✗'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Est. Decks Left:</span>
                    <span className="text-amber-300 font-mono font-bold">
                      {countQuizResult.decksLeft.toFixed(1)} decks
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">True Count:</span>
                    <span className={countQuizResult.tcOk ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                      {countQuizResult.actualTc >= 0 ? `+${countQuizResult.actualTc}` : countQuizResult.actualTc}{' '}
                      {countQuizResult.tcOk ? '✓' : '✗'}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setCountQuizOpen(false)}
                  className="py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-extrabold cursor-pointer"
                >
                  Back to Table
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

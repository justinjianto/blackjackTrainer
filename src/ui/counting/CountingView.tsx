import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Layers, Play, RotateCcw, Timer, Trophy, XCircle, Zap } from 'lucide-react';
import {
  generateCountdown52Drill,
  generateSpeedCountDrill,
  generateTrueCountQuestion,
  gradeTrueCountAnswer,
  type Countdown52Drill,
  type SpeedCountDrill,
  type TrueCountGrade,
  type TrueCountQuestion,
} from '../../engine/counting';
import { getHiLoValue } from '../../engine/shoe';
import { useApp } from '../../state/AppContext';
import { DiscardTray } from '../components/DiscardTray';
import { PlayingCard } from '../components/PlayingCard';

type CountingSubTab = 'speed' | 'countdown' | 'true_count';

function formatMs(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

export function CountingView() {
  const { profile, recordCountingResult } = useApp();
  const [subTab, setSubTab] = useState<CountingSubTab>('speed');

  return (
    <div className="flex flex-col gap-4 max-w-4xl mx-auto w-full">
      {/* Hi-Lo Quick Reference Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-emerald-900/70 rounded-xl px-3.5 py-2 text-xs">
        <span className="font-bold text-amber-300">Hi-Lo Reference:</span>
        <div className="flex flex-wrap items-center gap-3 font-mono">
          <span className="text-emerald-400 font-bold">2–6 = +1</span>
          <span className="text-slate-400 font-bold">7–9 = 0</span>
          <span className="text-rose-400 font-bold">10–A = -1</span>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-3 bg-slate-900/90 border border-emerald-900/70 rounded-xl p-1 gap-1">
        <button
          onClick={() => setSubTab('speed')}
          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
            subTab === 'speed' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Zap className="w-4 h-4 shrink-0" />
          Speed Count
        </button>
        <button
          onClick={() => setSubTab('countdown')}
          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
            subTab === 'countdown' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Timer className="w-4 h-4 shrink-0" />
          52-Card Deck
        </button>
        <button
          onClick={() => setSubTab('true_count')}
          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer ${
            subTab === 'true_count' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          True Count
        </button>
      </div>

      {subTab === 'speed' && (
        <SpeedCountPanel
          decks={profile.rules.decks}
          onComplete={(correct, durationMs, cardsSeen, errorDelta) =>
            recordCountingResult({
              timestamp: Date.now(),
              drillType: 'speed',
              correct,
              durationMs,
              cardsSeen,
              errorDelta,
            })
          }
        />
      )}

      {subTab === 'countdown' && (
        <Countdown52Panel
          bestMs={profile.countingStats.bestCountdown52Ms}
          onComplete={(correct, durationMs, cardsSeen, errorDelta) =>
            recordCountingResult({
              timestamp: Date.now(),
              drillType: 'countdown_52',
              correct,
              durationMs,
              cardsSeen,
              errorDelta,
            })
          }
        />
      )}

      {subTab === 'true_count' && (
        <TrueCountPanel
          decks={profile.rules.decks}
          method={profile.rules.trueCountMethod}
          onComplete={(correct, durationMs, errorDelta) =>
            recordCountingResult({
              timestamp: Date.now(),
              drillType: 'true_count',
              correct,
              durationMs,
              cardsSeen: 0,
              errorDelta,
            })
          }
        />
      )}
    </div>
  );
}

/* =========================== 1. SPEED COUNT DRILL =========================== */

function SpeedCountPanel({
  decks,
  onComplete,
}: {
  decks: 1 | 2 | 6 | 8;
  onComplete: (correct: boolean, durationMs: number, cardsSeen: number, errorDelta: number) => void;
}) {
  const [cardsPerStep, setCardsPerStep] = useState<1 | 2 | 3>(2);
  const [numSteps, setNumSteps] = useState(10);
  const [autoMode, setAutoMode] = useState(false);
  const [paceMs, setPaceMs] = useState(1400);
  const [showCancelHint, setShowCancelHint] = useState(true);

  const [phase, setPhase] = useState<'setup' | 'running' | 'quiz' | 'result'>('setup');
  const [drill, setDrill] = useState<SpeedCountDrill | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [answerInput, setAnswerInput] = useState('0');
  const [resultInfo, setResultInfo] = useState<{
    correct: boolean;
    userAnswer: number;
    durationMs: number;
  } | null>(null);
  const startTimeRef = useRef<number>(0);

  const startDrill = () => {
    const generated = generateSpeedCountDrill(cardsPerStep, numSteps, decks);
    setDrill(generated);
    setStepIdx(0);
    setAnswerInput('0');
    setResultInfo(null);
    startTimeRef.current = Date.now();
    setPhase('running');
  };

  const advanceStep = useCallback(() => {
    if (!drill) return;
    if (stepIdx + 1 >= drill.steps.length) {
      setPhase('quiz');
    } else {
      setStepIdx((i) => i + 1);
    }
  }, [drill, stepIdx]);

  useEffect(() => {
    if (phase !== 'running' || !autoMode) return;
    const timer = window.setTimeout(advanceStep, paceMs);
    return () => window.clearTimeout(timer);
  }, [phase, autoMode, paceMs, stepIdx, advanceStep]);

  useEffect(() => {
    if (phase !== 'running' || autoMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        advanceStep();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, autoMode, advanceStep]);

  const submitAnswer = () => {
    if (!drill) return;
    const userAnswer = Number.parseInt(answerInput, 10) || 0;
    const durationMs = Date.now() - startTimeRef.current;
    const errorDelta = Math.abs(userAnswer - drill.finalRunningCount);
    const correct = errorDelta === 0;
    setResultInfo({ correct, userAnswer, durationMs });
    setPhase('result');
    onComplete(correct, durationMs, drill.totalCards, errorDelta);
  };

  const currentStep = drill && phase === 'running' ? drill.steps[stepIdx] : null;

  return (
    <div className="flex flex-col gap-3">
      {phase === 'setup' && (
        <div className="bg-slate-900/85 border border-emerald-900/70 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-400 block mb-1.5">Cards per Flash</label>
              <div className="grid grid-cols-3 gap-2">
                {([1, 2, 3] as const).map((n) => (
                  <button
                    key={n}
                    onClick={() => setCardsPerStep(n)}
                    className={`py-2 rounded-xl font-bold text-sm cursor-pointer ${
                      cardsPerStep === n
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300 border border-slate-700'
                    }`}
                  >
                    {n} {n === 1 ? 'Card' : 'Cards'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-400 block mb-1.5">Steps Before Quiz</label>
              <div className="grid grid-cols-4 gap-2">
                {[5, 10, 15, 20].map((n) => (
                  <button
                    key={n}
                    onClick={() => setNumSteps(n)}
                    className={`py-2 rounded-xl font-bold text-sm cursor-pointer ${
                      numSteps === n
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300 border border-slate-700'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoMode}
                onChange={(e) => setAutoMode(e.target.checked)}
                className="accent-amber-400 w-4 h-4"
              />
              Auto-advance timer
            </label>

            {autoMode && (
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span>Pace: {(paceMs / 1000).toFixed(1)}s</span>
                <input
                  type="range"
                  min={600}
                  max={3000}
                  step={100}
                  value={paceMs}
                  onChange={(e) => setPaceMs(Number(e.target.value))}
                  className="accent-amber-400"
                />
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={showCancelHint}
                onChange={(e) => setShowCancelHint(e.target.checked)}
                className="accent-sky-400 w-4 h-4"
              />
              Highlight cancelling pairs (+1 / -1)
            </label>
          </div>

          <button
            onClick={startDrill}
            className="w-full py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Start Speed Count ({cardsPerStep * numSteps} Cards)
          </button>
        </div>
      )}

      {phase === 'running' && currentStep && drill && (
        <div
          onClick={!autoMode ? advanceStep : undefined}
          className={`felt-surface rounded-2xl border-2 border-amber-500/30 p-6 min-h-[320px] flex flex-col items-center justify-between shadow-2xl ${
            !autoMode ? 'cursor-pointer select-none' : ''
          }`}
        >
          <div className="w-full flex items-center justify-between text-xs text-emerald-200/80 font-mono">
            <span>
              Step {stepIdx + 1} / {drill.steps.length}
            </span>
            <span>{(stepIdx + 1) * cardsPerStep} cards shown</span>
          </div>

          <div className="flex items-center justify-center gap-3 sm:gap-4 my-4">
            {currentStep.cards.map((card, i) => {
              const isCancelled =
                showCancelHint &&
                currentStep.cancelledIndices !== null &&
                (currentStep.cancelledIndices[0] === i || currentStep.cancelledIndices[1] === i);
              return (
                <PlayingCard
                  key={`${stepIdx}-${i}-${card.rank}-${card.suit}`}
                  card={card}
                  size="lg"
                  highlight={isCancelled ? 'cancel' : 'none'}
                />
              );
            })}
          </div>

          <div className="text-center">
            {showCancelHint && currentStep.cancelledIndices && (
              <div className="text-xs text-sky-300 font-semibold mb-1.5">
                Blue outline = cancelling pair (+1 & -1 = 0)
              </div>
            )}
            <div className="text-xs text-emerald-100/75">
              {autoMode ? `Auto-advancing every ${(paceMs / 1000).toFixed(1)}s...` : 'Tap anywhere or press Space for next cards'}
            </div>
          </div>
        </div>
      )}

      {phase === 'quiz' && drill && (
        <div className="bg-slate-900/90 border border-amber-400/50 rounded-2xl p-6 text-center flex flex-col items-center gap-4">
          <h3 className="text-lg font-bold text-white">What is the Running Count?</h3>
          <p className="text-xs text-slate-400">{drill.totalCards} cards dealt</p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setAnswerInput(String((Number.parseInt(answerInput, 10) || 0) - 1))}
              className="w-12 h-12 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xl font-bold cursor-pointer"
            >
              -
            </button>
            <input
              type="number"
              value={answerInput}
              onChange={(e) => setAnswerInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitAnswer()}
              autoFocus
              className="w-24 text-center rounded-xl bg-slate-800 border border-slate-600 py-2.5 text-2xl font-mono font-bold text-amber-300"
            />
            <button
              onClick={() => setAnswerInput(String((Number.parseInt(answerInput, 10) || 0) + 1))}
              className="w-12 h-12 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xl font-bold cursor-pointer"
            >
              +
            </button>
          </div>
          <button
            onClick={submitAnswer}
            className="w-full max-w-xs py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer"
          >
            Submit Count
          </button>
        </div>
      )}

      {phase === 'result' && drill && resultInfo && (
        <div className="bg-slate-900/90 border border-emerald-900/70 rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 text-lg font-bold">
              {resultInfo.correct ? (
                <>
                  <CheckCircle2 className="w-6 h-6 text-emerald-400" />
                  <span className="text-emerald-300">Exact Match! RC = {drill.finalRunningCount}</span>
                </>
              ) : (
                <>
                  <XCircle className="w-6 h-6 text-rose-400" />
                  <span className="text-rose-300">
                    Actual RC: {drill.finalRunningCount} (you entered {resultInfo.userAnswer})
                  </span>
                </>
              )}
            </div>
            <div className="text-xs font-mono text-amber-300">
              {formatMs(resultInfo.durationMs)} · {(drill.totalCards / (resultInfo.durationMs / 1000)).toFixed(1)} cards/sec
            </div>
          </div>

          <div className="max-h-48 overflow-y-auto rounded-xl bg-slate-950/70 border border-slate-800 p-3 text-xs font-mono space-y-1">
            {drill.steps.map((s, idx) => (
              <div key={idx} className="flex items-center justify-between text-slate-300">
                <span>
                  #{idx + 1}: {s.cards.map((c) => `${c.rank}(${getHiLoValue(c.rank) > 0 ? '+1' : getHiLoValue(c.rank)})`).join('  ')}
                </span>
                <span className="text-amber-300">
                  RC → {s.runningCountAfter > 0 ? `+${s.runningCountAfter}` : s.runningCountAfter}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              onClick={() => setPhase('setup')}
              className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm cursor-pointer"
            >
              Change Settings
            </button>
            <button
              onClick={startDrill}
              className="py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              Run Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* =========================== 2. 52-CARD COUNTDOWN =========================== */

function Countdown52Panel({
  bestMs,
  onComplete,
}: {
  bestMs: number | null;
  onComplete: (correct: boolean, durationMs: number, cardsSeen: number, errorDelta: number) => void;
}) {
  const [cardsPerFlip, setCardsPerFlip] = useState<1 | 2 | 3>(2);
  const [stopEarly, setStopEarly] = useState(true);
  const [phase, setPhase] = useState<'setup' | 'running' | 'quiz' | 'result'>('setup');
  const [drill, setDrill] = useState<Countdown52Drill | null>(null);
  const [cursor, setCursor] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [answerInput, setAnswerInput] = useState('0');
  const [resultInfo, setResultInfo] = useState<{ correct: boolean; userAnswer: number; durationMs: number } | null>(
    null
  );
  const startRef = useRef<number>(0);

  useEffect(() => {
    if (phase !== 'running') return;
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - startRef.current);
    }, 100);
    return () => window.clearInterval(id);
  }, [phase]);

  const start = () => {
    const generated = generateCountdown52Drill(cardsPerFlip, stopEarly);
    setDrill(generated);
    setCursor(Math.min(cardsPerFlip, generated.stopEarlyAt));
    setElapsedMs(0);
    setAnswerInput('0');
    setResultInfo(null);
    startRef.current = Date.now();
    setPhase('running');
  };

  const nextFlip = useCallback(() => {
    if (!drill) return;
    if (cursor >= drill.stopEarlyAt) {
      setElapsedMs(Date.now() - startRef.current);
      setPhase('quiz');
    } else {
      setCursor((c) => Math.min(drill.stopEarlyAt, c + drill.cardsPerFlip));
    }
  }, [drill, cursor]);

  useEffect(() => {
    if (phase !== 'running') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        nextFlip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, nextFlip]);

  const submit = () => {
    if (!drill) return;
    const userAnswer = Number.parseInt(answerInput, 10) || 0;
    const durationMs = elapsedMs || Date.now() - startRef.current;
    const errorDelta = Math.abs(userAnswer - drill.expectedCountAtStop);
    const correct = errorDelta === 0;
    setResultInfo({ correct, userAnswer, durationMs });
    setPhase('result');
    onComplete(correct, durationMs, drill.stopEarlyAt, errorDelta);
  };

  const visibleBatch = useMemo(() => {
    if (!drill || phase !== 'running') return [];
    const startIdx = Math.max(0, cursor - drill.cardsPerFlip);
    return drill.deck.slice(startIdx, cursor);
  }, [drill, phase, cursor]);

  return (
    <div className="flex flex-col gap-3">
      {bestMs !== null && (
        <div className="inline-flex items-center gap-2 self-end px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-bold">
          <Trophy className="w-3.5 h-3.5" />
          Personal Best: {formatMs(bestMs)}
        </div>
      )}

      {phase === 'setup' && (
        <div className="bg-slate-900/85 border border-emerald-900/70 rounded-2xl p-5 flex flex-col gap-4">
          <p className="text-sm text-slate-300">
            Count down a full 52-card deck as fast as you can. A complete balanced deck always ends at{' '}
            <span className="font-bold text-amber-300">0</span>—stopping 2–3 cards early tests your real count!
          </p>

          <div>
            <label className="text-xs font-semibold text-slate-400 block mb-1.5">Cards per Flip</label>
            <div className="grid grid-cols-3 gap-2">
              {([1, 2, 3] as const).map((n) => (
                <button
                  key={n}
                  onClick={() => setCardsPerFlip(n)}
                  className={`py-2 rounded-xl font-bold text-sm cursor-pointer ${
                    cardsPerFlip === n
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 border border-slate-700'
                  }`}
                >
                  {n} {n === 1 ? 'Card' : 'Cards'}
                </button>
              ))}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={stopEarly}
              onChange={(e) => setStopEarly(e.target.checked)}
              className="accent-amber-400 w-4 h-4"
            />
            Hold back final {Math.max(2, cardsPerFlip)} cards & quiz Running Count (recommended)
          </label>

          <button
            onClick={start}
            className="w-full py-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-base cursor-pointer"
          >
            Start 52-Card Countdown
          </button>
        </div>
      )}

      {phase === 'running' && drill && (
        <div
          onClick={nextFlip}
          className="felt-surface rounded-2xl border-2 border-amber-500/30 p-6 min-h-[320px] flex flex-col items-center justify-between cursor-pointer select-none shadow-2xl"
        >
          <div className="w-full flex items-center justify-between text-xs font-mono">
            <span className="text-emerald-200">
              {cursor} / {drill.stopEarlyAt} cards
            </span>
            <span className="text-amber-300 font-bold text-sm">{formatMs(elapsedMs)}</span>
          </div>

          <div className="flex items-center justify-center gap-3 my-4">
            {visibleBatch.map((card, i) => (
              <PlayingCard key={`${cursor}-${i}-${card.rank}-${card.suit}`} card={card} size="lg" />
            ))}
          </div>

          <div className="text-xs text-emerald-100/75">
            {cursor >= drill.stopEarlyAt
              ? 'Tap or press Space to enter Running Count!'
              : 'Tap anywhere or press Space to flip next cards'}
          </div>
        </div>
      )}

      {phase === 'quiz' && drill && (
        <div className="bg-slate-900/90 border border-amber-400/50 rounded-2xl p-6 text-center flex flex-col items-center gap-4">
          <div className="text-xs font-mono text-amber-300">Time: {formatMs(elapsedMs)}</div>
          <h3 className="text-lg font-bold text-white">
            Running Count after {drill.stopEarlyAt} cards?
          </h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setAnswerInput(String((Number.parseInt(answerInput, 10) || 0) - 1))}
              className="w-12 h-12 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xl font-bold cursor-pointer"
            >
              -
            </button>
            <input
              type="number"
              value={answerInput}
              onChange={(e) => setAnswerInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              autoFocus
              className="w-24 text-center rounded-xl bg-slate-800 border border-slate-600 py-2.5 text-2xl font-mono font-bold text-amber-300"
            />
            <button
              onClick={() => setAnswerInput(String((Number.parseInt(answerInput, 10) || 0) + 1))}
              className="w-12 h-12 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xl font-bold cursor-pointer"
            >
              +
            </button>
          </div>
          <button
            onClick={submit}
            className="w-full max-w-xs py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold cursor-pointer"
          >
            Check Countdown
          </button>
        </div>
      )}

      {phase === 'result' && drill && resultInfo && (
        <div className="bg-slate-900/90 border border-emerald-900/70 rounded-2xl p-5 flex flex-col items-center gap-4 text-center">
          <div className="text-lg font-bold">
            {resultInfo.correct ? (
              <span className="text-emerald-300">
                Perfect! RC = {drill.expectedCountAtStop} in {formatMs(resultInfo.durationMs)}
              </span>
            ) : (
              <span className="text-rose-300">
                Expected RC {drill.expectedCountAtStop}, you entered {resultInfo.userAnswer} ({formatMs(resultInfo.durationMs)})
              </span>
            )}
          </div>

          {drill.remainingCards.length > 0 && (
            <div className="flex flex-col items-center gap-2">
              <div className="text-xs text-slate-400">
                Held-back final cards (balancing the full deck back to 0):
              </div>
              <div className="flex items-center justify-center gap-2">
                {drill.remainingCards.map((c, i) => (
                  <PlayingCard key={i} card={c} size="sm" />
                ))}
              </div>
            </div>
          )}

          <button
            onClick={start}
            className="w-full max-w-xs py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold cursor-pointer"
          >
            Count Another Deck
          </button>
        </div>
      )}
    </div>
  );
}

/* =========================== 3. TRUE COUNT DRILL =========================== */

function TrueCountPanel({
  decks,
  method,
  onComplete,
}: {
  decks: 1 | 2 | 6 | 8;
  method: 'floor' | 'truncate';
  onComplete: (correct: boolean, durationMs: number, errorDelta: number) => void;
}) {
  const [question, setQuestion] = useState<TrueCountQuestion>(() =>
    generateTrueCountQuestion(decks, method)
  );
  const [selectedDecks, setSelectedDecks] = useState<number>(Math.max(0.5, decks / 2));
  const [tcInput, setTcInput] = useState('0');
  const [grade, setGrade] = useState<TrueCountGrade | null>(null);
  const startRef = useRef<number>(Date.now());

  const deckOptions = useMemo(() => {
    const opts: number[] = [];
    for (let d = 0.5; d <= decks; d += 0.5) {
      opts.push(d);
    }
    return opts;
  }, [decks]);

  const nextQuestion = useCallback(() => {
    setQuestion(generateTrueCountQuestion(decks, method));
    setGrade(null);
    setTcInput('0');
    startRef.current = Date.now();
  }, [decks, method]);

  useEffect(() => {
    nextQuestion();
  }, [decks, method, nextQuestion]);

  const submit = () => {
    const userTc = Number.parseInt(tcInput, 10) || 0;
    const res = gradeTrueCountAnswer(question, selectedDecks, userTc);
    setGrade(res);
    onComplete(
      res.fullyCorrect,
      Date.now() - startRef.current,
      Math.abs(userTc - question.expectedTrueCount)
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="felt-surface rounded-2xl border-2 border-amber-500/30 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-around gap-6 shadow-2xl">
        <DiscardTray
          totalDecks={question.totalDecks}
          dealtCards={question.dealtCards}
          showNumbers={grade !== null}
        />

        <div className="flex flex-col items-center gap-3 text-center">
          <div className="text-xs uppercase tracking-widest text-emerald-200/80 font-semibold">
            Current Running Count
          </div>
          <div className="px-6 py-3 rounded-2xl bg-slate-950/80 border-2 border-amber-400/60 text-4xl font-mono font-extrabold text-amber-300 shadow-lg">
            {question.runningCount > 0 ? `+${question.runningCount}` : question.runningCount}
          </div>
          <p className="text-xs text-emerald-100/75 max-w-xs">
            Estimate decks remaining to the nearest <strong>0.5 deck</strong>, then compute True Count (
            <strong>{method}</strong>).
          </p>
        </div>
      </div>

      {!grade ? (
        <div className="bg-slate-900/90 border border-emerald-900/70 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
          <div>
            <div className="text-xs font-semibold text-slate-300 mb-2">
              1. Estimate Remaining Decks (0.5 increments):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {deckOptions.map((d) => (
                <button
                  key={d}
                  onClick={() => setSelectedDecks(d)}
                  className={`px-3 py-2 rounded-lg font-mono text-xs sm:text-sm font-bold cursor-pointer ${
                    selectedDecks === d
                      ? 'bg-amber-400 text-slate-950 shadow'
                      : 'bg-slate-800 text-slate-300 border border-slate-700 hover:border-slate-500'
                  }`}
                >
                  {d.toFixed(1)}D
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <div className="text-xs font-semibold text-slate-300">2. Enter True Count ({method}):</div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setTcInput(String((Number.parseInt(tcInput, 10) || 0) - 1))}
                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-lg cursor-pointer"
              >
                -
              </button>
              <input
                type="number"
                value={tcInput}
                onChange={(e) => setTcInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
                className="w-20 text-center rounded-lg bg-slate-800 border border-slate-600 py-2 text-lg font-mono font-bold text-amber-300"
              />
              <button
                onClick={() => setTcInput(String((Number.parseInt(tcInput, 10) || 0) + 1))}
                className="w-10 h-10 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-lg cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          <button
            onClick={submit}
            className="w-full py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-base cursor-pointer"
          >
            Check Estimation & True Count
          </button>
        </div>
      ) : (
        <div
          className={`rounded-2xl p-5 border flex flex-col gap-3 ${
            grade.fullyCorrect
              ? 'bg-emerald-950/90 border-emerald-400/60'
              : 'bg-slate-900/90 border-amber-400/50'
          }`}
        >
          <div className="flex items-center gap-2 font-bold text-base">
            {grade.fullyCorrect ? (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                <span className="text-emerald-300">Nailed both Deck Estimation and True Count!</span>
              </>
            ) : (
              <>
                <XCircle className="w-5 h-5 text-amber-400" />
                <span className="text-amber-200">
                  Decks: {grade.decksCorrect ? '✓' : `Expected ${question.expectedDecksRemaining.toFixed(1)}D`} · True
                  Count: {grade.trueCountCorrect ? '✓' : `Expected ${question.expectedTrueCount}`}
                </span>
              </>
            )}
          </div>
          <div className="text-xs font-mono text-slate-200 bg-black/30 rounded-xl p-3 leading-relaxed">
            {grade.formulaText}
          </div>
          <button
            onClick={nextQuestion}
            className="w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm cursor-pointer"
          >
            Next Scenario
          </button>
        </div>
      )}
    </div>
  );
}

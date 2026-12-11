import { evaluateHand } from './hand';
import { getUpcardKey, UPCARD_KEYS } from './shoe';
import type {
  Card,
  ChartCode,
  PlayerAction,
  RulesConfig,
  StrategyAdvice,
  UpcardKey,
} from './types';

type RowMap = Record<UpcardKey, ChartCode>;

function row(codes: readonly [ChartCode, ChartCode, ChartCode, ChartCode, ChartCode, ChartCode, ChartCode, ChartCode, ChartCode, ChartCode]): RowMap {
  return {
    '2': codes[0],
    '3': codes[1],
    '4': codes[2],
    '5': codes[3],
    '6': codes[4],
    '7': codes[5],
    '8': codes[6],
    '9': codes[7],
    '10': codes[8],
    A: codes[9],
  };
}

// Canonical base matrices: 4-8 Decks, S17, DAS, Late Surrender, Dealer Peeks
const BASE_HARD: Record<number, RowMap> = {
  5:  row(['H',  'H',  'H',  'H',  'H',  'H',  'H',  'H',  'H',  'H']),
  6:  row(['H',  'H',  'H',  'H',  'H',  'H',  'H',  'H',  'H',  'H']),
  7:  row(['H',  'H',  'H',  'H',  'H',  'H',  'H',  'H',  'H',  'H']),
  8:  row(['H',  'H',  'H',  'H',  'H',  'H',  'H',  'H',  'H',  'H']),
  9:  row(['H',  'Dh', 'Dh', 'Dh', 'Dh', 'H',  'H',  'H',  'H',  'H']),
  10: row(['Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'H',  'H']),
  11: row(['Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'H']),
  12: row(['H',  'H',  'S',  'S',  'S',  'H',  'H',  'H',  'H',  'H']),
  13: row(['S',  'S',  'S',  'S',  'S',  'H',  'H',  'H',  'H',  'H']),
  14: row(['S',  'S',  'S',  'S',  'S',  'H',  'H',  'H',  'H',  'H']),
  15: row(['S',  'S',  'S',  'S',  'S',  'H',  'H',  'H',  'Rh', 'H']),
  16: row(['S',  'S',  'S',  'S',  'S',  'H',  'H',  'Rh', 'Rh', 'Rh']),
  17: row(['S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S']),
  18: row(['S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S']),
  19: row(['S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S']),
  20: row(['S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S']),
  21: row(['S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S']),
};

const BASE_SOFT: Record<number, RowMap> = {
  13: row(['H',  'H',  'H',  'Dh', 'Dh', 'H',  'H',  'H',  'H',  'H']),
  14: row(['H',  'H',  'H',  'Dh', 'Dh', 'H',  'H',  'H',  'H',  'H']),
  15: row(['H',  'H',  'Dh', 'Dh', 'Dh', 'H',  'H',  'H',  'H',  'H']),
  16: row(['H',  'H',  'Dh', 'Dh', 'Dh', 'H',  'H',  'H',  'H',  'H']),
  17: row(['H',  'Dh', 'Dh', 'Dh', 'Dh', 'H',  'H',  'H',  'H',  'H']),
  18: row(['S',  'Ds', 'Ds', 'Ds', 'Ds', 'S',  'S',  'H',  'H',  'H']),
  19: row(['S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S']),
  20: row(['S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S']),
  21: row(['S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S']),
};

const BASE_PAIRS: Record<UpcardKey, RowMap> = {
  '2':  row(['Ph', 'Ph', 'P',  'P',  'P',  'P',  'H',  'H',  'H',  'H']),
  '3':  row(['Ph', 'Ph', 'P',  'P',  'P',  'P',  'H',  'H',  'H',  'H']),
  '4':  row(['H',  'H',  'H',  'Ph', 'Ph', 'H',  'H',  'H',  'H',  'H']),
  '5':  row(['Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'Dh', 'H',  'H']),
  '6':  row(['Ph', 'P',  'P',  'P',  'P',  'H',  'H',  'H',  'H',  'H']),
  '7':  row(['P',  'P',  'P',  'P',  'P',  'P',  'H',  'H',  'H',  'H']),
  '8':  row(['P',  'P',  'P',  'P',  'P',  'P',  'P',  'P',  'P',  'P']),
  '9':  row(['P',  'P',  'P',  'P',  'P',  'S',  'P',  'P',  'S',  'S']),
  '10': row(['S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S',  'S']),
  A:    row(['P',  'P',  'P',  'P',  'P',  'P',  'P',  'P',  'P',  'P']),
};

export interface StrategyCharts {
  hard: Record<number, RowMap>;
  soft: Record<number, RowMap>;
  pairs: Record<UpcardKey, RowMap>;
}

function cloneTable<K extends string | number>(src: Record<K, RowMap>): Record<K, RowMap> {
  const out = {} as Record<K, RowMap>;
  for (const key of Object.keys(src) as K[]) {
    out[key] = { ...src[key] };
  }
  return out;
}

/**
 * Builds the exact rule-adjusted Basic Strategy charts (raw conditional codes)
 * for the given Vegas ruleset.
 */
export function buildStrategyCharts(rules: RulesConfig): StrategyCharts {
  const hard = cloneTable(BASE_HARD);
  const soft = cloneTable(BASE_SOFT);
  const pairs = cloneTable(BASE_PAIRS);

  // 1. H17 rule-delta overlays (the 6 famous H17 changes)
  if (rules.dealerHitsSoft17) {
    hard[11]['A'] = 'Dh';
    hard[15]['A'] = 'Rh';
    hard[17]['A'] = 'Rs';
    soft[18]['2'] = 'Ds';
    soft[19]['6'] = 'Ds';
    pairs['8']['A'] = 'Rp';
  }

  // 2. Double-Deck (and Single-Deck) rule-delta overlays
  if (rules.decks <= 2) {
    hard[9]['2'] = 'Dh';
    hard[11]['A'] = 'Dh';
    pairs['6']['2'] = 'P';
    if (!rules.dealerHitsSoft17) {
      soft[18]['A'] = 'S';
    }
  }

  // 3. Single-Deck additional overlays
  if (rules.decks === 1) {
    hard[8]['5'] = 'Dh';
    hard[8]['6'] = 'Dh';
    soft[13]['4'] = 'Dh';
    soft[14]['4'] = 'Dh';
    soft[17]['2'] = 'Dh';
    soft[19]['6'] = 'Ds';
    pairs['2']['3'] = 'P';
    pairs['4']['4'] = 'Ph';
    pairs['6']['7'] = 'Ph';
    pairs['7']['8'] = 'Ph';
  }

  // Normalize display codes if Late Surrender or DAS are globally disabled in rules
  if (!rules.lateSurrender) {
    for (const total of Object.keys(hard).map(Number)) {
      for (const up of UPCARD_KEYS) {
        if (hard[total][up] === 'Rh') hard[total][up] = 'H';
        else if (hard[total][up] === 'Rs') hard[total][up] = 'S';
      }
    }
    for (const p of UPCARD_KEYS) {
      for (const up of UPCARD_KEYS) {
        if (pairs[p][up] === 'Rp') pairs[p][up] = 'P';
      }
    }
  }

  if (!rules.doubleAfterSplit) {
    for (const p of UPCARD_KEYS) {
      for (const up of UPCARD_KEYS) {
        if (pairs[p][up] === 'Ph') pairs[p][up] = 'H';
      }
    }
  }

  return { hard, soft, pairs };
}

export function resolveChartCode(
  code: ChartCode,
  legalActions: readonly PlayerAction[],
  rules: RulesConfig
): { action: PlayerAction; fallbackNote?: string } {
  const can = (a: PlayerAction) => legalActions.includes(a);

  switch (code) {
    case 'H':
      return { action: can('HIT') ? 'HIT' : 'STAND' };
    case 'S':
      return { action: 'STAND' };
    case 'P':
      if (can('SPLIT')) return { action: 'SPLIT' };
      return { action: can('HIT') ? 'HIT' : 'STAND', fallbackNote: 'Split unavailable — play by hand total.' };
    case 'Ph':
      if (rules.doubleAfterSplit && can('SPLIT')) return { action: 'SPLIT' };
      return {
        action: can('HIT') ? 'HIT' : 'STAND',
        fallbackNote: rules.doubleAfterSplit
          ? 'Split unavailable — hit instead.'
          : 'Without Double After Split (NDAS), hitting beats splitting here.',
      };
    case 'Dh':
      if (can('DOUBLE')) return { action: 'DOUBLE' };
      return {
        action: can('HIT') ? 'HIT' : 'STAND',
        fallbackNote: 'Doubling is not available on this hand, so Hit.',
      };
    case 'Ds':
      if (can('DOUBLE')) return { action: 'DOUBLE' };
      return {
        action: 'STAND',
        fallbackNote: 'Doubling is not available on this hand, so Stand.',
      };
    case 'Rh':
      if (rules.lateSurrender && can('SURRENDER')) return { action: 'SURRENDER' };
      return {
        action: can('HIT') ? 'HIT' : 'STAND',
        fallbackNote: 'Surrender is not available here, so Hit.',
      };
    case 'Rs':
      if (rules.lateSurrender && can('SURRENDER')) return { action: 'SURRENDER' };
      return {
        action: 'STAND',
        fallbackNote: 'Surrender is not available here, so Stand.',
      };
    case 'Rp':
      if (rules.lateSurrender && can('SURRENDER')) return { action: 'SURRENDER' };
      if (can('SPLIT')) {
        return {
          action: 'SPLIT',
          fallbackNote: 'Surrender is not available here, so Split.',
        };
      }
      return { action: can('HIT') ? 'HIT' : 'STAND', fallbackNote: 'Surrender and Split unavailable, so Hit.' };
  }
}

export function getExplanation(
  category: 'hard' | 'soft' | 'pair',
  handKey: number | UpcardKey,
  upcard: UpcardKey,
  action: PlayerAction,
  rules: RulesConfig
): string {
  const dealerWeak = upcard === '2' || upcard === '3' || upcard === '4' || upcard === '5' || upcard === '6';
  const dealerBustHeavy = upcard === '4' || upcard === '5' || upcard === '6';

  if (category === 'pair') {
    const p = handKey as UpcardKey;
    if (p === 'A') {
      return action === 'SPLIT'
        ? 'Always split Aces: starting two hands with an Ace is one of the strongest plays in blackjack.'
        : 'Split Aces cannot be acted on further here, so Stand.';
    }
    if (p === '8') {
      if (action === 'SURRENDER') {
        return 'Under H17 with Late Surrender, 8,8 vs. Ace loses slightly more than half your bet when split—surrendering saves money.';
      }
      return 'Split 8s to escape Hard 16 (the worst hand in blackjack) and start two fresh hands from 8.';
    }
    if (p === '10') {
      return 'Never split 10s—a standing 20 already wins ~80% of the time; splitting trades a great hand for two average ones.';
    }
    if (p === '5') {
      return action === 'DOUBLE'
        ? 'Never split 5s! Treat 5,5 as Hard 10 and double against dealer 2–9 to capitalize on a strong 10-card draw.'
        : 'Never split 5s—treat it as Hard 10 and Hit against dealer 10 or Ace rather than turning a great 10 into two weak 5s.';
    }
    if (p === '9') {
      if (upcard === '7') {
        return 'Stand on 9,9 vs. 7: dealer likely makes 17, so your 18 is already a favorite—no need to risk breaking it up.';
      }
      if (upcard === '10' || upcard === 'A') {
        return `Stand on 9,9 vs. ${upcard}: splitting into two 9s against a strong dealer ${upcard} puts extra money into an underdog spot.`;
      }
      return `Split 9s vs. ${upcard}: 18 is vulnerable here, and starting two hands from 9 earns more than standing.`;
    }
    if (p === '4') {
      return action === 'SPLIT'
        ? 'With Double After Split (DAS), splitting 4s against dealer 5 or 6 lets you aggressively double if you catch a 5, 6, or 7.'
        : 'Hit 4,4 here: splitting 4s without a favorable DAS spot against 5–6 weakens a safe, unbustable Hard 8.';
    }
    if (action === 'SPLIT') {
      return `Split ${p},${p} vs. ${upcard}: taking advantage of the dealer's ${dealerWeak ? 'bust card' : '7'} turns a weak stiff total into two playable hands${rules.doubleAfterSplit ? ' with DAS upside' : ''}.`;
    }
    return `Hit ${p},${p} vs. ${upcard}: splitting low/mid pairs against a strong dealer ${upcard} puts extra chips at risk.`;
  }

  if (category === 'soft') {
    const total = handKey as number;
    if (action === 'DOUBLE') {
      if (total === 19 && upcard === '6') {
        return 'Under H17 (or Single Deck), dealer 6 busts enough that doubling Soft 19 squeezes out extra EV while risking no bust.';
      }
      if (total === 18) {
        return `Double Soft 18 vs. ${upcard}: you have a free shot to improve (or stay safe) while putting double money on the table against a weak dealer card.`;
      }
      return `Double Soft ${total} vs. ${upcard}: you cannot bust with one card, and dealer ${upcard} has a high bust rate—push your edge.`;
    }
    if (action === 'STAND') {
      if (total >= 19) {
        return `Stand on Soft ${total}: you already hold a strong pat hand that beats most dealer totals.`;
      }
      return `Stand on Soft 18 vs. ${upcard}: 18 is a solid favorite against dealer ${upcard}—no need to risk turning it into a lower hard total.`;
    }
    if (total === 18) {
      return `Hit Soft 18 vs. ${upcard}: dealer ${upcard} averages ~19+, so standing loses long-term—your Ace lets you hit safely for a stronger total.`;
    }
    return `Hit Soft ${total} vs. ${upcard}: you cannot bust on the next card, and standing on ${total} loses to almost any made dealer hand.`;
  }

  // Hard totals
  const total = handKey as number;
  if (action === 'SURRENDER') {
    if (total === 17 && upcard === 'A') {
      return 'Under H17 with Late Surrender, Hard 17 vs. Ace loses slightly more than 50%—surrendering trims the loss.';
    }
    return `Surrender Hard ${total} vs. ${upcard}: you lose over 50% of the time whether you hit or stand, so forfeiting half your bet is the lowest-loss play.`;
  }
  if (action === 'DOUBLE') {
    if (total === 11) {
      return `Double Hard 11 vs. ${upcard}: nearly one-third of cards are 10-values giving you 21—maximize value with a double.`;
    }
    if (total === 10) {
      return `Double Hard 10 vs. ${upcard}: strong chance to draw a 10-value for 20 against a weaker dealer upcard.`;
    }
    return `Double Hard ${total} vs. ${upcard}: dealer ${upcard} is weak enough that doubling for one card beats hitting.`;
  }
  if (action === 'STAND') {
    if (total >= 17) {
      return `Always stand on Hard ${total}: hitting risks busting almost every time, while ${total} can win or push outright.`;
    }
    if (total === 12) {
      return `Stand on Hard 12 vs. ${upcard}: dealer ${upcard} is a prime bust card (4–6)—let the dealer take the bust risk instead of you.`;
    }
    return `Stand on Hard ${total} vs. ${upcard}: dealer shows a bust card (2–6)—avoid risking a bust and let the dealer draw.`;
  }

  // Hard HIT
  if (total === 12 && (upcard === '2' || upcard === '3')) {
    return `Hit Hard 12 vs. ${upcard}: dealer ${upcard} busts less often than 4–6, and only 10-values bust a 12—hitting saves money long-term.`;
  }
  if (total >= 13 && total <= 16) {
    return `Hit Hard ${total} vs. ${upcard}: dealer ${upcard} is likely to make 17+, so standing loses more often than taking a card to try to improve.`;
  }
  if (total === 11 && upcard === 'A') {
    return 'Under multi-deck S17 rules, Hard 11 vs. Ace is razor-close and favors hitting over doubling.';
  }
  if (total === 10 || total === 9) {
    return `Hit Hard ${total} vs. ${upcard}: you cannot bust, and dealer ${upcard} is too strong (or 2 is too resilient in 6D) to risk double chips.`;
  }
  return `Always hit Hard ${total}: you cannot bust on the next card${dealerBustHeavy ? ', and building a real total beats standing on a low hand' : ''}.`;
}

export function getInsuranceAdvice(): {
  optimalAction: 'DECLINE_INSURANCE';
  matchupKey: 'INSURANCE';
  explanation: string;
} {
  return {
    optimalAction: 'DECLINE_INSURANCE',
    matchupKey: 'INSURANCE',
    explanation:
      'Basic Strategy always declines Insurance: it pays 2:1, but fewer than 1/3 of unseen cards are 10-values (~30.8%), giving the house a ~7.4% edge.',
  };
}

/**
 * Primary Basic Strategy lookup engine.
 * Optional `_trueCount` is a v2 extension point for Illustrious 18 deviations.
 */
export function getOptimalPlay(
  cards: readonly Card[],
  dealerUpcard: Card | UpcardKey,
  rules: RulesConfig,
  legalActions: readonly PlayerAction[],
  isFromSplit = false,
  _trueCount?: number
): StrategyAdvice {
  const upcard: UpcardKey = typeof dealerUpcard === 'string' ? dealerUpcard : getUpcardKey(dealerUpcard.rank);
  const ev = evaluateHand(cards, isFromSplit);
  const charts = buildStrategyCharts(rules);

  // Pair check (only when 2-card pair AND either SPLIT is legal or it's 5,5 / 10,10 / 8,8 vs A surrender)
  if (ev.isPair && ev.pairValue) {
    const canEvaluatePair =
      legalActions.includes('SPLIT') ||
      (ev.pairValue === '8' && upcard === 'A' && legalActions.includes('SURRENDER')) ||
      ev.pairValue === '5' ||
      ev.pairValue === '10';

    if (canEvaluatePair) {
      const code = charts.pairs[ev.pairValue][upcard];
      // If chart says P or Rp without surrender and SPLIT isn't legal (e.g. max 4 hands), fall through to Hard/Soft
      if (!(code === 'P' && !legalActions.includes('SPLIT'))) {
        const { action, fallbackNote } = resolveChartCode(code, legalActions, rules);
        const handLabel = `Pair ${ev.pairValue},${ev.pairValue}`;
        return {
          chartCode: code,
          resolvedAction: action,
          category: 'pair',
          matchupKey: `P${ev.pairValue}_vs_${upcard}`,
          handLabel,
          explanation: getExplanation('pair', ev.pairValue, upcard, action, rules),
          fallbackNote,
        };
      }
    }
  }

  // Soft total check (A + cards where an Ace is counted as 11 and total is 13..21; A,A when unsplittable is Soft 12 -> Hit)
  if (ev.isSoft) {
    if (ev.total <= 12) {
      const action: PlayerAction = legalActions.includes('HIT') ? 'HIT' : 'STAND';
      return {
        chartCode: 'H',
        resolvedAction: action,
        category: 'soft',
        matchupKey: `S12_vs_${upcard}`,
        handLabel: `Soft ${ev.total}`,
        explanation:
          action === 'HIT'
            ? 'You cannot bust a Soft 12—always hit when Aces cannot be re-split.'
            : 'Split Aces only receive one card here, so Stand.',
      };
    }
    const clampedSoft = Math.min(21, Math.max(13, ev.total));
    const code = charts.soft[clampedSoft][upcard];
    const { action, fallbackNote } = resolveChartCode(code, legalActions, rules);
    return {
      chartCode: code,
      resolvedAction: action,
      category: 'soft',
      matchupKey: `S${clampedSoft}_vs_${upcard}`,
      handLabel: `Soft ${clampedSoft}`,
      explanation: getExplanation('soft', clampedSoft, upcard, action, rules),
      fallbackNote,
    };
  }

  // Hard total check
  const clampedHard = Math.min(21, Math.max(5, ev.total));
  const code = charts.hard[clampedHard][upcard];
  const { action, fallbackNote } = resolveChartCode(code, legalActions, rules);
  return {
    chartCode: code,
    resolvedAction: action,
    category: 'hard',
    matchupKey: `H${clampedHard}_vs_${upcard}`,
    handLabel: `Hard ${clampedHard}`,
    explanation: getExplanation('hard', clampedHard, upcard, action, rules),
    fallbackNote,
  };
}

export function formatActionName(action: string): string {
  switch (action) {
    case 'HIT':
      return 'Hit';
    case 'STAND':
      return 'Stand';
    case 'DOUBLE':
      return 'Double';
    case 'SPLIT':
      return 'Split';
    case 'SURRENDER':
      return 'Surrender';
    case 'TAKE_INSURANCE':
      return 'Take Insurance';
    case 'DECLINE_INSURANCE':
      return 'Decline Insurance';
    default:
      return action;
  }
}

export function formatChartCodeDetail(code: ChartCode): string {
  switch (code) {
    case 'H':
      return 'Hit';
    case 'S':
      return 'Stand';
    case 'P':
      return 'Split';
    case 'Ph':
      return 'Split (if DAS allowed), otherwise Hit';
    case 'Dh':
      return 'Double (if allowed), otherwise Hit';
    case 'Ds':
      return 'Double (if allowed), otherwise Stand';
    case 'Rh':
      return 'Surrender (if allowed), otherwise Hit';
    case 'Rs':
      return 'Surrender (if allowed), otherwise Stand';
    case 'Rp':
      return 'Surrender (if allowed), otherwise Split';
  }
}

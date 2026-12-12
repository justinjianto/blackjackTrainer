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
    pairs['6']['2'] = 'P';
  }

  // 3. Single-Deck additional overlays
  if (rules.decks === 1) {
    hard[8]['5'] = 'Dh';
    hard[8]['6'] = 'Dh';
    hard[11]['A'] = 'Dh'; // Double 11 vs A even in 1D S17
    soft[13]['4'] = 'Dh';
    soft[14]['4'] = 'Dh';
    soft[17]['2'] = 'Dh';
    if (!rules.dealerHitsSoft17) {
      soft[18]['A'] = 'S'; // Stand A,7 vs A in 1D S17 only
    }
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

// Exact conditional dealer bust percentages (rounded to nearest %) after American peek (no natural BJ)
const DEALER_BUST_PCT_S17: Record<UpcardKey, number> = {
  '2': 35,
  '3': 37,
  '4': 39,
  '5': 42,
  '6': 42,
  '7': 26,
  '8': 25,
  '9': 23,
  '10': 23,
  A: 17,
};

const DEALER_BUST_PCT_H17: Record<UpcardKey, number> = {
  '2': 36,
  '3': 38,
  '4': 40,
  '5': 42,
  '6': 44,
  '7': 26,
  '8': 25,
  '9': 23,
  '10': 23,
  A: 20,
};

export function getDealerBustPct(upcard: UpcardKey, dealerHitsSoft17: boolean): number {
  return dealerHitsSoft17 ? DEALER_BUST_PCT_H17[upcard] : DEALER_BUST_PCT_S17[upcard];
}

export function getHardBustPct(total: number): number {
  if (total <= 11) return 0;
  if (total >= 21) return 100;
  // Cards that bust total t are those with min value > 21 - t (ranks 2..9 = 1/13 each, 10/J/Q/K = 4/13)
  const safeMax = 21 - total; // Ace counts as 1, so always safe when total <= 20
  const safeRanks = Math.min(9, safeMax); // Ace (1) plus ranks 2..safeMax
  const bustRanks = 13 - safeRanks;
  return Math.round((bustRanks / 13) * 100);
}

export function getMemoryRule(
  category: 'hard' | 'soft' | 'pair',
  handKey: number | UpcardKey,
  rules: RulesConfig
): string {
  const h17 = rules.dealerHitsSoft17;
  const ls = rules.lateSurrender;
  const das = rules.doubleAfterSplit;
  const decks = rules.decks;

  if (category === 'pair') {
    const p = handKey as UpcardKey;
    switch (p) {
      case 'A':
        return 'Aces & 8s: Always split Aces for two fresh shots at 21.';
      case '8':
        return h17 && ls
          ? '8,8: Always split — except Surrender vs. Ace under H17 + Late Surrender.'
          : 'Aces & 8s: Always split 8s to escape Hard 16.';
      case '10':
        return '10,10: Never split 10s — keep your standing 20.';
      case '5':
        return '5,5: Never split 5s — play it as Hard 10 (Double 2–9, Hit 10–A).';
      case '9':
        return "9,9: Split vs. 2–6 & 8–9; Stand vs. 7, 10, A ('9s are fine vs. 7, 10, A').";
      case '7':
        return decks === 1 && das
          ? '7,7: Split vs. 2–8 (with DAS in 1D); Hit vs. 9–A.'
          : '7,7: Split vs. 2–7 (mirror up to 7); Hit vs. 8–A.';
      case '6': {
        const lowRange = decks <= 2 || das ? '2–6' : '3–6';
        const extra7 = decks === 1 && das ? ' (and 7 in 1D DAS)' : '';
        return `6,6: Split vs. ${lowRange}${extra7}; Hit everything else.`;
      }
      case '4':
        if (!das) return '4,4: Never split without DAS — play as Hard 8 and Hit.';
        return decks === 1
          ? '4,4: Split vs. 4–6 with DAS (1D); Hit everything else.'
          : '4,4: Split only vs. 5–6 with DAS; Hit everything else.';
      case '3':
        return das
          ? '3,3: Split vs. 2–7 with DAS; Hit vs. 8–A.'
          : '3,3: Split vs. 4–7 (no DAS); Hit vs. 2–3 and 8–A.';
      case '2':
        if (das) return '2,2: Split vs. 2–7 with DAS; Hit vs. 8–A.';
        return decks === 1
          ? '2,2: Split vs. 3–7 (1D no DAS); Hit vs. 2 and 8–A.'
          : '2,2: Split vs. 4–7 (no DAS); Hit vs. 2–3 and 8–A.';
    }
  }

  if (category === 'soft') {
    const total = handKey as number;
    if (total <= 12) return 'Soft 12 (unsplittable Aces): Always Hit — you cannot bust on one card.';
    if (total === 13 || total === 14) {
      return decks === 1
        ? 'Soft 13–14 (A,2–A,3): Double vs. 4–6 (1D); Hit everything else.'
        : 'Soft 13–14 (A,2–A,3): Double vs. 5–6; Hit everything else.';
    }
    if (total === 15 || total === 16) {
      return 'Soft 15–16 (A,4–A,5): Double vs. 4–6; Hit everything else.';
    }
    if (total === 17) {
      return decks === 1
        ? 'Soft 17 (A,6): Double vs. 2–6 (1D); Hit vs. 7–A — never stand on Soft 17.'
        : 'Soft 17 (A,6): Double vs. 3–6; Hit everything else — never stand on Soft 17.';
    }
    if (total === 18) {
      if (h17) return 'Soft 18 (A,7): Double vs. 2–6, Stand vs. 7–8, Hit vs. 9–A (H17).';
      if (decks === 1) return 'Soft 18 (A,7): Double vs. 3–6, Stand vs. 2, 7, 8, A, Hit vs. 9–10 (1D S17).';
      return 'Soft 18 (A,7): Double vs. 3–6, Stand vs. 2, 7, 8, Hit vs. 9–A.';
    }
    if (total === 19) {
      return h17 || decks === 1
        ? `Soft 19 (A,8): Stand vs. everything except Double vs. 6 (${h17 ? 'H17' : '1D'}).`
        : 'Soft 19–20: Always Stand.';
    }
    return 'Soft 19–20: Always Stand.';
  }

  // Hard totals
  const total = handKey as number;
  if (total <= 7) return 'Hard 8 or less: You cannot bust on one card — always Hit.';
  if (total === 8) {
    return decks === 1
      ? 'Hard 8 (1D): Double vs. 5–6; Hit everything else.'
      : 'Hard 8 or less: You cannot bust on one card — always Hit.';
  }
  if (total === 9) {
    return decks <= 2
      ? `Hard 9 (${decks}D): Double vs. 2–6; Hit vs. 7–A.`
      : 'Hard 9: Double vs. 3–6; Hit vs. 2 and 7–A.';
  }
  if (total === 10) return 'Hard 10: Double vs. 2–9; just Hit vs. 10 or Ace.';
  if (total === 11) {
    return h17 || decks === 1
      ? `Hard 11: Always Double (even vs. Ace under ${decks === 1 ? '1-deck' : 'H17'} rules).`
      : 'Hard 11: Double vs. 2–10; just Hit vs. Ace in multi-deck S17.';
  }
  if (total === 12) {
    return "Hard 12: Stand ONLY vs. 4, 5, 6 ('12 is sick on 4–6') — hit against 2, 3, and 7–A.";
  }
  if (total === 13 || total === 14) {
    return 'Hard 13–16: Stand vs. dealer 2–6 (let them bust), Hit vs. 7–A.';
  }
  if (total === 15) {
    if (ls) {
      return h17
        ? 'Hard 15: Stand vs. 2–6; Surrender vs. 10 & A (H17); Hit vs. 7–9.'
        : 'Hard 15: Stand vs. 2–6; Surrender vs. 10; Hit vs. 7–9 and A.';
    }
    return 'Hard 13–16: Stand vs. dealer 2–6 (let them bust), Hit vs. 7–A.';
  }
  if (total === 16) {
    return ls
      ? 'Hard 16: Stand vs. 2–6; Surrender vs. 9, 10, A; Hit vs. 7–8.'
      : 'Hard 13–16: Stand vs. dealer 2–6 (let them bust), Hit vs. 7–A.';
  }
  if (total === 17 && h17 && ls) {
    return 'Hard 17: Stand vs. 2–10; Surrender vs. Ace under H17 + Late Surrender.';
  }
  return 'Hard 17+: Always Stand — hitting risks busting nearly every time.';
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
  const dealerBustPct = getDealerBustPct(upcard, rules.dealerHitsSoft17);

  if (category === 'pair') {
    const p = handKey as UpcardKey;
    if (p === 'A') {
      return action === 'SPLIT'
        ? 'Always split Aces: instead of a weak Soft 12, you start two separate hands from 11 where ~31% of cards (10/J/Q/K) make 21 immediately.'
        : 'Split Aces cannot be acted on further here, so Stand.';
    }
    if (p === '8') {
      if (action === 'SURRENDER') {
        return `Under H17 with Late Surrender, dealer Ace only busts ~${dealerBustPct}% of the time, so splitting 8,8 loses slightly more than 50%—surrendering saves money.`;
      }
      if (action === 'SPLIT') {
        return 'Split 8s to escape Hard 16 (the worst hand in blackjack) and start two fresh hands from 8, where any 10-value gives you 18.';
      }
      return `Hit 8,8 (Hard 16) vs. ${upcard}: splitting is unavailable here, and dealer ${upcard} only busts ~${dealerBustPct}% of the time—hitting loses less than standing.`;
    }
    if (p === '10') {
      return 'Never split 10s: a pat 20 already wins ~80% of the time—breaking it up trades a powerhouse hand for two uncertain ones.';
    }
    if (p === '5') {
      if (action === 'DOUBLE') {
        return `Never split 5s! Treat 5,5 as Hard 10 and Double vs. ${upcard} (~${dealerBustPct}% dealer bust): ~31% of cards give you 20, while splitting makes two weak 5s.`;
      }
      if (upcard === '10' || upcard === 'A') {
        return `Never split 5s—treat it as Hard 10 and Hit vs. ${upcard}: dealer ${upcard} only busts ~${dealerBustPct}% of the time (likely holding 20/21), so take a bust-free card without risking 2x chips.`;
      }
      return `Never split 5s—treat it as Hard 10 and Hit vs. ${upcard} when doubling is unavailable rather than turning a strong 10 into two weak 5s.`;
    }
    if (p === '9') {
      if (upcard === '7') {
        return 'Stand on 9,9 vs. 7: assume a 10 underneath (dealer 17), so your 18 is already a strong favorite—no need to risk breaking it up.';
      }
      if (upcard === '10' || upcard === 'A') {
        return `Stand on 9,9 vs. ${upcard}: dealer ${upcard} only busts ~${dealerBustPct}% of the time, so splitting puts extra money into an underdog spot—keep your 18.`;
      }
      return `Split 9s vs. ${upcard}: starting two hands from 9 (each ~31% to draw a 10 for 19) earns more EV against dealer ${upcard} (~${dealerBustPct}% bust) than standing on 18.`;
    }
    if (p === '4') {
      return action === 'SPLIT'
        ? `With Double After Split (DAS), splitting 4s vs. ${upcard} (~${dealerBustPct}% dealer bust) lets you attack a weak dealer and double if you catch a 5, 6, or 7.`
        : 'Hit 4,4 here: splitting 4s without a favorable DAS spot against a weak bust card weakens a safe, bust-free Hard 8.';
    }
    if (action === 'SPLIT') {
      return `Split ${p},${p} vs. ${upcard}: attacking dealer ${upcard} (~${dealerBustPct}% bust rate) turns a weak Hard ${Number(p) * 2} into two playable hands${rules.doubleAfterSplit ? ' with DAS upside' : ''}.`;
    }
    if (dealerWeak) {
      return `Hit ${p},${p} vs. ${upcard}: without Double After Split (NDAS), you lose the extra double-down upside, so hitting beats splitting against dealer ${upcard}.`;
    }
    return `Hit ${p},${p} vs. ${upcard}: dealer ${upcard} only busts ~${dealerBustPct}% of the time, so splitting low/mid pairs puts extra chips at risk as an underdog.`;
  }

  if (category === 'soft') {
    const total = handKey as number;
    if (action === 'DOUBLE') {
      if (total === 19 && upcard === '6') {
        return `Under ${rules.dealerHitsSoft17 ? 'H17' : 'Single Deck'}, dealer 6 busts ~${dealerBustPct}% of the time—doubling Soft 19 squeezes out extra EV with zero bust risk.`;
      }
      if (total === 18) {
        return `Double Soft 18 vs. ${upcard}: dealer ${upcard} busts ~${dealerBustPct}% of the time, and your Ace lets you take one bust-free card with double money on the table.`;
      }
      return `Double Soft ${total} vs. ${upcard}: you cannot bust with one card, and dealer ${upcard} busts ~${dealerBustPct}% of the time—get extra chips in while you have the edge.`;
    }
    if (action === 'STAND') {
      if (total >= 19) {
        return `Stand on Soft ${total}: you already hold a strong pat hand that beats most dealer totals—no need to risk weakening it.`;
      }
      return `Stand on Soft 18 vs. ${upcard}: 18 is already a solid favorite against dealer ${upcard} (assume a 10 underneath)—no need to risk turning it into a lower hard total.`;
    }
    if (total === 18) {
      return `Hit Soft 18 vs. ${upcard}: assume a 10 underneath (dealer 19–21, only ~${dealerBustPct}% bust), so standing loses long-term—your Ace lets you draw bust-free to improve.`;
    }
    return `Hit Soft ${total} vs. ${upcard}: you cannot bust on the next card, and standing on ${total} loses to almost every made dealer hand (17–21).`;
  }

  // Hard totals
  const total = handKey as number;
  const hardBustPct = getHardBustPct(total);
  if (action === 'SURRENDER') {
    if (total === 17 && upcard === 'A') {
      return `Under H17 with Late Surrender, Hard 17 vs. Ace (~${dealerBustPct}% dealer bust) loses slightly more than 50%—forfeiting half your bet trims the loss.`;
    }
    return `Surrender Hard ${total} vs. ${upcard}: against a dealer ${upcard} (~${dealerBustPct}% bust), you lose over 50% whether you hit (${hardBustPct}% bust risk) or stand—saving half your bet is the lowest-loss play.`;
  }
  if (action === 'DOUBLE') {
    if (total === 11) {
      return `Double Hard 11 vs. ${upcard}: ~31% of cards are 10-values giving you 21 (and ~62% make 17–21) with zero bust risk—maximize value with a double.`;
    }
    if (total === 10) {
      return `Double Hard 10 vs. ${upcard}: ~31% of cards give you 20 with zero bust risk against dealer ${upcard} (~${dealerBustPct}% bust)—push your edge.`;
    }
    return `Double Hard ${total} vs. ${upcard}: you cannot bust on one card, and dealer ${upcard} busts ~${dealerBustPct}% of the time—doubling beats just hitting.`;
  }
  if (action === 'STAND') {
    if (total >= 18) {
      return `Always stand on Hard ${total}: hitting busts ~${hardBustPct}% of the time, while ${total} is already a strong winning hand.`;
    }
    if (total === 17) {
      return `Stand on Hard 17: hitting busts ~${hardBustPct}% of the time (anything over a 4), while 17 can win or push outright.`;
    }
    if (total === 12) {
      return `Stand on Hard 12 vs. ${upcard}: dealer ${upcard} is a prime bust card (~${dealerBustPct}% bust rate)—avoid the ~31% bust risk of hitting and let the dealer draw.`;
    }
    return `Stand on Hard ${total} vs. ${upcard}: hitting busts you ~${hardBustPct}% of the time, while dealer ${upcard} busts ~${dealerBustPct}%—let the dealer take the bust risk first.`;
  }

  // Hard HIT
  if (total === 12) {
    if (upcard === '2' || upcard === '3') {
      return `Hit Hard 12 vs. ${upcard}: dealer ${upcard} busts only ~${dealerBustPct}% (less than 4–6), while only 10-values (~31%) bust your 12 and 5–9 build a pat 17–21.`;
    }
    return `Hit Hard 12 vs. ${upcard}: dealer ${upcard} busts only ~${dealerBustPct}% (likely making 17+), while only 10-values (~31%) bust a 12—hitting beats conceding.`;
  }
  if (total >= 13 && total <= 16) {
    return `Hit Hard ${total} vs. ${upcard}: dealer ${upcard} busts only ~${dealerBustPct}% (assume a 10 underneath for 17+), so even with a ~${hardBustPct}% bust risk, hitting loses less than standing.`;
  }
  if (total === 11) {
    if (upcard === 'A' && !rules.dealerHitsSoft17 && rules.decks >= 2) {
      return `Under multi-deck S17 rules, dealer Ace only busts ~${dealerBustPct}%, making Hard 11 vs. Ace razor-close and favoring a bust-free Hit over risking 2x chips.`;
    }
    return `Hit Hard 11 vs. ${upcard}: you cannot bust on the next card (~31% chance at 21), and with doubling unavailable, hitting is the clear play.`;
  }
  if (total === 10 || total === 9) {
    if (total === 9 && upcard === '2' && rules.decks > 2) {
      return `Hit Hard 9 vs. 2: you cannot bust, and dealer 2 (~${dealerBustPct}% bust) is too resilient in multi-deck games to double.`;
    }
    if (total === 10 && (upcard === '10' || upcard === 'A')) {
      return `Hit Hard 10 vs. ${upcard}: you cannot bust on the next card, but dealer ${upcard} (~${dealerBustPct}% bust, likely holding 20/21) is too strong to risk double chips.`;
    }
    if (total === 9 && !dealerWeak) {
      return `Hit Hard 9 vs. ${upcard}: you cannot bust on the next card, but dealer ${upcard} (~${dealerBustPct}% bust) is too strong to risk double chips.`;
    }
    return `Hit Hard ${total} vs. ${upcard}: you cannot bust on the next card, and with doubling unavailable, hitting is the clear play.`;
  }
  if (total === 8 && rules.decks === 1 && (upcard === '5' || upcard === '6')) {
    return `Hit Hard 8 vs. ${upcard}: you cannot bust on the next card, and with doubling unavailable, hitting is the clear play.`;
  }
  return `Always hit Hard ${total}: you cannot bust on the next card${dealerBustHeavy ? `, and building a real total beats standing on a low hand even vs. a weak ${upcard}` : ''}.`;
}

export function getMistakeFeedback(
  category: 'hard' | 'soft' | 'pair',
  handKey: number | UpcardKey,
  upcard: UpcardKey,
  chosenAction: PlayerAction,
  optimalAction: PlayerAction,
  rules: RulesConfig
): string {
  const dealerWeak = upcard === '2' || upcard === '3' || upcard === '4' || upcard === '5' || upcard === '6';
  const dealerBustPct = getDealerBustPct(upcard, rules.dealerHitsSoft17);

  if (chosenAction === 'SURRENDER' && optimalAction !== 'SURRENDER') {
    return `Surrendering locks in a guaranteed 50% loss, whereas ${formatActionName(optimalAction)} here loses less than 50% (or wins money) in the long run.`;
  }

  if (optimalAction === 'SURRENDER') {
    return `Playing this hand out loses more than 50% of your bet on average against dealer ${upcard} (~${dealerBustPct}% bust)—${formatActionName(chosenAction)} bleeds more chips than surrendering half your bet.`;
  }

  if (chosenAction === 'SPLIT' && optimalAction !== 'SPLIT') {
    const p = handKey as UpcardKey;
    if (p === '10') {
      return 'Splitting 10s breaks up a near-guaranteed winner (20) to risk twice the chips on two uncertain hands.';
    }
    if (p === '5') {
      return 'Splitting 5s destroys a powerhouse Hard 10 and turns it into two weak hands starting from 5.';
    }
    if (p === '9') {
      return `Splitting 9s vs. ${upcard} breaks up a solid 18 to put 2x chips into a spot where standing performs better.`;
    }
    if (p === '4') {
      return 'Splitting 4s here risks twice the bet on two weak starting hands instead of taking a bust-free Hit on Hard 8.';
    }
    return `Splitting ${p},${p} vs. ${upcard} puts double money into a spot without enough edge${!rules.doubleAfterSplit && dealerWeak ? ' (especially without DAS)' : ''}.`;
  }

  if (optimalAction === 'SPLIT') {
    const p = handKey as UpcardKey;
    if (p === 'A') {
      return `Choosing ${formatActionName(chosenAction)} leaves you with a weak Soft 12 instead of two separate hands starting at 11.`;
    }
    if (p === '8') {
      return `Choosing ${formatActionName(chosenAction)} traps you in Hard 16 (the worst hand in blackjack) instead of resetting into two fresh hands from 8.`;
    }
    if (p === '9') {
      return `Choosing ${formatActionName(chosenAction)} leaves EV on the table—splitting 9s against dealer ${upcard} (~${dealerBustPct}% bust) earns more across two hands starting from 9.`;
    }
    return `Choosing ${formatActionName(chosenAction)} leaves you stuck with Hard ${Number(p) * 2} instead of attacking dealer ${upcard} (~${dealerBustPct}% bust) with two hands${rules.doubleAfterSplit ? ' and DAS upside' : ''}.`;
  }

  if (optimalAction === 'DOUBLE') {
    if (chosenAction === 'HIT') {
      return `Just hitting plays it too safe—this is one of the prime spots where the math favors you, so doubling puts extra money on the table when you have the edge.`;
    }
    return `Standing leaves huge value on the table—you cannot bust on one card here, and dealer ${upcard} busts ~${dealerBustPct}% of the time.`;
  }

  if (chosenAction === 'DOUBLE') {
    if (optimalAction === 'HIT') {
      return `Doubling risks 2x chips without enough advantage against dealer ${upcard} (~${dealerBustPct}% bust)—plus it locks you into just one card if you draw low.`;
    }
    return `Doubling risks twice your bet and forces a card onto a hand that already wins more by standing.`;
  }

  if (chosenAction === 'STAND' && optimalAction === 'HIT') {
    if (category === 'soft') {
      const total = handKey as number;
      if (total === 18) {
        return `Standing on Soft 18 feels safe, but against dealer ${upcard} (likely 19–21, only ~${dealerBustPct}% bust) an 18 loses long-term—and your Ace gives you a bust-free draw.`;
      }
      return `Never stand on Soft ${total}: you cannot bust on the next card, and ${total} loses to almost any made dealer hand (17–21).`;
    }
    if (category === 'hard') {
      const total = handKey as number;
      if (total <= 11) {
        return `Standing on Hard ${total} gives up a completely bust-free card—${total} can only win if the dealer busts.`;
      }
      if (total === 12 && (upcard === '2' || upcard === '3')) {
        return `Players often lump 12 in with 13–16 and stand, but dealer ${upcard} only busts ~${dealerBustPct}% of the time—and only 10-values (~31%) bust a 12.`;
      }
      return `Standing on Hard ${total} feels safer than risking a bust, but dealer ${upcard} busts only ~${dealerBustPct}% of the time—standing loses roughly 3 out of 4 hands.`;
    }
    const p = handKey as UpcardKey;
    return `Standing on ${p},${p} (Hard ${Number(p) * 2}) locks in a weak total that loses whenever the dealer makes 17+.`;
  }

  if (chosenAction === 'HIT' && optimalAction === 'STAND') {
    if (category === 'hard') {
      const total = handKey as number;
      const hardBustPct = getHardBustPct(total);
      if (total >= 17) {
        return `Hitting Hard ${total} busts ~${hardBustPct}% of the time—way too risky when ${total} can already win or push.`;
      }
      return `Hitting Hard ${total} risks busting yourself (~${hardBustPct}%) BEFORE dealer ${upcard} (~${dealerBustPct}% bust) has to draw. Because you act first, busting loses even when the dealer would have busted.`;
    }
    if (category === 'soft') {
      const total = handKey as number;
      return `Hitting Soft ${total} vs. ${upcard} risks turning a winning pat hand into a weaker hard total when you're already favored.`;
    }
    const p = handKey as UpcardKey;
    return `Hitting ${p},${p} breaks up a strong standing hand (${Number(p) * 2}) that is already favored to win.`;
  }

  return `${formatActionName(chosenAction)} gives up expected value here compared to ${formatActionName(optimalAction)}.`;
}

export function getInsuranceAdvice(): {
  optimalAction: 'DECLINE_INSURANCE';
  matchupKey: 'INSURANCE';
  explanation: string;
  mistakeFeedback: string;
  memoryRule: string;
} {
  return {
    optimalAction: 'DECLINE_INSURANCE',
    matchupKey: 'INSURANCE',
    explanation:
      'Basic Strategy always declines Insurance: it pays 2:1, so you need >33.3% 10-values to break even, but only 4/13 (~30.8%) of unseen cards are 10s—giving the house a ~7.4% edge.',
    mistakeFeedback:
      'Insurance feels like protecting your hand, but it is a completely separate side bet with a ~7.4% house edge unless you are counting cards at True Count +3 or higher.',
    memoryRule: 'Insurance / Even Money: Always decline in Basic Strategy (only take at Hi-Lo True Count +3+).',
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
      // If chart says P (or Rp without surrender) and SPLIT isn't legal (e.g. max 4 hands), fall through to Hard/Soft
      const needsFallbackToTotal =
        !legalActions.includes('SPLIT') &&
        (code === 'P' || (code === 'Rp' && (!rules.lateSurrender || !legalActions.includes('SURRENDER'))));
      if (!needsFallbackToTotal) {
        const { action, fallbackNote } = resolveChartCode(code, legalActions, rules);
        const handLabel = `Pair ${ev.pairValue},${ev.pairValue}`;
        return {
          chartCode: code,
          resolvedAction: action,
          category: 'pair',
          handKey: ev.pairValue,
          matchupKey: `P${ev.pairValue}_vs_${upcard}`,
          handLabel,
          explanation: getExplanation('pair', ev.pairValue, upcard, action, rules),
          memoryRule: getMemoryRule('pair', ev.pairValue, rules),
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
        handKey: ev.total,
        matchupKey: `S12_vs_${upcard}`,
        handLabel: `Soft ${ev.total}`,
        explanation:
          action === 'HIT'
            ? 'You cannot bust a Soft 12—always hit when Aces cannot be re-split.'
            : 'Split Aces only receive one card here, so Stand.',
        memoryRule: getMemoryRule('soft', ev.total, rules),
      };
    }
    const clampedSoft = Math.min(21, Math.max(13, ev.total));
    const code = charts.soft[clampedSoft][upcard];
    const { action, fallbackNote } = resolveChartCode(code, legalActions, rules);
    return {
      chartCode: code,
      resolvedAction: action,
      category: 'soft',
      handKey: clampedSoft,
      matchupKey: `S${clampedSoft}_vs_${upcard}`,
      handLabel: `Soft ${clampedSoft}`,
      explanation: getExplanation('soft', clampedSoft, upcard, action, rules),
      memoryRule: getMemoryRule('soft', clampedSoft, rules),
      fallbackNote,
    };
  }

  // Hard total check
  const clampedHard = Math.min(21, Math.max(5, ev.total));
  const displayHard = Math.min(21, Math.max(4, ev.total));
  const code = charts.hard[clampedHard][upcard];
  const { action, fallbackNote } = resolveChartCode(code, legalActions, rules);
  return {
    chartCode: code,
    resolvedAction: action,
    category: 'hard',
    handKey: displayHard,
    matchupKey: `H${displayHard}_vs_${upcard}`,
    handLabel: `Hard ${displayHard}`,
    explanation: getExplanation('hard', displayHard, upcard, action, rules),
    memoryRule: getMemoryRule('hard', displayHard, rules),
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

import { getCardValue, getUpcardKey } from './shoe';
import type { Card, HandEvaluation, UpcardKey } from './types';

export function evaluateHand(cards: readonly Card[], isFromSplit = false): HandEvaluation {
  let total = 0;
  let softAces = 0;

  for (const card of cards) {
    if (card.rank === 'A') {
      total += 11;
      softAces += 1;
    } else {
      total += getCardValue(card.rank);
    }
  }

  while (total > 21 && softAces > 0) {
    total -= 10;
    softAces -= 1;
  }

  const isSoft = softAces > 0;
  const isBlackjack = !isFromSplit && cards.length === 2 && total === 21;
  const isBust = total > 21;

  let isPair = false;
  let pairValue: UpcardKey | null = null;
  if (cards.length === 2) {
    const k0 = getUpcardKey(cards[0].rank);
    const k1 = getUpcardKey(cards[1].rank);
    if (k0 === k1) {
      isPair = true;
      pairValue = k0;
    }
  }

  return {
    total,
    isSoft,
    isBlackjack,
    isBust,
    isPair,
    pairValue,
  };
}

export function formatHandTotal(ev: HandEvaluation): string {
  if (ev.isBlackjack) return 'Blackjack!';
  if (ev.isBust) return `Bust (${ev.total})`;
  if (ev.isSoft && ev.total < 21) return `Soft ${ev.total}`;
  return `${ev.total}`;
}

export function formatCardsShort(cards: readonly Card[]): string {
  return cards.map((c) => c.rank).join(', ');
}

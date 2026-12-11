import { describe, expect, it } from 'vitest';
import { evaluateHand, formatHandTotal } from '../hand';
import type { Card, Rank } from '../types';

const c = (rank: Rank): Card => ({ rank, suit: 'spades' });

describe('hand evaluation', () => {
  it('evaluates natural blackjack vs 21 after split', () => {
    const natural = evaluateHand([c('A'), c('K')], false);
    expect(natural.total).toBe(21);
    expect(natural.isSoft).toBe(true);
    expect(natural.isBlackjack).toBe(true);
    expect(formatHandTotal(natural)).toBe('Blackjack!');

    const split21 = evaluateHand([c('A'), c('K')], true);
    expect(split21.total).toBe(21);
    expect(split21.isBlackjack).toBe(false);
    expect(formatHandTotal(split21)).toBe('21');

    const threeCard21 = evaluateHand([c('7'), c('7'), c('7')], false);
    expect(threeCard21.total).toBe(21);
    expect(threeCard21.isBlackjack).toBe(false);
  });

  it('handles multiple Aces converting smoothly from soft to hard', () => {
    const aa = evaluateHand([c('A'), c('A')]);
    expect(aa.total).toBe(12);
    expect(aa.isSoft).toBe(true);
    expect(aa.isPair).toBe(true);
    expect(aa.pairValue).toBe('A');

    const aa9 = evaluateHand([c('A'), c('A'), c('9')]);
    expect(aa9.total).toBe(21);
    expect(aa9.isSoft).toBe(true);

    const aa95 = evaluateHand([c('A'), c('A'), c('9'), c('5')]);
    expect(aa95.total).toBe(16);
    expect(aa95.isSoft).toBe(false);
    expect(aa95.isBust).toBe(false);
  });

  it('recognizes mixed 10-value cards (K, Q) as a 10-pair', () => {
    const kq = evaluateHand([c('K'), c('Q')]);
    expect(kq.total).toBe(20);
    expect(kq.isPair).toBe(true);
    expect(kq.pairValue).toBe('10');
  });

  it('identifies busts accurately', () => {
    const bust = evaluateHand([c('10'), c('8'), c('5')]);
    expect(bust.total).toBe(23);
    expect(bust.isBust).toBe(true);
    expect(formatHandTotal(bust)).toBe('Bust (23)');
  });
});

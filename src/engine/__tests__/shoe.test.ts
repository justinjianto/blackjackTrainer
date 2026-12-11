import { describe, expect, it } from 'vitest';
import {
  calculateTrueCount,
  createSeededRng,
  createShoe,
  drawCard,
  estimateDecksRemaining,
  getHiLoValue,
  getShoeMetrics,
  revealCardInCount,
} from '../shoe';
import type { DeckCount } from '../types';

describe('shoe & Hi-Lo math', () => {
  it.each<DeckCount>([1, 2, 6, 8])(
    'balances Hi-Lo running count to exactly 0 across an entire %d-deck shoe',
    (decks) => {
      let shoe = createShoe(decks, 0.75, createSeededRng(42));
      expect(shoe.totalCards).toBe(decks * 52);

      while (shoe.cards.length > 0) {
        const res = drawCard(shoe, true);
        shoe = res.shoe;
      }

      expect(shoe.dealtCount).toBe(decks * 52);
      expect(shoe.runningCount).toBe(0);
    }
  );

  it('excludes face-down cards from runningCount until revealed', () => {
    const shoe = createShoe(6, 0.75, createSeededRng(7));
    const hiddenCard = shoe.cards[0];
    const hiddenTag = getHiLoValue(hiddenCard.rank);

    const afterHiddenDraw = drawCard(shoe, false);
    expect(afterHiddenDraw.shoe.runningCount).toBe(0);

    const afterReveal = revealCardInCount(afterHiddenDraw.shoe, afterHiddenDraw.card);
    expect(afterReveal.runningCount).toBe(hiddenTag);
  });

  it('triggers needsReshuffle exactly at the cut-card penetration threshold', () => {
    let shoe = createShoe(6, 0.75, createSeededRng(99));
    // 6 * 52 * 0.75 = 234
    expect(shoe.cutCardAt).toBe(234);

    for (let i = 0; i < 233; i++) {
      shoe = drawCard(shoe, true).shoe;
    }
    expect(shoe.needsReshuffle).toBe(false);

    shoe = drawCard(shoe, true).shoe;
    expect(shoe.needsReshuffle).toBe(true);
  });

  it('estimates remaining decks to nearest 0.5 with a 0.5 minimum', () => {
    expect(estimateDecksRemaining(312)).toBe(6.0);
    expect(estimateDecksRemaining(130)).toBe(2.5);
    expect(estimateDecksRemaining(140)).toBe(2.5);
    expect(estimateDecksRemaining(145)).toBe(3.0);
    expect(estimateDecksRemaining(26)).toBe(0.5);
    expect(estimateDecksRemaining(10)).toBe(0.5); // clamped to 0.5 minimum
  });

  it('calculates True Count accurately for both floor (default) and truncate', () => {
    // Positive counts: floor and truncate agree
    expect(calculateTrueCount(5, 2.0, 'floor')).toBe(2);
    expect(calculateTrueCount(5, 2.0, 'truncate')).toBe(2);
    expect(calculateTrueCount(1, 2.0, 'floor')).toBe(0);
    expect(calculateTrueCount(1, 2.0, 'truncate')).toBe(0);

    // Zero count (no -0)
    expect(Object.is(calculateTrueCount(0, 2.5, 'floor'), 0)).toBe(true);
    expect(Object.is(calculateTrueCount(-1, 2.0, 'truncate'), 0)).toBe(true);

    // Negative counts: floor preserves uniform bucket width of 1.0
    expect(calculateTrueCount(-1, 2.0, 'floor')).toBe(-1);
    expect(calculateTrueCount(-1, 2.0, 'truncate')).toBe(0);
    expect(calculateTrueCount(-5, 2.0, 'floor')).toBe(-3);
    expect(calculateTrueCount(-5, 2.0, 'truncate')).toBe(-2);
  });

  it('accounts for hidden table cards in getShoeMetrics unseenCards', () => {
    let shoe = createShoe(2, 0.65, createSeededRng(12));
    // Draw 3 face-up + 1 hidden
    shoe = drawCard(shoe, true).shoe;
    shoe = drawCard(shoe, true).shoe;
    shoe = drawCard(shoe, true).shoe;
    shoe = drawCard(shoe, false).shoe;

    const metrics = getShoeMetrics(shoe, 1, 'floor');
    expect(metrics.seenCards).toBe(3);
    expect(metrics.unseenCards).toBe(101);
  });
});

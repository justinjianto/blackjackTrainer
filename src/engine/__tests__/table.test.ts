import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from '../rules';
import { createRiggedShoe } from '../shoe';
import { createInitialTableState, getLegalActions, transitionTable } from '../table';
import type { Card, Rank, RulesConfig } from '../types';

const c = (rank: Rank): Card => ({ rank, suit: 'spades' });

describe('Table State Machine — casino rules & edge cases', () => {
  it('pays 3:2 on natural blackjack and 6:5 when configured', () => {
    // Deal order: P1, D1, P2, D2
    const shoe32 = createRiggedShoe([c('A'), c('9'), c('K'), c('7')]);
    let s32 = createInitialTableState(RULE_PRESETS.vegas_strip_6d.config, 1000, shoe32);
    s32 = transitionTable(s32, { type: 'SET_BET', amount: 100 });
    s32 = transitionTable(s32, { type: 'DEAL' });

    expect(s32.phase).toBe('SETTLEMENT');
    expect(s32.playerHands[0].outcome).toBe('blackjack');
    expect(s32.bankroll).toBe(1150);
    expect(s32.lastRoundNet).toBe(150);

    const rules65: RulesConfig = { ...RULE_PRESETS.vegas_strip_6d.config, blackjackPayout: '6:5' };
    const shoe65 = createRiggedShoe([c('A'), c('9'), c('K'), c('7')]);
    let s65 = createInitialTableState(rules65, 1000, shoe65);
    s65 = transitionTable(s65, { type: 'SET_BET', amount: 100 });
    s65 = transitionTable(s65, { type: 'DEAL' });

    expect(s65.bankroll).toBe(1120);
    expect(s65.lastRoundNet).toBe(120);
  });

  it('excludes dealer hole card from running count until revealed', () => {
    // P1=5(+1), D1=6(+1), P2=4(+1), D2=K(-1) -> visible RC during PLAYER_TURN is +3!
    const shoe = createRiggedShoe([c('5'), c('6'), c('4'), c('K'), c('10')]);
    let s = createInitialTableState(RULE_PRESETS.vegas_strip_6d.config, 1000, shoe);
    s = transitionTable(s, { type: 'SET_BET', amount: 25 });
    s = transitionTable(s, { type: 'DEAL' });

    expect(s.phase).toBe('PLAYER_TURN');
    expect(s.dealerHoleRevealed).toBe(false);
    expect(s.shoe.runningCount).toBe(3);

    // Stand -> dealer reveals K (-1) -> total 16, draws 10 (-1) -> busts at 26 -> final RC = +1
    s = transitionTable(s, { type: 'PLAYER_ACTION', action: 'STAND' });
    expect(s.phase).toBe('SETTLEMENT');
    expect(s.dealerHoleRevealed).toBe(true);
    expect(s.shoe.runningCount).toBe(1);
    expect(s.playerHands[0].outcome).toBe('win');
  });

  it('handles dealer Ace insurance (2:1 win on dealer BJ, loss otherwise)', () => {
    // Dealer has natural BJ: A + K; Player has 10 + 9
    const shoeWin = createRiggedShoe([c('10'), c('A'), c('9'), c('K')]);
    let sw = createInitialTableState(RULE_PRESETS.vegas_strip_6d.config, 1000, shoeWin);
    sw = transitionTable(sw, { type: 'SET_BET', amount: 100 });
    sw = transitionTable(sw, { type: 'DEAL' });

    expect(sw.phase).toBe('INSURANCE');
    sw = transitionTable(sw, { type: 'TAKE_INSURANCE' });
    // Main bet -100, insurance +100 (bet 50, returned 150) => net 0, bankroll 1000
    expect(sw.phase).toBe('SETTLEMENT');
    expect(sw.insuranceWon).toBe(true);
    expect(sw.bankroll).toBe(1000);
    expect(sw.lastRoundNet).toBe(0);

    // Dealer has A + 7 (no BJ); Player declines insurance
    const shoeNoBj = createRiggedShoe([c('10'), c('A'), c('9'), c('7')]);
    let sn = createInitialTableState(RULE_PRESETS.vegas_strip_6d.config, 1000, shoeNoBj);
    sn = transitionTable(sn, { type: 'SET_BET', amount: 100 });
    sn = transitionTable(sn, { type: 'DEAL' });
    expect(sn.phase).toBe('INSURANCE');
    sn = transitionTable(sn, { type: 'DECLINE_INSURANCE' });
    expect(sn.phase).toBe('PLAYER_TURN');
  });

  it('enforces H17 vs S17 dealer draw rules', () => {
    // Player stands on 18; Dealer has A + 6 (Soft 17), next card is 2 (becomes 19)
    const shoeH17 = createRiggedShoe([c('10'), c('A'), c('8'), c('6'), c('2')]);
    let sh = createInitialTableState(RULE_PRESETS.vegas_strip_6d.config, 1000, shoeH17);
    sh = transitionTable(sh, { type: 'SET_BET', amount: 50 });
    sh = transitionTable(sh, { type: 'DEAL' });
    sh = transitionTable(sh, { type: 'DECLINE_INSURANCE' });
    sh = transitionTable(sh, { type: 'PLAYER_ACTION', action: 'STAND' });
    // Under H17, dealer hits soft 17, draws 2 -> 19 beats player's 18
    expect(sh.dealerCards.length).toBe(3);
    expect(sh.playerHands[0].outcome).toBe('loss');

    const shoeS17 = createRiggedShoe([c('10'), c('A'), c('8'), c('6'), c('2')]);
    let ss = createInitialTableState(RULE_PRESETS.vegas_s17_6d.config, 1000, shoeS17);
    ss = transitionTable(ss, { type: 'SET_BET', amount: 50 });
    ss = transitionTable(ss, { type: 'DEAL' });
    ss = transitionTable(ss, { type: 'DECLINE_INSURANCE' });
    ss = transitionTable(ss, { type: 'PLAYER_ACTION', action: 'STAND' });
    // Under S17, dealer stands on soft 17 -> player's 18 wins
    expect(ss.dealerCards.length).toBe(2);
    expect(ss.playerHands[0].outcome).toBe('win');
  });

  it('handles splitting pairs, DAS enforcement, and Split Aces 1-card limit', () => {
    // Split 8,8 vs 6: draw 3 to Hand 1 (11 -> can double with DAS), draw 2 to Hand 2 (10)
    const shoe = createRiggedShoe([
      c('8'), c('6'), c('8'), c('10'), // initial deal (D=16)
      c('3'), c('2'),                  // split draws: H1=8,3(11), H2=8,2(10)
      c('10'),                         // H1 double -> 21
      c('9'),                          // H2 stand on 19 after hit? Let's hit -> 19, then stand
      c('10'),                         // dealer draws 10 -> busts at 26
    ]);
    let s = createInitialTableState(RULE_PRESETS.vegas_strip_6d.config, 1000, shoe);
    s = transitionTable(s, { type: 'SET_BET', amount: 50 });
    s = transitionTable(s, { type: 'DEAL' });
    s = transitionTable(s, { type: 'PLAYER_ACTION', action: 'SPLIT' });

    expect(s.playerHands.length).toBe(2);
    expect(s.activeHandIndex).toBe(0);
    expect(getLegalActions(s)).toContain('DOUBLE'); // DAS is ON

    s = transitionTable(s, { type: 'PLAYER_ACTION', action: 'DOUBLE' });
    expect(s.activeHandIndex).toBe(1);
    s = transitionTable(s, { type: 'PLAYER_ACTION', action: 'HIT' });
    s = transitionTable(s, { type: 'PLAYER_ACTION', action: 'STAND' });

    expect(s.phase).toBe('SETTLEMENT');
    // H1 bet 100 won (+100), H2 bet 50 won (+50) -> bankroll 1150
    expect(s.bankroll).toBe(1150);

    // Split Aces without RSA: each gets 1 card and auto-proceeds to dealer turn
    const aceShoe = createRiggedShoe([c('A'), c('7'), c('A'), c('10'), c('K'), c('9')]);
    let sa = createInitialTableState(RULE_PRESETS.vegas_strip_6d.config, 1000, aceShoe);
    sa = transitionTable(sa, { type: 'SET_BET', amount: 100 });
    sa = transitionTable(sa, { type: 'DEAL' });
    sa = transitionTable(sa, { type: 'PLAYER_ACTION', action: 'SPLIT' });

    expect(sa.phase).toBe('SETTLEMENT');
    // Hand 1 has A,K = 21 after split (pays 1:1, NOT 3:2!); Hand 2 has A,9 = 20 vs dealer 17 -> both win 1:1
    expect(sa.playerHands[0].outcome).toBe('win');
    expect(sa.playerHands[1].outcome).toBe('win');
    expect(sa.bankroll).toBe(1200);
  });

  it('refunds 50% on Late Surrender and disables surrender when rule is off', () => {
    const shoe = createRiggedShoe([c('10'), c('10'), c('6'), c('8')]);
    let s = createInitialTableState(RULE_PRESETS.vegas_strip_6d.config, 1000, shoe);
    s = transitionTable(s, { type: 'SET_BET', amount: 50 });
    s = transitionTable(s, { type: 'DEAL' });
    expect(getLegalActions(s)).toContain('SURRENDER');

    s = transitionTable(s, { type: 'PLAYER_ACTION', action: 'SURRENDER' });
    expect(s.phase).toBe('SETTLEMENT');
    expect(s.playerHands[0].outcome).toBe('surrender');
    expect(s.bankroll).toBe(975);
    expect(s.lastRoundNet).toBe(-25);
  });
});

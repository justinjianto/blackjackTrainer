import { evaluateHand } from './hand';
import { createShoe, drawCard, revealCardInCount } from './shoe';
import type {
  Card,
  PlayerAction,
  PlayerHand,
  RulesConfig,
  ShoeState,
  TableState,
} from './types';

export const MIN_BET = 5;
export const DEFAULT_BET = 25;

export type TableCommand =
  | { type: 'SET_BET'; amount: number }
  | { type: 'ADD_CHIP'; amount: number }
  | { type: 'CLEAR_BET' }
  | { type: 'REBET' }
  | { type: 'DEAL' }
  | { type: 'TAKE_INSURANCE' }
  | { type: 'DECLINE_INSURANCE' }
  | { type: 'PLAYER_ACTION'; action: PlayerAction }
  | { type: 'NEW_ROUND' }
  | { type: 'SET_RULES'; rules: RulesConfig }
  | { type: 'TOP_UP_BANKROLL'; amount: number };

let handIdCounter = 1;
function nextHandId(): string {
  return `hand_${handIdCounter++}`;
}

export function createInitialTableState(
  rules: RulesConfig,
  bankroll = 1000,
  shoe?: ShoeState,
  rng: () => number = Math.random
): TableState {
  const initialBet = bankroll >= DEFAULT_BET ? DEFAULT_BET : bankroll >= MIN_BET ? MIN_BET : 0;
  return {
    phase: 'BETTING',
    rules: { ...rules },
    shoe: shoe ?? createShoe(rules.decks, rules.penetration, rng),
    bankroll,
    currentBet: initialBet,
    lastBet: initialBet || DEFAULT_BET,
    dealerCards: [],
    dealerHoleRevealed: false,
    playerHands: [],
    activeHandIndex: 0,
    insuranceBet: 0,
    insuranceOffered: false,
    insuranceWon: null,
    roundNumber: 0,
    justReshuffled: false,
    lastRoundNet: 0,
  };
}

export function getLegalActions(state: TableState): PlayerAction[] {
  if (state.phase !== 'PLAYER_TURN') return [];
  const hand = state.playerHands[state.activeHandIndex];
  if (!hand || hand.isStood || hand.isSurrendered) return [];

  const ev = evaluateHand(hand.cards, hand.isFromSplit);
  if (ev.isBust) return [];

  const actions: PlayerAction[] = [];

  if (!hand.isSplitAce && ev.total < 21) {
    actions.push('HIT');
  }
  actions.push('STAND');

  const canDouble =
    hand.cards.length === 2 &&
    !hand.isSplitAce &&
    state.bankroll >= hand.bet &&
    (!hand.isFromSplit || state.rules.doubleAfterSplit);
  if (canDouble) {
    actions.push('DOUBLE');
  }

  const canSplit =
    hand.cards.length === 2 &&
    ev.isPair &&
    state.playerHands.length < state.rules.maxSplitHands &&
    state.bankroll >= hand.bet &&
    (!hand.isSplitAce || state.rules.resplitAces);
  if (canSplit) {
    actions.push('SPLIT');
  }

  const canSurrender =
    state.rules.lateSurrender &&
    state.playerHands.length === 1 &&
    hand.cards.length === 2 &&
    !hand.isFromSplit;
  if (canSurrender) {
    actions.push('SURRENDER');
  }

  return actions;
}

function isHandFinished(hand: PlayerHand, state: TableState): boolean {
  if (hand.isStood || hand.isSurrendered) return true;
  const ev = evaluateHand(hand.cards, hand.isFromSplit);
  if (ev.isBust || ev.total === 21) return true;
  if (hand.isSplitAce) {
    // Only unfinished if RSA is allowed and hand is a pair of Aces with room to split and bankroll
    const canResplit =
      state.rules.resplitAces &&
      ev.isPair &&
      ev.pairValue === 'A' &&
      state.playerHands.length < state.rules.maxSplitHands &&
      state.bankroll >= hand.bet;
    return !canResplit;
  }
  return false;
}

function resolveDealerAndSettle(state: TableState): TableState {
  let shoe = state.shoe;
  let dealerCards = [...state.dealerCards];
  let dealerHoleRevealed = state.dealerHoleRevealed;

  // Reveal hole card in running count if still hidden
  if (!dealerHoleRevealed && dealerCards.length >= 2) {
    shoe = revealCardInCount(shoe, dealerCards[1]);
    dealerHoleRevealed = true;
  }

  // Check if any hand still needs to be compared against the dealer
  const anyLiveHand = state.playerHands.some((h) => {
    if (h.isSurrendered) return false;
    const ev = evaluateHand(h.cards, h.isFromSplit);
    return !ev.isBust && !ev.isBlackjack;
  });

  if (anyLiveHand) {
    while (true) {
      const dealerEv = evaluateHand(dealerCards, false);
      const shouldHit =
        dealerEv.total < 17 ||
        (state.rules.dealerHitsSoft17 && dealerEv.total === 17 && dealerEv.isSoft);
      if (!shouldHit) break;
      const drawn = drawCard(shoe, true);
      shoe = drawn.shoe;
      dealerCards = [...dealerCards, drawn.card];
    }
  }

  const dealerEv = evaluateHand(dealerCards, false);
  let bankroll = state.bankroll;
  let totalWagered = state.insuranceBet;
  let totalReturned = state.insuranceWon ? state.insuranceBet * 3 : 0;

  const settledHands: PlayerHand[] = state.playerHands.map((hand) => {
    totalWagered += hand.bet;

    if (hand.isSurrendered) {
      const payout = hand.bet * 0.5;
      totalReturned += payout;
      return { ...hand, outcome: 'surrender', payout };
    }

    const ev = evaluateHand(hand.cards, hand.isFromSplit);
    if (ev.isBust) {
      return { ...hand, outcome: 'loss', payout: 0 };
    }

    if (ev.isBlackjack) {
      if (dealerEv.isBlackjack) {
        bankroll += hand.bet;
        totalReturned += hand.bet;
        return { ...hand, outcome: 'push', payout: hand.bet };
      }
      const multiplier = state.rules.blackjackPayout === '3:2' ? 2.5 : 2.2;
      const payout = Math.round(hand.bet * multiplier * 100) / 100;
      bankroll += payout;
      totalReturned += payout;
      return { ...hand, outcome: 'blackjack', payout };
    }

    if (dealerEv.isBlackjack) {
      return { ...hand, outcome: 'loss', payout: 0 };
    }

    if (dealerEv.isBust || ev.total > dealerEv.total) {
      const payout = hand.bet * 2;
      bankroll += payout;
      totalReturned += payout;
      return { ...hand, outcome: 'win', payout };
    }

    if (ev.total === dealerEv.total) {
      bankroll += hand.bet;
      totalReturned += hand.bet;
      return { ...hand, outcome: 'push', payout: hand.bet };
    }

    return { ...hand, outcome: 'loss', payout: 0 };
  });

  const lastRoundNet = Math.round((totalReturned - totalWagered) * 100) / 100;

  return {
    ...state,
    phase: 'SETTLEMENT',
    shoe,
    dealerCards,
    dealerHoleRevealed,
    bankroll: Math.round(bankroll * 100) / 100,
    playerHands: settledHands,
    roundNumber: state.roundNumber + 1,
    lastRoundNet,
  };
}

function advanceTurnOrSettle(state: TableState): TableState {
  for (let i = state.activeHandIndex; i < state.playerHands.length; i++) {
    if (!isHandFinished(state.playerHands[i], state)) {
      return {
        ...state,
        phase: 'PLAYER_TURN',
        activeHandIndex: i,
      };
    }
  }
  return resolveDealerAndSettle(state);
}

function runDealerPeek(state: TableState): TableState {
  const dealerEv = evaluateHand(state.dealerCards, false);
  const playerEv = evaluateHand(state.playerHands[0].cards, false);

  // Resolve insurance payout immediately if an insurance bet was placed
  let bankroll = state.bankroll;
  let insuranceWon = state.insuranceWon;
  if (state.insuranceBet > 0) {
    if (dealerEv.isBlackjack) {
      bankroll += state.insuranceBet * 3; // original insurance bet + 2:1 win
      insuranceWon = true;
    } else {
      insuranceWon = false;
    }
  }

  const updated: TableState = {
    ...state,
    bankroll: Math.round(bankroll * 100) / 100,
    insuranceWon,
  };

  // American peek: if dealer OR player has natural blackjack, settle immediately
  if (dealerEv.isBlackjack || playerEv.isBlackjack) {
    return resolveDealerAndSettle(updated);
  }

  return {
    ...updated,
    phase: 'PLAYER_TURN',
    activeHandIndex: 0,
  };
}

export function transitionTable(
  state: TableState,
  command: TableCommand,
  rng: () => number = Math.random
): TableState {
  switch (command.type) {
    case 'SET_RULES': {
      const nextRules = { ...command.rules };
      const freshShoe = createShoe(nextRules.decks, nextRules.penetration, rng);
      return {
        ...createInitialTableState(nextRules, state.bankroll, freshShoe, rng),
        currentBet: Math.min(state.currentBet || DEFAULT_BET, state.bankroll),
        lastBet: state.lastBet,
      };
    }

    case 'TOP_UP_BANKROLL': {
      const nextBankroll = Math.round((state.bankroll + Math.max(0, command.amount)) * 100) / 100;
      return {
        ...state,
        bankroll: nextBankroll,
        currentBet:
          state.phase === 'BETTING' && state.currentBet < MIN_BET && nextBankroll >= DEFAULT_BET
            ? DEFAULT_BET
            : state.currentBet,
      };
    }

    case 'SET_BET': {
      if (state.phase !== 'BETTING') return state;
      const clamped = Math.max(0, Math.min(state.bankroll, Math.floor(command.amount)));
      return { ...state, currentBet: clamped };
    }

    case 'ADD_CHIP': {
      if (state.phase !== 'BETTING') return state;
      const next = Math.min(state.bankroll, state.currentBet + command.amount);
      return { ...state, currentBet: next };
    }

    case 'CLEAR_BET': {
      if (state.phase !== 'BETTING') return state;
      return { ...state, currentBet: 0 };
    }

    case 'REBET': {
      if (state.phase !== 'BETTING') return state;
      const target = Math.min(state.bankroll, state.lastBet || DEFAULT_BET);
      return { ...state, currentBet: target };
    }

    case 'DEAL': {
      if (state.phase !== 'BETTING') return state;
      if (state.currentBet < MIN_BET || state.currentBet > state.bankroll) return state;

      let shoe = state.shoe;
      let justReshuffled = false;
      let roundNumber = state.roundNumber;

      if (shoe.needsReshuffle || shoe.cards.length < 20) {
        shoe = createShoe(state.rules.decks, state.rules.penetration, rng);
        justReshuffled = true;
        roundNumber = 0;
      }

      const bet = state.currentBet;
      const bankroll = Math.round((state.bankroll - bet) * 100) / 100;

      // Deal order: P1 (up), D1 (up), P2 (up), D2 (hole card — face-down, NOT counted yet)
      const p1 = drawCard(shoe, true);
      const d1 = drawCard(p1.shoe, true);
      const p2 = drawCard(d1.shoe, true);
      const d2 = drawCard(p2.shoe, false);

      const playerHand: PlayerHand = {
        id: nextHandId(),
        cards: [p1.card, p2.card],
        bet,
        isFromSplit: false,
        isSplitAce: false,
        isDoubled: false,
        isSurrendered: false,
        isStood: false,
      };

      const dealtState: TableState = {
        ...state,
        shoe: d2.shoe,
        bankroll,
        lastBet: bet,
        dealerCards: [d1.card, d2.card],
        dealerHoleRevealed: false,
        playerHands: [playerHand],
        activeHandIndex: 0,
        insuranceBet: 0,
        insuranceOffered: false,
        insuranceWon: null,
        roundNumber,
        justReshuffled,
        lastRoundNet: 0,
      };

      // Offer insurance if dealer shows Ace and player can afford half-bet insurance
      if (d1.card.rank === 'A' && bankroll >= bet / 2) {
        return {
          ...dealtState,
          phase: 'INSURANCE',
          insuranceOffered: true,
        };
      }

      return runDealerPeek(dealtState);
    }

    case 'TAKE_INSURANCE': {
      if (state.phase !== 'INSURANCE') return state;
      const insBet = Math.round((state.playerHands[0].bet / 2) * 100) / 100;
      if (state.bankroll < insBet) return state;
      return runDealerPeek({
        ...state,
        bankroll: Math.round((state.bankroll - insBet) * 100) / 100,
        insuranceBet: insBet,
      });
    }

    case 'DECLINE_INSURANCE': {
      if (state.phase !== 'INSURANCE') return state;
      return runDealerPeek({
        ...state,
        insuranceBet: 0,
        insuranceWon: null,
      });
    }

    case 'PLAYER_ACTION': {
      if (state.phase !== 'PLAYER_TURN') return state;
      const legal = getLegalActions(state);
      if (!legal.includes(command.action)) return state;

      const idx = state.activeHandIndex;
      const hand = state.playerHands[idx];

      switch (command.action) {
        case 'HIT': {
          const drawn = drawCard(state.shoe, true);
          const nextCards: Card[] = [...hand.cards, drawn.card];
          const ev = evaluateHand(nextCards, hand.isFromSplit);
          const updatedHand: PlayerHand = {
            ...hand,
            cards: nextCards,
            isStood: ev.total === 21,
          };
          const hands = state.playerHands.map((h, i) => (i === idx ? updatedHand : h));
          return advanceTurnOrSettle({ ...state, shoe: drawn.shoe, playerHands: hands });
        }

        case 'STAND': {
          const updatedHand: PlayerHand = { ...hand, isStood: true };
          const hands = state.playerHands.map((h, i) => (i === idx ? updatedHand : h));
          return advanceTurnOrSettle({ ...state, playerHands: hands });
        }

        case 'DOUBLE': {
          const drawn = drawCard(state.shoe, true);
          const updatedHand: PlayerHand = {
            ...hand,
            cards: [...hand.cards, drawn.card],
            bet: hand.bet * 2,
            isDoubled: true,
            isStood: true,
          };
          const hands = state.playerHands.map((h, i) => (i === idx ? updatedHand : h));
          return advanceTurnOrSettle({
            ...state,
            shoe: drawn.shoe,
            bankroll: Math.round((state.bankroll - hand.bet) * 100) / 100,
            playerHands: hands,
          });
        }

        case 'SPLIT': {
          const isAceSplit = hand.cards[0].rank === 'A';
          const draw1 = drawCard(state.shoe, true);
          const draw2 = drawCard(draw1.shoe, true);

          const hand1: PlayerHand = {
            id: hand.id,
            cards: [hand.cards[0], draw1.card],
            bet: hand.bet,
            isFromSplit: true,
            isSplitAce: isAceSplit,
            isDoubled: false,
            isSurrendered: false,
            isStood: false,
          };

          const hand2: PlayerHand = {
            id: nextHandId(),
            cards: [hand.cards[1], draw2.card],
            bet: hand.bet,
            isFromSplit: true,
            isSplitAce: isAceSplit,
            isDoubled: false,
            isSurrendered: false,
            isStood: false,
          };

          const hands = [
            ...state.playerHands.slice(0, idx),
            hand1,
            hand2,
            ...state.playerHands.slice(idx + 1),
          ];

          const nextState: TableState = {
            ...state,
            shoe: draw2.shoe,
            bankroll: Math.round((state.bankroll - hand.bet) * 100) / 100,
            playerHands: hands,
          };

          return advanceTurnOrSettle(nextState);
        }

        case 'SURRENDER': {
          const refund = Math.round(hand.bet * 0.5 * 100) / 100;
          const updatedHand: PlayerHand = {
            ...hand,
            isSurrendered: true,
            isStood: true,
          };
          const hands = state.playerHands.map((h, i) => (i === idx ? updatedHand : h));
          return resolveDealerAndSettle({
            ...state,
            bankroll: Math.round((state.bankroll + refund) * 100) / 100,
            playerHands: hands,
          });
        }
      }
      return state;
    }

    case 'NEW_ROUND': {
      if (state.phase !== 'SETTLEMENT') return state;
      const nextBet =
        state.bankroll >= state.lastBet
          ? state.lastBet
          : state.bankroll >= MIN_BET
            ? Math.floor(state.bankroll / 5) * 5 || MIN_BET
            : 0;
      return {
        ...state,
        phase: 'BETTING',
        currentBet: nextBet,
        dealerCards: [],
        dealerHoleRevealed: false,
        playerHands: [],
        activeHandIndex: 0,
        insuranceBet: 0,
        insuranceOffered: false,
        insuranceWon: null,
        justReshuffled: false,
      };
    }
  }
}

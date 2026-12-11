# Blackjack Trainer — Technical Specification (v1)

**Status:** Approved  
**Date:** 2026-12-10  
**References:** [requirements.md](./requirements.md) · [design.md](./design.md)

---

## 1. Core Data Types (`src/engine/types.ts`)

### 1.1 Cards & Hands
```ts
export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';
export type UpcardKey = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'A';

export interface Card {
  rank: Rank;
  suit: Suit;
}

export interface HandEvaluation {
  total: number;            // Best total <= 21, or lowest total if busted
  isSoft: boolean;          // True if an Ace is actively counted as 11
  isBlackjack: boolean;     // Natural 2-card 21 (false on split hands)
  isBust: boolean;          // total > 21
  isPair: boolean;          // Exactly 2 cards with identical rank value (10/J/Q/K count as 10-pair)
  pairValue: UpcardKey | null;
}

export type HandOutcome =
  | 'blackjack'
  | 'win'
  | 'loss'
  | 'push'
  | 'surrender';

export interface PlayerHand {
  id: string;
  cards: Card[];
  bet: number;
  isFromSplit: boolean;
  isSplitAce: boolean;      // True if created by splitting Aces (1-card limit unless RSA re-split)
  isDoubled: boolean;
  isSurrendered: boolean;
  isStood: boolean;
  outcome?: HandOutcome;
  payout?: number;          // Total returned to bankroll (e.g., 2*bet on win, 2.5*bet on 3:2 BJ, bet on push, 0.5*bet on surrender)
}
```

### 1.2 Vegas Rules Configuration (`src/engine/rules.ts`)
```ts
export type DeckCount = 1 | 2 | 6 | 8;
export type BlackjackPayout = '3:2' | '6:5';
export type TrueCountMethod = 'floor' | 'truncate';
export type RulePresetId = 'vegas_strip_6d' | 'vegas_s17_6d' | 'vegas_double_deck' | 'custom';

export interface RulesConfig {
  presetId: RulePresetId;
  decks: DeckCount;
  dealerHitsSoft17: boolean;      // true = H17, false = S17
  blackjackPayout: BlackjackPayout;
  doubleAfterSplit: boolean;      // DAS
  lateSurrender: boolean;         // LS
  resplitAces: boolean;           // RSA
  maxSplitHands: number;          // Default: 4
  penetration: number;            // 0.50 to 0.85 (fraction of shoe dealt before cut card)
  trueCountMethod: TrueCountMethod; // Default: 'floor'
}
```

#### Built-in Presets
| Preset ID | Label | Decks | S17/H17 | Payout | DAS | LS | RSA | Penetration |
|---|---|---|---|---|---|---|---|---|
| `vegas_strip_6d` *(default)* | Vegas Strip (6-Deck) | `6` | `H17` | `3:2` | On | On | Off | `75%` |
| `vegas_s17_6d` | Vegas S17 (6-Deck) | `6` | `S17` | `3:2` | On | On | Off | `75%` |
| `vegas_double_deck` | Vegas Double Deck | `2` | `H17` | `3:2` | On | Off | Off | `65%` |

---

## 2. Shoe & Hi-Lo Counting Specification (`src/engine/shoe.ts`)

### 2.1 Shoe Model
```ts
export interface ShoeState {
  cards: Card[];            // Remaining undealt cards (index 0 = next card to draw)
  totalCards: number;       // decks * 52
  dealtCount: number;       // Number of cards dealt so far (includes dealer hole card once dealt)
  cutCardAt: number;        // Math.floor(totalCards * penetration)
  runningCount: number;     // Running count of ALL face-up (visible) cards since shuffle
  needsReshuffle: boolean;  // true once dealtCount >= cutCardAt (triggered between rounds)
}
```

### 2.2 Card Visibility & Running Count Integrity
- **Critical Casino Accuracy Rule:** When the dealer's hole card is dealt **face-down**, it is **NOT** added to `runningCount` until it is revealed (on dealer blackjack peek or at the start of `DEALER_TURN`).
- **Hi-Lo Tag Values:**
  - `2, 3, 4, 5, 6` → `+1`
  - `7, 8, 9` → `0`
  - `10, J, Q, K, A` → `-1`
- **Shuffle:** Unbiased Fisher-Yates shuffle. Supports an optional deterministic PRNG seed for unit tests.

### 2.3 Deck Estimation & True Count Formula
```ts
// Remaining undealt cards + dealer hole card if still unseen, divided by 52
// Rounded to nearest 0.5 deck, clamped to a minimum of 0.5 deck:
export function estimateDecksRemaining(unseenCards: number): number {
  const exactDecks = unseenCards / 52;
  return Math.max(0.5, Math.round(exactDecks * 2) / 2);
}

export function calculateTrueCount(
  runningCount: number,
  decksRemaining: number,
  method: TrueCountMethod = 'floor'
): number {
  const raw = runningCount / decksRemaining;
  if (method === 'truncate') {
    return raw < 0 ? Math.ceil(raw) : Math.floor(raw);
  }
  return Math.floor(raw);
}
```
- Note: Normalize `-0` to `0` (`result === 0 ? 0 : result`).

---

## 3. Table State Machine Specification (`src/engine/table.ts`)

### 3.1 Phases & State
```ts
export type TablePhase =
  | 'BETTING'
  | 'INSURANCE'
  | 'PLAYER_TURN'
  | 'DEALER_TURN'
  | 'SETTLEMENT';

export type PlayerAction = 'HIT' | 'STAND' | 'DOUBLE' | 'SPLIT' | 'SURRENDER';

export interface TableState {
  phase: TablePhase;
  rules: RulesConfig;
  shoe: ShoeState;
  bankroll: number;
  currentBet: number;       // Bet staged during BETTING (default $25; min $5)
  lastBet: number;          // Used for 1-tap Rebet
  dealerCards: Card[];
  dealerHoleRevealed: boolean;
  playerHands: PlayerHand[];
  activeHandIndex: number;
  insuranceBet: number;     // Up to 0.5 * initial bet when dealer shows Ace
  insuranceOffered: boolean;
  roundNumber: number;      // Rounds completed since shoe shuffle
  justReshuffled: boolean;  // Banner flag cleared on next deal
  lastRoundNet: number;     // Net profit/loss from completed round
}
```

### 3.2 Legal Actions Rules (`getLegalActions(state)`)
During `PLAYER_TURN` for `hand = playerHands[activeHandIndex]`:
- `HIT`: Always legal if `!hand.isStood && !eval.isBust && eval.total < 21 && !hand.isSplitAce`.
- `STAND`: Always legal if `!hand.isStood && !eval.isBust`.
- `DOUBLE`: Legal iff `hand.cards.length === 2` AND `bankroll >= hand.bet` AND `(!hand.isFromSplit || rules.doubleAfterSplit)` AND `!hand.isSplitAce`.
- `SPLIT`: Legal iff `hand.cards.length === 2` AND `eval.isPair` AND `playerHands.length < rules.maxSplitHands` AND `bankroll >= hand.bet` AND `(!hand.isSplitAce || rules.resplitAces)`.
- `SURRENDER`: Legal iff `rules.lateSurrender` AND `playerHands.length === 1` AND `hand.cards.length === 2` AND `!hand.isFromSplit`.

### 3.3 Deterministic Transition Rules
1. **`PLACE_BET(amount)` / `CLEAR_BET` / `REBET`:** Valid only in `BETTING`. Adjusts `currentBet` within `[0, bankroll]`.
2. **`DEAL`:**
   - Requires `BETTING`, `currentBet >= 5`, `currentBet <= bankroll`.
   - If `shoe.needsReshuffle` is true, reshuffle fresh shoe and set `justReshuffled = true`, `roundNumber = 0`.
   - Deduct `currentBet` from `bankroll`. Deal order: `Player[0] (up)`, `Dealer[0] (up)`, `Player[1] (up)`, `Dealer[1] (down)`.
   - Count the 3 face-up cards in `shoe.runningCount` (NOT `Dealer[1]`).
   - **If `Dealer[0].rank === 'A'` and `bankroll >= currentBet / 2`:** enter `INSURANCE` phase (offer insurance; Coach Mode advises declining).
   - **Otherwise:** immediately run **Dealer Peek**:
     - If Dealer has natural 21 (`Dealer[0]` + `Dealer[1]` = 21): reveal hole card (update RC), resolve round immediately in `SETTLEMENT` (player natural BJ pushes; non-BJ loses).
     - Else if Player has natural 21: reveal hole card (update RC), pay `3:2` (`bet * 2.5`) or `6:5` (`bet * 2.2`), enter `SETTLEMENT`.
     - Else: enter `PLAYER_TURN` at `activeHandIndex = 0`.
3. **`TAKE_INSURANCE` / `DECLINE_INSURANCE`:**
   - Valid in `INSURANCE`. If taken, deduct `currentBet / 2` into `insuranceBet`.
   - Run **Dealer Peek**:
     - If Dealer has natural 21: reveal hole card, pay insurance `2:1` (returns `insuranceBet * 3` to bankroll), settle main hand, enter `SETTLEMENT`.
     - Else: `insuranceBet` is lost; if Player has natural 21, settle immediately; else enter `PLAYER_TURN`.
4. **`HIT`:** Draw 1 face-up card (update RC). If `total >= 21` (21 or bust), mark hand finished and advance to next hand (or `DEALER_TURN`).
5. **`STAND`:** Mark hand `isStood = true`, advance to next hand (or `DEALER_TURN`).
6. **`DOUBLE`:** Deduct `hand.bet` from `bankroll`, double `hand.bet`, set `isDoubled = true`, draw exactly 1 face-up card (update RC), mark `isStood = true`, advance.
7. **`SPLIT`:**
   - Deduct `hand.bet` from `bankroll`.
   - Split `[cardA, cardB]` into two hands (`isFromSplit = true`, `isSplitAce = (cardA.rank === 'A')`).
   - Draw 1 face-up card to Hand 1, then 1 face-up card to Hand 2 (update RC for both).
   - **Split Aces rule:** If `isSplitAce`:
     - If `rules.resplitAces` is ON and a split hand receives another Ace (and `playerHands.length < maxSplitHands`), player stays on that hand with only `SPLIT` or `STAND` legal.
     - Otherwise, split Ace hands automatically stand (1 card only; 21 after split counts as regular 21 paying 1:1, not natural BJ).
   - If all hands are already finished (e.g., split Aces without RSA), proceed directly to `DEALER_TURN`.
8. **`SURRENDER`:** Mark `isSurrendered = true`, return `hand.bet * 0.5` to `bankroll`, reveal dealer hole card (update RC), enter `SETTLEMENT`.
9. **`DEALER_TURN` (auto-resolved synchronously or with brief UI reveal animation):**
   - Reveal `dealerCards[1]` and add its Hi-Lo value to `shoe.runningCount`.
   - If *all* player hands busted or surrendered, dealer draws **0** additional cards → go directly to `SETTLEMENT`.
   - Otherwise, dealer draws face-up cards (updating RC) while:
     - `dealerEval.total < 17`, OR
     - `rules.dealerHitsSoft17 && dealerEval.total === 17 && dealerEval.isSoft`.
   - Settle each non-surrendered player hand vs. dealer final total:
     - Player bust → `loss` (payout `0`)
     - Dealer bust or `playerTotal > dealerTotal` → `win` (payout `2 * bet`)
     - `playerTotal === dealerTotal` → `push` (payout `bet`)
     - `playerTotal < dealerTotal` → `loss` (payout `0`)
   - Increment `roundNumber`. Enter `SETTLEMENT`.
10. **`NEW_ROUND`:** Reset table hands/flags, set `phase = 'BETTING'`, preserve `currentBet = Math.min(lastBet, bankroll)` (defaulting to `25` if bankroll allows).

---

## 4. Basic Strategy Specification (`src/engine/strategy.ts`)

### 4.1 Action Codes & Fallback Resolution
| Code | Meaning | Resolution Order against `legalActions` |
|---|---|---|
| `H` | Hit | `HIT` |
| `S` | Stand | `STAND` |
| `P` | Split | `SPLIT` → *(if illegal, evaluate hand as Hard/Soft total)* |
| `Ph` | Split if DAS, else Hit | If `rules.doubleAfterSplit && legal(SPLIT)` → `SPLIT`, else `HIT` |
| `Dh` | Double if allowed, else Hit | `DOUBLE` → `HIT` |
| `Ds` | Double if allowed, else Stand | `DOUBLE` → `STAND` |
| `Rh` | Surrender if allowed, else Hit | `SURRENDER` → `HIT` |
| `Rs` | Surrender if allowed, else Stand | `SURRENDER` → `STAND` |
| `Rp` | Surrender if allowed, else Split | `SURRENDER` → `SPLIT` → *(if split illegal, Hard 16 lookup)* |

### 4.2 Base Matrix (4–8 Decks, S17, DAS, Late Surrender)
Columns: Dealer upcard `2, 3, 4, 5, 6, 7, 8, 9, 10, A`

#### Hard Totals
| Hand | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | A |
|---|---|---|---|---|---|---|---|---|---|---|
| `5–8` | H | H | H | H | H | H | H | H | H | H |
| `9` | H | Dh | Dh | Dh | Dh | H | H | H | H | H |
| `10` | Dh | Dh | Dh | Dh | Dh | Dh | Dh | Dh | H | H |
| `11` | Dh | Dh | Dh | Dh | Dh | Dh | Dh | Dh | Dh | H |
| `12` | H | H | S | S | S | H | H | H | H | H |
| `13` | S | S | S | S | S | H | H | H | H | H |
| `14` | S | S | S | S | S | H | H | H | H | H |
| `15` | S | S | S | S | S | H | H | H | Rh | H |
| `16` | S | S | S | S | S | H | H | Rh | Rh | Rh |
| `17–21` | S | S | S | S | S | S | S | S | S | S |

#### Soft Totals (`A,2`–`A,9`)
| Hand | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | A |
|---|---|---|---|---|---|---|---|---|---|---|
| `A,2` (S13) | H | H | H | Dh | Dh | H | H | H | H | H |
| `A,3` (S14) | H | H | H | Dh | Dh | H | H | H | H | H |
| `A,4` (S15) | H | H | Dh | Dh | Dh | H | H | H | H | H |
| `A,5` (S16) | H | H | Dh | Dh | Dh | H | H | H | H | H |
| `A,6` (S17) | H | Dh | Dh | Dh | Dh | H | H | H | H | H |
| `A,7` (S18) | S | Ds | Ds | Ds | Ds | S | S | H | H | H |
| `A,8` (S19) | S | S | S | S | S | S | S | S | S | S |
| `A,9` (S20) | S | S | S | S | S | S | S | S | S | S |

#### Pairs (`2,2`–`A,A`)
| Hand | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | A |
|---|---|---|---|---|---|---|---|---|---|---|
| `2,2` | Ph | Ph | P | P | P | P | H | H | H | H |
| `3,3` | Ph | Ph | P | P | P | P | H | H | H | H |
| `4,4` | H | H | H | Ph | Ph | H | H | H | H | H |
| `5,5` | Dh | Dh | Dh | Dh | Dh | Dh | Dh | Dh | H | H |
| `6,6` | Ph | P | P | P | P | H | H | H | H | H |
| `7,7` | P | P | P | P | P | P | H | H | H | H |
| `8,8` | P | P | P | P | P | P | P | P | P | P |
| `9,9` | P | P | P | P | P | S | P | P | S | S |
| `T,T` | S | S | S | S | S | S | S | S | S | S |
| `A,A` | P | P | P | P | P | P | P | P | P | P |

### 4.3 Rule-Delta Overlays (Applied in Order)
1. **If `rules.dealerHitsSoft17 === true` (H17):**
   - `Hard 11 vs A` → `Dh`
   - `Hard 15 vs A` → `Rh`
   - `Hard 17 vs A` → `Rs`
   - `Soft 18 (A,7) vs 2` → `Ds`
   - `Soft 19 (A,8) vs 6` → `Ds`
   - `Pair 8,8 vs A` → `Rp`
2. **If `rules.decks === 2` (Double Deck):**
   - `Hard 9 vs 2` → `Dh`
   - `Hard 11 vs A` → `Dh` *(for both S17 & H17)*
   - `Pair 6,6 vs 2` → `P` *(split even without DAS)*
   - If `!rules.dealerHitsSoft17` (2D S17): `Soft 18 (A,7) vs A` → `S`
3. **If `rules.decks === 1` (Single Deck):**
   - Includes all 2-Deck overlays above, plus:
   - `Hard 8 vs 5, 6` → `Dh`
   - `Soft 13 (A,2) vs 4` → `Dh`
   - `Soft 14 (A,3) vs 4` → `Dh`
   - `Soft 17 (A,6) vs 2` → `Dh`
   - `Soft 19 (A,8) vs 6` → `Ds` *(for both S17 & H17)*
   - `Pair 2,2 vs 3` → `P` *(even without DAS)*
   - `Pair 4,4 vs 4` → `Ph`
   - `Pair 6,6 vs 7` → `Ph`
   - `Pair 7,7 vs 8` → `Ph`
4. **Insurance Advice:**
   - Basic Strategy ALWAYS recommends **`DECLINE_INSURANCE`** with explanation: *"Insurance pays 2:1, but fewer than 1/3 of unseen cards are 10-values (~30.8%), giving the house a ~7.4% edge on this side bet."*

### 4.4 Canonical Matchup Keys & Explanations
- Format: `"{category}{value}_vs_{upcard}"`, e.g., `"H16_vs_10"`, `"S18_vs_9"`, `"P8_vs_A"`, `"INSURANCE"`.
- Every category + situation resolves a concise, plain-English **Why** string (grouped by logical family—e.g. *stiff hand vs dealer bust card*, *soft doubling against weak dealer*, *splitting 8s to escape hard 16*, *standing on 12 vs 4–6*, etc.) so the player builds intuition rather than rote memorization.

---

## 5. Drill Specifications

### 5.1 Basic Strategy Drill (`Strategy → Drill`)
- **Filters:** `All`, `Hard`, `Soft`, `Pairs`, `Weak Spots`.
- **Hand Generation:**
  - `All`: Weighted realistic mix (45% Hard 8–17, 25% Soft 13–19, 30% Pairs 2–A) to avoid wasting reps on trivial Hard 20s or Hard 5s while still keeping genuine decisions high-value.
  - `Hard` / `Soft` / `Pairs`: Draws hands from the chosen category (Hard focuses on totals `8–17`; Soft `A,2–A,8`; Pairs `2,2–A,A`).
  - `Weak Spots`: Samples from matchups with `missed > 0`, weighted by miss rate (`(missed + 1) / (correct + missed + 1)`). If no mistakes exist yet, falls back to commonly missed Vegas spots (`S18`, `H12 vs 2/3`, `H16 vs 9/10/A`, `P9 vs 7/8/9`, `P4 vs 5/6`, `H9 vs 3`).
- **Feedback:** Instant green/red badge, exact optimal action, plain-English explanation, running streak counter, and 1-tap / `Space` advance.

### 5.2 Card Counting Drills (`Counting`)
1. **Speed Count Drill:**
   - Config: Cards per flash (`1`, `2`, `3`), Mode (`Manual Tap` or `Auto-Pace` from `0.6s` to `3.0s`), Steps before quiz (`5`, `10`, `15`, `20`), Optional *"Show Pair-Cancel Hint"* toggle (highlights cancelling pairs like `4 + K = 0` when learning).
   - Flow: Deals N steps from a fresh shoe → prompts user for Running Count → grades exact match vs. off-by-N, displays per-step card breakdown and cards/sec speed.
2. **52-Card Deck Countdown:**
   - Config: Cards per flip (`1`, `2`, `3`), Quiz mode (`Stop at 50 cards & ask RC` — prevents guessing `0` without counting! — or `Full 52-card finish`).
   - Timer starts on first flip and stops on submission. Saves completion time & accuracy; tracks personal best time on 100%-accurate runs.
3. **Deck Estimation & True Count Drill:**
   - Generates a realistic mid-shoe state for the active `rules.decks` (between 20% and 85% dealt) and a realistic Running Count (range `-12` to `+12`).
   - Renders the visual **Discard Tray** (showing dealt cards stacked proportionally against full shoe height with subtle reference guides).
   - Two-step input: (1) Pick **Decks Remaining** (`0.5` increments), (2) Enter **True Count**.
   - Feedback grades both independently and prints exact math:
     `Actual unseen: 132 cards (2.54 decks) → Nearest 0.5 = 2.5 decks | RC +6 ÷ 2.5 = +2.4 → floor = TC +2`.

---

## 6. Persistence Schema (`src/state/repository.ts`)

```ts
export interface MatchupStat {
  correct: number;
  missed: number;
  lastMissedAt?: number;
}

export interface MistakeSnapshot {
  timestamp: number;
  matchupKey: string;
  handLabel: string;        // e.g. "Soft 18 (A, 7)"
  dealerUpcard: UpcardKey;
  chosenAction: string;
  optimalAction: string;
  source: 'table' | 'drill';
}

export interface CountingDrillRecord {
  timestamp: number;
  drillType: 'speed' | 'countdown_52' | 'true_count';
  correct: boolean;
  durationMs: number;
  cardsSeen: number;
  errorDelta?: number;      // Math.abs(userAnswer - actualAnswer)
}

export interface UserProfile {
  schemaVersion: 1;
  rules: RulesConfig;
  bankroll: number;         // Default: 1000
  preferences: {
    coachMode: boolean;     // Default: true
    showCountHud: boolean;  // Default: false
    countCheckInterval: number; // 0 = off, or 5 / 10 hands
  };
  strategyStats: Record<string, MatchupStat>;   // Bounded <= ~350 keys
  recentMistakes: MistakeSnapshot[];            // Capped at 50 (FIFO)
  countingStats: {
    totalDrills: number;
    totalCorrect: number;
    bestCountdown52Ms: number | null;
    recentRuns: CountingDrillRecord[];          // Capped at 50 (FIFO)
  };
}
```
- **Storage key:** `blackjack_trainer_profile_v1`.
- **Import validation:** `importJson()` validates `schemaVersion`, numeric bounds, and required keys before overwriting state; rejects malformed JSON gracefully with an error message.

---

## 7. Acceptance & Test Plan (Vitest)

1. **`shoe.test.ts`:**
   - Full 52-card deck Hi-Lo sum === `0` across all deck counts (`1, 2, 6, 8`).
   - `estimateDecksRemaining` boundary cases (`26 cards -> 0.5`, `13 cards -> 0.5 min`, `130 cards -> 2.5`, `312 cards -> 6.0`).
   - `calculateTrueCount` floor vs truncate across positive, zero, and negative RCs (`-1 / 2 -> -1` floor vs `0` truncate; `+5 / 2 -> +2` both).
   - Cut card triggers `needsReshuffle` at exact penetration threshold.
2. **`hand.test.ts`:**
   - Soft/hard Ace conversion (multiple Aces: `A, A, 9 = Soft 21`; `A, A, 9, 5 = Hard 16`).
   - Natural blackjack vs split-hand 21 (`isBlackjack === false` after split).
   - `K, Q` recognized as `10`-pair for splitting.
3. **`strategy.test.ts` (Published Chart & Fallback Verification):**
   - Verifies **100% of Hard, Soft, and Pair cells** (all 300+ matchups) for **Vegas Strip 6D H17** (default), **Vegas S17 6D**, **Vegas Double Deck**, and **Single Deck** against published Wizard of Odds / Schlesinger tables.
   - Verifies DAS on vs. off (`2,2`, `3,3`, `4,4`, `6,6`).
   - Verifies Late Surrender on vs. off (`15 vs 10`, `15 vs A`, `16 vs 9/10/A`, `17 vs A`, `8,8 vs A`).
   - Verifies 3-card fallback (`Ds -> STAND`, `Dh -> HIT`, `Rh -> HIT`) and max-split fallback (`8,8` at 4 hands → Hard 16).
   - Verifies strict **anti-hallucination invariants**: `resolvedAction` is always in `legalActions`; never splits `5,5` or `10,10`; always splits `A,A`; always stands on Hard `18–21` & Soft `20`; always declines insurance; every returned `explanation` is non-empty and consistent with `resolvedAction`.
4. **`evVerification.test.ts` (Independent First-Principles Mathematical EV Cross-Check):**
   - Implements a **completely independent** recursive dynamic-programming EV solver in test code (`computeExactEVs(hand, dealerUpcard, rules)`) derived purely from card probabilities and dealer H17/S17 draw rules—with zero shared logic from `strategy.ts`.
   - Cross-checks **every Hard, Soft, and Pair cell** in `strategy.ts` against the EV solver's argmax across both `S17` and `H17` (with and without `DAS` and `Late Surrender`).
   - Any non-trivial EV discrepancy immediately fails the test suite, proving mathematically that no lookup cell contains a typo or hallucinated strategy. (The few known razor-close finite-deck boundary cells—e.g., `11 vs A` S17 or 2-deck `9 vs 2`—are asserted to have an infinite-deck EV gap `< 0.015` and explicitly pinned to published finite-deck math.)
5. **`table.test.ts`:**
   - Seeded-shoe end-to-end tests: 3:2 vs 6:5 payouts, dealer natural blackjack peek, insurance 2:1 win & loss, multi-way splits up to 4 hands, split Aces (1-card rule + RSA toggle), H17 vs S17 dealer draw, surrender 50% refund, hole card excluded from RC until revealed.
6. **`repository.test.ts`:**
   - Bounded ring buffer enforcement (caps at 50 entries even after 100 inserts).
   - Round-trip `exportJson` → `importJson` and invalid JSON rejection.
7. **Build & PWA Verification:**
   - `npm test` (100% pass across all 6 test suites), `npm run build` (zero TypeScript/Vite errors, valid PWA manifest & service worker generated).

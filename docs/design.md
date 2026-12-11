# Blackjack Trainer — Design Document (v1)

**Status:** Approved  
**Date:** 2026-12-10  
**References:** [requirements.md](./requirements.md)

---

## 1. System Architecture

The application is built as a **client-side, mobile-first Progressive Web App (PWA)** with a strict 3-layer separation so that all blackjack mathematics and game logic stay completely decoupled from the UI and storage.

```text
┌──────────────────────────────────────────────────────────┐
│  UI Layer (src/ui/)                                      │
│  React + Tailwind CSS + SVG/CSS Vector Cards             │
│  Views: Table | Strategy (Drill + Charts) | Counting |   │
│         Stats & Rules                                    │
└───────────────────────────┬──────────────────────────────┘
                            │ dispatches actions / reads state
┌───────────────────────────▼──────────────────────────────┐
│  Application State & Persistence (src/state/)            │
│  AppContext + Async ProgressRepository interface         │
│    ├── v1: LocalStorageRepository (bounded < 50 KB)      │
│    └── v2: ApiRepository (FastAPI / Postgres / etc.)     │
└───────────────────────────┬──────────────────────────────┘
                            │ pure function calls
┌───────────────────────────▼──────────────────────────────┐
│  Pure Blackjack Engine (src/engine/)                     │
│  Zero React/DOM dependencies — 100% unit-testable        │
│  shoe.ts | hand.ts | strategy.ts | table.ts | counting.ts│
└──────────────────────────────────────────────────────────┘
```

### Folder Structure

```text
src/
├── engine/                 # Pure TypeScript domain library (no UI imports)
│   ├── types.ts            # Core types: Card, Hand, RulesConfig, TableState, Advice
│   ├── rules.ts            # Vegas presets (Strip 6D H17, S17, Double Deck) + validation
│   ├── shoe.ts             # Multi-deck Fisher-Yates shuffle, cut card, Hi-Lo RC/TC math
│   ├── hand.ts             # Hard/soft scoring, BJ/bust checks, legal actions per rule set
│   ├── strategy.ts         # Rule-aware Basic Strategy tables + plain-English explanations
│   ├── table.ts            # Pure state machine reducer: transition(state, action) -> state
│   └── counting.ts         # Generators & graders for Speed Count, 52-Card, and TC drills
├── state/                  # Persistence & React state wiring
│   ├── repository.ts       # Async ProgressRepository interface + schema versioning
│   ├── localStorageRepo.ts # Bounded LocalStorageRepository + Export/Import JSON
│   └── AppContext.tsx      # App-wide store (rules, bankroll, stats, active table session)
└── ui/                     # Responsive mobile-first presentation layer
    ├── components/         # PlayingCard (SVG/CSS), DiscardTray, ChipRack, CoachModal
    ├── layout/             # AppShell (mobile bottom tabs / desktop top nav)
    ├── table/              # Full Table Simulation view
    ├── strategy/           # Focused Drill view + Interactive Strategy Charts view
    ├── counting/           # Speed Count, 52-Card Countdown, Deck/TC Estimation views
    └── stats/              # Accuracy dashboard, Most Missed Hands, Vegas Rules Settings
```

---

## 2. Tech Stack

| Layer | Technology | Rationale |
|---|---|---|
| Language | TypeScript (strict mode) | Compile-time safety for game state transitions and rule matrices. |
| Framework & Build | React + Vite | Fast local dev, hot reload, `--host` mode for instant local Wi-Fi phone testing. |
| Styling | Tailwind CSS | Responsive desktop + phone layout with clean utility styling. |
| Offline & Install | `vite-plugin-pwa` | Generates Web App Manifest + offline Service Worker for iOS/Android home-screen install. |
| Testing | Vitest | Fast unit tests covering every Basic Strategy cell, split/payout edge case, and Hi-Lo math. |

---

## 3. Core Domain Design (`src/engine/`)

### 3.1 Table State Machine (`table.ts`)
A blackjack round is modeled as a deterministic, pure state machine:

```text
BETTING ──(DEAL)──▶ CHECK_INSURANCE (if dealer upcard = A)
                       │
                       ├──(INSURANCE / DECLINE)──▶ DEALER_PEEK
                       │
BETTING ──(DEAL, no A)───────────────────────────▶ DEALER_PEEK
                                                      │
                    ┌──(Dealer has natural BJ)────────┴──(No dealer BJ)──┐
                    ▼                                                    ▼
               SETTLEMENT                                         PLAYER_TURN
                    ▲                                                    │
                    │                          (All hands stood/busted/  │
                    │                           doubled/surrendered)     │
                    └───────────── DEALER_TURN ◀─────────────────────────┘
```

- **Split Hand Handling:** Player holds `hands: PlayerHand[]` plus `activeHandIndex`. Splitting appends/inserts a hand, deals one card to each split hand, and advances `activeHandIndex` sequentially once each hand finishes. Split Aces receive 1 card only (unless `rsa` is enabled and another Ace is drawn, up to `maxHands = 4`).
- **Coach Mode Hook:** Before applying a player decision (`HIT`, `STAND`, `DOUBLE`, `SPLIT`, `SURRENDER`, `INSURANCE`), the UI queries `evaluateDecision(state, chosenAction)` from `strategy.ts`:
  - Records the decision outcome into stats (`correct` / `missed` for that matchup key).
  - If **Coach Mode is ON** and the move is suboptimal, the table **pauses** and displays the Coach modal with the optimal move, a plain-English *why*, and two choices: **"Try Again"** (reverts to let player pick the optimal move) or **"Play Anyway"** (executes the player's chosen move).
  - If **Coach Mode is OFF** (Casino Mode), the move executes immediately and the mistake is logged silently for post-session review.

### 3.2 Basic Strategy Engine (`strategy.ts`)
- Uses **predetermined, mathematically proven Total-Dependent Basic Strategy lookup tables** (Wizard of Odds / Schlesinger) rather than live per-shoe composition EV—ensuring `O(1)` instant feedback, 100% chart consistency for Vegas play, and cell-by-cell unit testability.
- Modeled as a **canonical base matrix** (4–8 Deck S17) plus explicit **rule-delta overlays** (`H17`, `2-Deck`, `1-Deck`) using standard conditional action codes (`H`, `S`, `P`, `Dh`, `Ds`, `Rh`, `Rs`, `Rp`, `Ph`) resolved dynamically against `legalActions` (e.g., 3-card Soft 18 vs 6 resolves `Ds → STAND`; pair at max 4 split hands falls through to Hard total).
- Pure function:
  `getOptimalPlay(hand, dealerUpcard, rules, legalActions, trueCount?) -> StrategyAdvice`
- Returns:
  - `chartCode`: Raw conditional code (`Dh`, `Ds`, `Rh`, `Rs`, `Rp`, `Ph`, `H`, `S`, `P`)
  - `resolvedAction`: Best *legal* action given current state (e.g., `Double if allowed, else Hit` on 3-card Soft 18; `Surrender if allowed, else Hit` on Hard 16 vs 10)
  - `matchupKey`: Canonical key like `"H16_vs_10"`, `"S18_vs_9"`, `"P8_vs_A"` (used for bounded stats tracking)
  - `explanation`: Concise, memorable rule-of-thumb explaining *why* (e.g., *"Dealer 9–A averages ~19+; standing on 18 loses long-term, and an Ace lets you hit safely without busting."*)
- **v2 Extension Point:** The optional `trueCount` parameter allows layering Illustrious 18 / Fab 4 index deviations in v2 right before the lookup without altering any callers.

### 3.3 Card Counting Mathematics (`shoe.ts`, `counting.ts`) — Literature-Verified
Verified against Don Schlesinger (*Blackjack Attack*), Stanford Wong (*Professional Blackjack*), and modern CVCX/QFIT simulation benchmarks:

1. **System — Hi-Lo (Balanced Level-1):**
   - Tags: `2–6 = +1`, `7–9 = 0`, `10–A = -1`.
   - Gold standard for human multi-deck shoe play: `0.97` Betting Correlation with minimal cognitive error rate under live casino speed.
2. **Deck Estimation — Half-Deck Resolution (`0.5` deck increments):**
   - Remaining decks estimated to nearest `0.5` deck (minimum `0.5` deck, e.g., `5.5, 5.0, ..., 1.0, 0.5`).
   - Captures **~99% of theoretical EV** (~5–6% better EV and lower variance/$N_0$ than full-deck estimation, especially critical in the final 2 decks), while avoiding the mental friction of quarter-deck math.
3. **True Count Integerization — Flooring (`Math.floor`) as Default:**
   - Formula: `TC = Math.floor(runningCount / estimatedDecksRemaining)`.
   - **Why Floor over Truncate:** On positive counts, Floor and Truncate are identical (`+1.8 → +1`), safely preventing premature overbetting. On negative counts, Truncate compresses `-0.9` through `+0.9` into a double-wide `0` bucket (reducing precision), whereas **Floor** keeps every True Count integer bucket an exact width of `1.0` (`-0.4 → -1`, `-1.4 → -2`) and aligns with modern CVCX / Illustrious 18 index charts for v2.
   - *(Optional setting: users can toggle `Floor` vs `Truncate` if desired, defaulting to `Floor`.)*
   - All counting drill feedback displays the exact intermediate calculation (e.g., `RC +5 ÷ 2.0 decks = +2.5 → floor = TC +2`).

---

## 4. Persistence & Future Backend Extensibility (`src/state/`)

### 4.1 Repository Boundary
All reads and writes flow through an async `ProgressRepository` interface:

```ts
export interface ProgressRepository {
  loadProfile(): Promise<UserProfile>;
  saveRules(rules: RulesConfig): Promise<void>;
  saveBankroll(bankroll: number): Promise<void>;
  recordStrategyDecision(key: string, correct: boolean, mistake?: MistakeSnapshot): Promise<void>;
  recordCountingResult(result: CountingDrillResult): Promise<void>;
  resetStats(): Promise<void>;
  exportJson(): Promise<string>;
  importJson(payload: string): Promise<UserProfile>;
}
```

- **v1 (`LocalStorageRepository`):** Implements `ProgressRepository` on top of versioned `localStorage` JSON (`schemaVersion: 1`). Persists permanently across browser sessions and offline use. Includes 1-click **Export / Import JSON** for manual laptop ↔ phone transfer.
- **v2 (`ApiRepository`):** Can swap in a Python/FastAPI + SQLite/Postgres backend (or keep `LocalStorageRepository` as an offline cache) by replacing this single adapter—zero changes required in `engine/` or `ui/`.

### 4.2 Strictly Bounded Storage Footprint (`O(1)`, < 50 KB Forever)
To guarantee browser storage never bloats regardless of play volume:
- **Strategy Stats Map:** Fixed maximum of ~350 canonical matchup keys (`Record<MatchupKey, { correct: number; missed: number; lastMissedAt?: number }>`). Size stays **~15–25 KB** even after 1,000,000 hands.
- **Recent Mistakes Ring Buffer:** Capped at the latest **50** entries (FIFO) → **< 8 KB**.
- **Counting Drill History Ring Buffer:** Aggregate totals + personal bests + latest **50** drill runs → **< 8 KB**.
- **Rules + Bankroll + Preferences:** **< 2 KB**.
- **Total Maximum Footprint:** **< 50 KB** (< 1% of the ~5 MB `localStorage` quota).

---

## 5. UI / UX Design

### 5.1 Visual Aesthetic
- **Theme:** Classic casino felt—deep emerald green table surface (`#0f3d2e` / `#14533c` radial felt gradient), dark slate/charcoal app chrome, subtle gold/amber accents (`#d4af37`) for chips, active-hand rings, and highlights.
- **Playing Cards:** Crisp custom SVG/CSS vector cards with clear corner indices (rank + suit) so stacked cards remain immediately readable on mobile screens and render with zero external network assets.

### 5.2 Responsive Navigation & Ergonomics
- **Mobile (< 768px):** Fixed bottom 4-tab bar (`Table`, `Strategy`, `Counting`, `Stats & Rules`); action buttons anchored in the lower thumb zone; viewport locked cleanly against accidental double-tap zoom.
- **Desktop (≥ 768px):** Clean top header navigation + full keyboard shortcuts during Table and Drill play (`H` Hit, `S` Stand, `D` Double, `P` Split, `R` Surrender, `Space`/`Enter` Deal or Next).

### 5.3 Key View Layouts
1. **Table View:**
   - Top status strip: Bankroll, active rule pill (e.g., `6D · H17 · DAS · LS`), Coach toggle, Count HUD toggle + *"Check Count"* button.
   - Center felt: Dealer hand + visual **Discard Tray** (proportional stacked deck bars with half-deck tick marks) + Player hand(s) with split indicator and live hand total (`Soft 18`, `Hard 16`, etc.).
   - Bottom control tray: Chip rack + Rebet/Deal during `BETTING`; context-aware action buttons during `PLAYER_TURN`; Next Hand / Rebet prompt during `SETTLEMENT`.
2. **Strategy View:**
   - Sub-tab **Drill:** Single-hand decision card + filter pills (`All`, `Hard`, `Soft`, `Pairs`, `Weak Spots`), streak counter, instant explanation panel.
   - Sub-tab **Charts:** Color-coded Hard / Soft / Pairs tables reflecting active rules; tapping any cell opens a detail drawer explaining the move and its fallback rule.
3. **Counting View:**
   - Sub-tab **Speed Count:** 1 / 2 / 3 cards per flash, manual tap or auto-pace slider, pair-cancellation visual hints (toggleable), count check-in quiz.
   - Sub-tab **52-Card Countdown:** Timed single-deck run with pause-near-end quiz (e.g., stop at 50 cards and enter RC before flipping the last 2) + personal best leaderboard.
   - Sub-tab **True Count:** Visual discard tray + Running Count → pick remaining decks (`0.5` steps) + enter True Count → graded with step-by-step math.
4. **Stats & Rules View:**
   - Accuracy cards (Overall, Hard, Soft, Pairs), **Most Missed Hands** ranked list with a 1-tap *"Drill My Weak Spots"* CTA, Counting accuracy/best times.
   - **Vegas Rules Panel:** Preset selector (`Vegas Strip 6D H17`, `Vegas S17`, `Vegas Double Deck`) + custom rule switches + Export/Import JSON & Reset Stats.

---

## 6. Verification & Testing Strategy

- **Basic Strategy Matrix Tests:** Unit tests asserting every single Hard, Soft, and Pair cell across `(H17 vs S17) × (DAS on/off) × (LS on/off) × (Multi-deck vs 2-deck)` against published Basic Strategy tables (Wizard of Odds / Schlesinger).
- **Table Engine Tests:** Deterministic seeded-shoe tests for natural blackjacks (3:2 and 6:5), dealer peek, insurance, multi-way splits (up to 4 hands), split Aces (1-card limit + RSA toggle), DAS enforcement, H17 vs S17 dealer draw, surrender, and cut-card reshuffle trigger.
- **Counting Math Tests:** Verify Hi-Lo tag sum across a full 52-card deck equals `0`, half-deck estimation rounding, and `Math.floor` True Count on positive, zero, and negative running counts.

---

## 7. Design Decisions Log

| Date | Decision | Rationale |
|---|---|---|
| 2026-12-10 | Classic casino felt theme + custom CSS/SVG vector cards | Authentic Vegas feel, high contrast on mobile, zero broken image assets offline. |
| 2026-12-10 | Coach Mode pauses with "Try Again" / "Play Anyway" | Maximizes learning retention while still letting the user test alternative plays. |
| 2026-12-10 | Hi-Lo + Half-Deck Estimation + **Flooring (`Math.floor`)** for True Count | Verified across Schlesinger (*Blackjack Attack*), Wong, and QFIT/CVCX sims: half-deck captures ~99% EV; flooring avoids truncation's double-wide zero bucket and aligns with modern Illustrious 18 indices. |
| 2026-12-10 | Async `ProgressRepository` + bounded `LocalStorageRepository` (< 50 KB) + JSON Export/Import | Guarantees O(1) storage on device, offline persistence, and a 1-file swap to a backend API in v2. |

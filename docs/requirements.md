# Blackjack Trainer — Requirements (v1)

**Status:** Approved  
**Date:** 2026-12-10  
**Goal:** Build a personal Blackjack training application to prepare for Vegas—covering realistic table play, Basic Strategy mastery, and Hi-Lo card counting—designed to run on desktop immediately and transition smoothly to phone use (including offline).

---

## 1. Functional Requirements

### FR-1: Configurable Vegas Table Rules
The application must support realistic Vegas table rules with quick presets and individual rule overrides.

- **Default Preset — Vegas Strip (6-Deck):**
  - Decks: `6`
  - Blackjack Payout: `3:2`
  - Dealer Soft 17: **Hits Soft 17 (H17)**
  - Double Down: Any initial 2 cards
  - Double After Split (**DAS**): Allowed
  - Late Surrender (**LS**): Allowed
  - Splitting: Up to 4 hands total; no Resplit Aces (**RSA** off); 1 card only on split Aces
  - Dealer Peek: Peeks for blackjack on 10-value and Ace upcards (American style; original bet only lost on natural)
  - Shoe Penetration: `75%` (cut card placed ~1.5 decks from end)
- **Additional Built-in Presets:**
  - **Vegas S17 (6-Deck):** Same as Strip 6-Deck, except Dealer **Stands on Soft 17 (S17)**.
  - **Vegas Double Deck:** `2` decks, `3:2`, `H17`, `DAS` on, `Late Surrender` off, `65%` penetration.
- **Custom Rule Controls:**
  - Decks: `1`, `2`, `6`, `8`
  - Dealer Soft 17: `H17` / `S17`
  - Blackjack Payout: `3:2` / `6:5`
  - Double After Split (`DAS`): On / Off
  - Late Surrender (`LS`): On / Off
  - Resplit Aces (`RSA`): On / Off
  - Penetration: Configurable (`50%`–`85%`)

---

### FR-2: Full Table Simulation
Play full, casino-accurate blackjack hands from a real multi-deck shoe.

- **Round Lifecycle:**
  1. **Betting:** Chip controls, Rebet, Clear, and visible bankroll (with easy bankroll reset/top-up).
  2. **Initial Deal:** 2 cards to player, 1 face-up + 1 hole card to dealer.
  3. **Dealer Blackjack Check / Insurance:** Offer Insurance when dealer shows Ace (with coaching feedback that Basic Strategy declines insurance); resolve naturals immediately on peek.
  4. **Player Turn:** `Hit`, `Stand`, `Double`, `Split`, `Surrender` (contextually enabled based on active rules & hand state). Split hands are played sequentially with clear active-hand highlighting.
  5. **Dealer Turn:** Reveals hole card and draws according to `H17`/`S17` rule.
  6. **Settlement:** Calculates wins, losses, pushes, 3:2/6:5 blackjacks, and surrenders; updates bankroll.
- **Shoe & Discard Tray Visibility:**
  - Visual discard tray / remaining-shoe gauge so the player can practice estimating decks remaining in real time.
  - Automatic reshuffle notification when the cut card is passed between rounds.
- **Integrated Basic Strategy Coach (Toggleable):**
  - **Coach Mode (default):** Immediately flags suboptimal decisions, displays the optimal play + concise plain-English *why*, and lets the user retry or continue.
  - **Casino Mode:** Uninterrupted play; silently records mistakes for post-session review.
- **Optional Live Count Practice:**
  - Toggleable HUD to show/hide live Running Count (RC) and True Count (TC) while learning.
  - Optional periodic mid-shoe quiz (e.g., every N hands or manual "Check Count" button) asking the user to input current RC and TC.

---

### FR-3: Basic Strategy Teacher & Drills
Actively teach Basic Strategy rather than only grading right/wrong.

- **Interactive Strategy Charts:**
  - Separate views/tables for **Hard Totals**, **Soft Totals**, and **Pairs** vs. Dealer Upcard (`2`–`A`).
  - Charts update dynamically when active Vegas rules change (e.g., H17 ↔ S17, DAS, Late Surrender, deck count).
  - Tapping/clicking any cell reveals the exact decision (including fallback when Double/Surrender isn't allowed) and a short, memorable rule-of-thumb explanation.
- **Focused Drill Mode:**
  - Rapid-fire single-decision hands with instant feedback + explanation.
  - Category filters: **All Hands**, **Hard Only**, **Soft Only**, **Pairs Only**, and **Weak Spots** (prioritizes hands with highest historical miss rate).

---

### FR-4: Hi-Lo Card Counting Drills
Dedicated drills to build speed and accuracy with the Hi-Lo system (`2–6: +1`, `7–9: 0`, `10–A: -1`).

- **Running Count Speed Drill:**
  - Deals 1, 2, or 3 cards per step (manual tap or configurable auto-advance timer) to train pair cancellation (e.g., `5 + K = 0`) and running count accuracy.
  - Check-in prompt after a configurable number of steps or at the end of a sequence.
- **52-Card Deck Countdown:**
  - Timed full-deck drill (dealing 1–3 cards per click/tick) verifying count accuracy (a full deck balances to `0`, or pause with 1–3 cards left and ask the user for the running count before revealing the final cards).
  - Tracks completion time and personal bests.
- **Deck Estimation & True Count Drill:**
  - Displays a visual discard tray (for the configured deck count) alongside a Running Count and quizzes the player to estimate remaining decks and calculate True Count.

---

### FR-5: Progress Tracking & Persistence
- Persist all data locally in browser storage (`localStorage`) with no login or backend required:
  - Active rule preset & custom settings
  - Table bankroll & session history
  - Basic Strategy stats: total decisions, overall accuracy %, accuracy by hand category (Hard / Soft / Pairs), and a ranked **"Most Missed Hands"** breakdown
  - Card counting drill stats: accuracy %, average speed, and 52-card countdown best times
- Include a "Reset Stats" option.

---

## 2. Non-Functional Requirements

- **Mathematical Accuracy & Anti-Hallucination Verification:** Strategy recommendations and game payouts must never hallucinate or drift from true optimal play. Verification must include:
  1. **100% cell-by-cell unit tests** against published Basic Strategy charts (Wizard of Odds / Schlesinger) for every supported rule preset and toggle combination.
  2. **An independent first-principles mathematical EV solver** in the test suite that computes expected value for `Hit`, `Stand`, `Double`, `Split`, and `Surrender` directly from blackjack probability rules and cross-checks every lookup cell against the EV-optimal action (catching any typo or hallucinated move automatically).
  3. **Strict action/explanation consistency invariants** ensuring no illegal action is ever recommended and every explanation matches the resolved action.
- **Cross-Device & Offline (PWA):** Mobile-first responsive web app usable on desktop browsers immediately and installable to iOS/Android home screens as a Progressive Web App (offline-capable).
- **Ergonomics:**
  - Desktop: Fast keyboard shortcuts (`H` Hit, `S` Stand, `D` Double, `P` Split, `R` Surrender, `Space` Deal/Next).
  - Mobile: Large, thumb-friendly bottom controls; no accidental zoom or awkward horizontal scrolling during play.
- **Extensibility for v2:** Game engine and strategy resolver must remain decoupled from UI so v2 features can plug in cleanly.

---

## 3. Out of Scope for v1 (Planned v2 Backlog)

- **Bet-Spread Coaching:** Unit sizing recommendations based on True Count & bankroll/Kelly criteria.
- **Playing Deviations:** Illustrious 18 & Fab 4 index plays overriding Basic Strategy at specific True Counts.
- **Multi-Spot / AI Tablemates:** Playing multiple boxes or simulating other seats consuming cards.
- **Cloud Sync / Accounts:** Syncing stats across devices via a backend API.

---

## 4. Decisions Log

| Date | Decision | Rationale |
|---|---|---|
| 2026-12-10 | Default to Vegas Strip 6-Deck (3:2, H17, DAS, LS) with configurable presets/toggles | Matches common Vegas Strip tables while letting user practice S17 and Double Deck variants. |
| 2026-12-10 | Include Full Table Sim + Basic Strategy Teaching + Hi-Lo RC/TC Drills in v1 | Covers all three core Vegas prep pillars without overloading v1. |
| 2026-12-10 | Defer bet-spread coaching & playing deviations to v2 | Keeps v1 focused on mastering Basic Strategy and accurate RC/TC first. |
| 2026-12-10 | Build as a client-side TypeScript + React Web App / PWA | Zero-latency drills, offline plane use, effortless phone access via "Add to Home Screen", and clean backend-like engine separation. |

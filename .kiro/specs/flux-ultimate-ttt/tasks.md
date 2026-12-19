# Implementation Plan: FLUX — Ultimate Tic Tac Toe

## Overview

Build FLUX in the eight-stage sequence defined in the design: engine + tests first, then static render, move flow, full animations, CPU worker, personalities, sound/replay/tooltips/title screen, and final polish. Each stage ends at a checkpoint that must pass before the next stage begins. The property-based tests are written alongside their corresponding unit tests in Task 3.

## Tasks

- [x] 1. Implement engine rules.js
  - [x] 1.1 Implement `createGame(mode)` returning a valid initial `GameState` with nine empty boards, `current:'X'`, `forced:null`, `moves:0`, empty `history[]`, and empty `moveLog[]`
    _Requirements: 1.1, 1.15_
  - [x] 1.2 Implement `legalMoves(state)` returning all `{board, cell}` pairs the current player may legally play, excluding claimed boards and occupied cells
    _Requirements: 1.6, 1.8, 1.16_
  - [x] 1.3 Implement `previewMove(state, move)` returning `{vanishes, nextForced, claims}` without mutating state
    _Requirements: 1.17_
  - [x] 1.4 Implement `applyMove(state, move)` following the guaranteed resolution order: push history snapshot (without nested `history`/`moveLog`) and append `{board,cell}` to `moveLog`; place mark and emit `place`; apply vanishing rule and emit `vanish`; check board claim and emit `claim`; compute forced and emit `send`; check macro win / stall / overtime and emit terminal event; flip `current`
    _Requirements: 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.9, 1.10, 1.11, 1.12, 1.13, 1.14, 1.18_
  - [x] 1.5 Implement `undo(state, plies)` restoring state by popping from `history` without altering `moveLog`
    _Requirements: 1.19_
  - [x] 1.6 Implement `getOldestMarks(state, player)` returning a length-9 array of next-to-vanish cell indices (or `null`) per board
    _Requirements: 1.20_
  - [x] 1.7 Verify engine has zero DOM / browser API access — no `document`, `window`, or `globalThis` references
    _Requirements: 1.21_

- [x] 2. Implement engine ai-eval.js
  - [x] 2.1 Implement `evaluate(state, player)` with the five heuristic components: claimed-board score (±100), two-in-a-row threats (±10), macro-line potential (±5), send-destination value (±2), vanish-timing penalty (−3)
    _Requirements: 9.3_
  - [x] 2.2 Implement `orderMoves(state, moves)` sorting moves best-first using `evaluate` for alpha-beta move ordering
    _Requirements: 9.2_

- [ ] 3. Write unit and property tests in engine.test.js
  - [x] 3.1 Test: placing a 4th mark removes the oldest mark on that board (queue head cleared from `cells`)
    _Requirements: 2.2_
  - [x] 3.2 Test: vanishing rule is per-board — marks on other boards are unaffected
    _Requirements: 2.3_
  - [x] 3.3 Test: sending rule — `forced` equals the cell index just played
    _Requirements: 2.4_
  - [x] 3.4 Test: free choice — when target board is claimed, `forced` is `null`
    _Requirements: 2.5_
  - [x] 3.5 Test: board can be claimed after the vanishing rule removes a blocking mark
    _Requirements: 2.6_
  - [x] 3.6 Test: Classic-mode macro win detected via row, column, and diagonal patterns
    _Requirements: 2.7_
  - [x] 3.7 Test: Quick-mode macro win detected when any 3 boards are claimed
    _Requirements: 2.8_
  - [x] 3.8 Test: all-boards-claimed result awards win to the player with more claimed boards
    _Requirements: 2.9_
  - [x] 3.9 Test: stall cap triggers after 60 moves with no winner
    _Requirements: 2.10_
  - [x] 3.10 Test: Overtime activates when stall cap ends in a claimed-board tie
    _Requirements: 2.11_
  - [x] 3.11 Test: `undo` restores the state to before the undone move
    _Requirements: 2.12_
  - [x] 3.12 Test: no mini-board can ever be fully filled (max occupied cells ≤ 6)
    _Requirements: 2.13_
  - [-] 3.13 Property test (≥100 iterations): per-board queue length never exceeds 3 for either player across random move sequences
    _Requirements: 1.3_ _(Design Property 1)_
  - [-] 3.14 Property test (≥100 iterations): once a board is claimed its owner never changes across subsequent moves
    _Requirements: 1.5, 1.6_ _(Design Property 2)_
  - [-] 3.15 Property test (≥100 iterations): `events` array from `applyMove` always follows the order `place → [vanish] → [claim] → send → [terminal]`
    _Requirements: 1.14, 1.18_ _(Design Property 3)_
  - [ ] 3.16 Property test (≥100 iterations): `evaluate(S', P) > evaluate(S, P)` when S' has one additional board claimed by P, all else equal
    _Requirements: 9.3_ _(Design Property 4)_
  - [ ] 3.17 Property test (≥100 iterations): after N `applyMove` calls, `history.length === N` and `moveLog.length === N`
    _Requirements: 1.1, 12.1_ _(Design Property 5)_
  - [ ] 3.18 Confirm `node --test` exits with code 0 and all tests pass (checkpoint)
    _Requirements: 2.1_

- [ ] 4. Build static UI render
  - [-] 4.1 Create `styles/tokens.css` with all CSS custom properties: canvas colors, player colors, brand tile accents, semantic roles (`--active-glow`, `--hint`, `--vanish-warn`), easing curves, and durations
    _Requirements: 4.1, 4.2_
  - [ ] 4.2 Create `styles/base.css`: CSS reset, `@import` for Space Grotesk and IBM Plex Mono via Google Fonts with system-mono fallbacks, body background `#000000`, base typography
    _Requirements: 4.3, 4.4_
  - [ ] 4.3 Create `styles/board.css`: macro grid (CSS Grid 3×3, `clamp()` sizing), mini-board, cell layout with `aspect-ratio:1` and `min(44px, …)` tap targets, responsive breakpoints from 360 px
    _Requirements: 5.1, 5.2, 5.3_
  - [ ] 4.4 Create `styles/ui.css`: header, status bar, progress bar, claimed counter, buttons, settings panel, footer label stack ("AWS Student Builder Group" / "HBTU Kanpur")
    _Requirements: 4.9, 6.3, 6.7, 6.8_
  - [ ] 4.5 Create `src/ui/render.js` implementing `update(state)` that sets `data-*` attributes on all mini-board and cell elements without touching animations; handle `data-active`, `data-owner`, `data-mark`, `data-vanish-warn`, `data-ghost`
    _Requirements: 5.4, 6.1, 6.6_
  - [ ] 4.6 Create `index.html` with `<script type="module" src="/src/ui/main.js">`, correct stylesheet links, the `#macro-grid` DOM skeleton, `#title-screen` and `#game-screen` sections, `<canvas id="particle-layer">`, and a `file://` detection overlay
    _Requirements: 3.1, 3.4, 3.5_
  - [ ] 4.7 Wire `render.js` into a stub `main.js` that calls `createGame` and renders the initial board; confirm macro grid visible in browser at 360 px and 1280 px
    _Requirements: 5.1_

- [ ] 5. Implement move flow
  - [ ] 5.1 Implement cell click handler in `main.js`: check `legalMoves`, apply `applyMove`, call `render.update`, route events to `animate.play` and `sound.play`
    _Requirements: 1.2, 1.14_
  - [ ] 5.2 Implement illegal-cell feedback: horizontal shake CSS animation on the cell, brief status-line hint
    _Requirements: 6.5_
  - [ ] 5.3 Implement ghost preview on hover: call `previewMove`, set `data-ghost` on hovered cell and `data-vanish-warn` on the about-to-vanish cell
    _Requirements: 6.4_
  - [ ] 5.4 Implement active-board highlight: `data-active="true"` on forced board, blue edge glow + scale 1.02 via CSS; dim other boards to ~55 % opacity
    _Requirements: 6.1, 6.2_
  - [ ] 5.5 Implement plain-language status line: "Play in the {position} board" or "Free choice: play anywhere"; apply "one claim away" slow-pulse class when applicable
    _Requirements: 6.2, 6.3, 6.9_
  - [ ] 5.6 Implement progress bar updating `moves / 60`; update claimed counter after every move
    _Requirements: 6.7, 6.8_
  - [ ] 5.7 Implement Undo button: 2-ply undo vs CPU, 1-ply undo in local 2-player; re-render after undo
    _Requirements: 9.11, 9.12_
  - [ ] 5.8 Implement keyboard navigation: `focusBoard` / `focusCell` cursor, arrow keys, Tab / Shift-Tab between boards, Enter / Space to place, U for undo, ? for tooltips; visible focus ring via `data-focused`
    _Requirements: 8.4, 8.5_
  - [ ] 5.9 Create `styles/effects.css` with animation keyframes for: shake, ambient glow pulse, cursor-parallax tilt (CSS 3D perspective), board lift on active, `prefers-reduced-motion` suppression block
    _Requirements: 7.1, 7.11, 8.1_

- [ ] 6. Build full animation suite
  - [ ] 6.1 Implement mark draw-on animation in `animate.js`: SVG `stroke-dashoffset` transition for X (cross) and O (ring) shapes; shockwave ring expanding from cell on `place` event
    _Requirements: 7.4, 7.5_
  - [ ] 6.2 Create `src/ui/particles.js` with `ParticleSystem` class: `<canvas>` positioned behind board, single rAF loop, pool of max 300 objects, `emit(x, y, targetX, targetY, color, count)` for vanish bursts, `emitConfetti(count)` for win
    _Requirements: 7.6, 7.9, 7.12, 7.13_
  - [ ] 6.3 Implement vanish animation in `animate.js`: on `vanish` event, trigger `particles.emit` from vanished cell toward new mark, fade mark opacity to 0
    _Requirements: 7.6_
  - [ ] 6.4 Implement send-beam animation in `animate.js`: on `send` event, translate a streak element from played cell position to target board position
    _Requirements: 7.7_
  - [ ] 6.5 Implement board-claim animation in `animate.js`: on `claim` event — laser line SVG overlay through win-line cells, cells scale to 0, flat color tile blooms to scale 1, brief screen shake; apply `will-change: transform` only during this sequence
    _Requirements: 7.8, 7.14_
  - [ ] 6.6 Implement game-win animation in `animate.js`: on `macroWin` event — slow board zoom-out, macro win line lights up, `particles.emitConfetti`, mosaic ripple class applied
    _Requirements: 7.9_
  - [ ] 6.7 Implement Overtime animation in `animate.js`: on `overtime` event — pulse board edges pink, slide in "OVERTIME: next claim wins" banner
    _Requirements: 7.10_
  - [ ] 6.8 Implement `play(events, skipFlag)` guard: when `skipFlag` is true (reduced motion or setting), skip all scheduling and return immediately; static visual state remains correct via `render.update`
    _Requirements: 7.3, 8.1, 8.2, 8.3_
  - [ ] 6.9 Verify no layout shift (CLS) during any animation using browser DevTools; fix any offending transitions
    _Requirements: 5.4_

- [ ] 7. Build CPU worker and hint
  - [ ] 7.1 Create `src/ai/worker.js` as a `type: 'module'` Web Worker; implement message dispatcher for `{type:'search'}` and `{type:'hint'}`
    _Requirements: 9.1_
  - [ ] 7.2 Implement alpha-beta search with move ordering: Easy — random with 30 % mistake rate; Medium — depth 2 with 15 % random override; Hard — iterative deepening depth 1–4 time-boxed to 600 ms
    _Requirements: 9.2, 9.4_
  - [ ] 7.3 Implement hint handler in worker: run alpha-beta at depth 2–3 (reusing the same search path as CPU, no separate implementation), reply `{type:'hint', move}`
    _Requirements: 9.10_
  - [ ] 7.4 Integrate Worker into `main.js`: post `{type:'search'}` after human move in CPU mode; apply 0.4–0.8 s think delay before displaying CPU move; set 2 s safety timer, fall back to random legal move on timeout
    _Requirements: 9.1, 9.5_
  - [ ] 7.5 Implement Hint button: post `{type:'hint'}` to Worker; on reply, highlight the returned move with `--hint` orange styling; clear highlight on next interaction
    _Requirements: 9.10_

- [ ] 8. Add personalities and speech bubbles
  - [ ] 8.1 Create `src/ai/personalities.js` with line bundles for Sarcastic Robot, Dramatic Rival, and Calm Monk — 6–8 lines each for `start`, `blunder`, `cpuClaim`, `playerClaim`, `nearLoss`, `win`, `loss`; all lines kind and playful
    _Requirements: 9.6, 9.7, 9.9_
  - [ ] 8.2 Implement speech bubble UI in `main.js` / `ui.css`: small bubble near CPU avatar, fades out after 2.5 s via CSS opacity transition; triggered by game events routed through personality lookup
    _Requirements: 9.7, 9.8_
  - [ ] 8.3 Implement personality selector in the opponent selector UI
    _Requirements: 13.2_

- [ ] 9. Implement sound
  - [ ] 9.1 Create `src/audio/sound.js`: implement `init()` deferring `AudioContext` creation to first user gesture
    _Requirements: 10.3_
  - [ ] 9.2 Implement synthesized sounds using oscillators and gain envelopes: soft tick (`place`), filtered-noise whoosh (`vanish`), rising arpeggio (`claim`, pitch = base + boardCount × semitoneStep), fanfare (`macroWin`/`stall`), low pulse (`overtime`)
    _Requirements: 10.1, 10.2_
  - [ ] 9.3 Implement `setVolume(0..1)` and `setMuted(bool)`, wired to the settings panel master mute button and volume slider; default volume 0.4
    _Requirements: 10.4_

- [ ] 10. Build replay and session scoring
  - [ ] 10.1 Implement `src/ui/replay.js`: `startReplay(moveLog, onStep)` rebuilding states via `createGame` + sequential `applyMove`; `seekTo(index)` jumping to any move; `stopReplay()`; `<input type="range">` scrubber
    _Requirements: 12.1, 12.2, 12.3_
  - [ ] 10.2 Implement session score tracker in `main.js`: `{ X:0, O:0 }` incremented on each game win, displayed in the header, persists until page reload
    _Requirements: 12.4_
  - [ ] 10.3 Implement Replay and Rematch buttons on the game-over screen; Rematch starts a new game with the same settings without page reload
    _Requirements: 12.2, 12.5_

- [ ] 11. Add tooltips and guided first game
  - [ ] 11.1 Create `src/ui/tooltips.js`: `showTooltip`, `dismissTooltip`, `replayAll`; session flags in `sessionStorage` with in-memory fallback
    _Requirements: 11.1, 11.2, 11.3_
  - [ ] 11.2 Trigger tooltip 1 ("Your move decides where your opponent plays.") on the first move of the first session game
    _Requirements: 11.1, 11.3_
  - [ ] 11.3 Trigger tooltip 2 ("Your oldest mark on a board vanishes on your 4th move there.") on the first `vanish` event of the first session game
    _Requirements: 11.2, 11.3_
  - [ ] 11.4 Wire "?" button to `tooltips.replayAll()`
    _Requirements: 11.4_

- [ ] 12. Build title screen, mosaic, and settings panel
  - [ ] 12.1 Build `#title-screen` section: FLUX logo in Space Grotesk bold, game subtitle, mode selector (Classic / Quick), opponent selector (CPU Easy/Medium/Hard + personality, Local 2-Player), Start button
    _Requirements: 13.1, 13.2, 14.1_
  - [ ] 12.2 Build 5×5 mosaic of `<div class="tile">` elements with inline `--delay` custom properties; implement `@keyframes tile-flip` (rotateY 180°) with staggered diagonal delays `(col + row) × 80ms` at low opacity
    _Requirements: 4.8, 14.2_
  - [ ] 12.3 Implement win-ripple: on game win, apply `.ripple-active` class that re-triggers tile-flip from winner's tile outward via dynamically set `--delay` values
    _Requirements: 14.4_
  - [ ] 12.4 Implement screen transition: hide `#title-screen` and show `#game-screen` on Start; return to title screen on Rematch via `hidden` attribute, not animated width/height
    _Requirements: 14.1, 14.3_
  - [ ] 12.5 Build settings panel overlay with sound on/off, volume slider, and Skip Animations toggle; wire all controls to immediate effect in `main.js`
    _Requirements: 13.3, 13.4_

- [ ] 13. Polish, accessibility, and README
  - [ ] 13.1 Audit all interactive elements for 44 px minimum tap targets at 360 px viewport; fix any undersized targets
    _Requirements: 5.2_
  - [ ] 13.2 Verify portrait and landscape layout on 360 px and 768 px viewports; fix overflow or clipping
    _Requirements: 5.3, 5.5_
  - [ ] 13.3 Confirm `prefers-reduced-motion` suppresses all non-essential animations; confirm Skip Animations toggle works independently
    _Requirements: 8.1, 8.2, 8.3_
  - [ ] 13.4 Confirm X/O are distinguished by both color and shape at all states (mark, claimed tile, ghost preview)
    _Requirements: 4.7_
  - [ ] 13.5 Confirm no color is the sole signal for any game state (active board, vanish-warn, claimed tile, hint)
    _Requirements: 4.7, 6.6_
  - [ ] 13.6 Run a full game in Chrome DevTools Performance panel on a throttled (mid-range mobile) profile; confirm particle loop stays at 60 fps and no frame exceeds 16 ms during normal play
    _Requirements: 7.12_
  - [ ] 13.7 Confirm particle pool never exceeds 300 live objects during the vanish burst and win confetti animations
    _Requirements: 7.13_
  - [ ] 13.8 Write `README.md` with: how to run (`python -m http.server 8080` or `npx serve`), keyboard controls, rules summary, and "How it was built with Kiro" section
    _Requirements: 3.3_
  - [ ] 13.9 Final end-to-end test: play a complete game in both Classic and Quick modes (CPU Hard and Local 2-Player); confirm no console errors
    _Requirements: 3.2_

## Notes

- Tasks 1, 2, and 3 form the engine foundation. Task 3.18 (all tests green) is the hard checkpoint before any UI work begins.
- Tasks 6 and 7 can be built in parallel after Task 5 is complete.
- Tasks 8, 9, 10, and 11 are independent of each other and can proceed in parallel after Task 7.
- Task 12 depends on Tasks 8, 9, 10, and 11 being complete.
- The minimum impressive demo (steps 1–4 from the build order) corresponds to Tasks 1–6 here.
- Property tests (3.13–3.17) live in the same `engine.test.js` file as the example tests; the hand-rolled random generator needs no external library.
- History snapshots must never contain nested `history` or `moveLog` fields to keep memory O(N).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["1.4"] },
    { "id": 2, "tasks": ["1.5", "1.6", "1.7"] },
    { "id": 3, "tasks": ["2.1", "2.2"] },
    { "id": 4, "tasks": ["3.1", "3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8", "3.9", "3.10", "3.11", "3.12"] },
    { "id": 5, "tasks": ["3.13", "3.14", "3.15"] },
    { "id": 6, "tasks": ["3.16", "3.17"] },
    { "id": 7, "tasks": ["3.18"] },
    { "id": 8, "tasks": ["4.1", "4.2", "4.3", "4.4"] },
    { "id": 9, "tasks": ["4.5", "4.6"] },
    { "id": 10, "tasks": ["4.7"] },
    { "id": 11, "tasks": ["5.1", "5.2", "5.3", "5.4", "5.5", "5.6"] },
    { "id": 12, "tasks": ["5.7", "5.8", "5.9"] },
    { "id": 13, "tasks": ["6.1", "6.2"] },
    { "id": 14, "tasks": ["6.3", "6.4", "6.5", "6.6", "6.7"] },
    { "id": 15, "tasks": ["6.8", "6.9"] },
    { "id": 16, "tasks": ["7.1", "7.2"] },
    { "id": 17, "tasks": ["7.3", "7.4"] },
    { "id": 18, "tasks": ["7.5"] },
    { "id": 19, "tasks": ["8.1", "8.2", "8.3", "9.1", "10.1", "10.2", "11.1"] },
    { "id": 20, "tasks": ["9.2", "9.3", "10.3", "11.2", "11.3", "11.4"] },
    { "id": 21, "tasks": ["12.1", "12.2"] },
    { "id": 22, "tasks": ["12.3", "12.4", "12.5"] },
    { "id": 23, "tasks": ["13.1", "13.2", "13.3", "13.4", "13.5", "13.6", "13.7"] },
    { "id": 24, "tasks": ["13.8", "13.9"] }
  ]
}
```

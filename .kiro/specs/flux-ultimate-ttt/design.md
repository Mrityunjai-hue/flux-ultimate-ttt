# Design Document

## Overview

FLUX is a single-page web application delivering Ultimate Tic Tac Toe with a vanishing-marks rule. It is built with plain HTML, CSS, and ES module JavaScript — no bundler, no framework. The architecture separates concerns across four layers: a pure-function engine, a Web Worker AI, a DOM-driven UI, and a CSS/canvas presentation layer. Every game event flows from the engine as a typed event object; the UI consumes those events to drive animations, sounds, and state rendering.

### Key Design Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Engine purity | Zero DOM / browser API access in `/src/engine/` | Enables `node --test` unit tests and clean separation |
| State model | Snapshots in `history[]` (no nested history); separate `moves[]` for replay | Undo uses history; replay uses moves[]; Property 5 holds exactly |
| AI concurrency | Web Worker (`type: 'module'`) | Main thread never blocks during CPU search |
| Animation driver | CSS transitions + single rAF canvas loop | Transform/opacity-only rule; pooled particle objects |
| Styling | CSS custom properties for all tokens | One-place tuning; no hard-coded colors in components |
| Audio | Web Audio API synthesis only | No file dependencies; works offline |
| Fonts | Google Fonts (`<link>`) | Space Grotesk + IBM Plex Mono; system-mono fallback |

---

## Architecture

```mermaid
flowchart TD
    subgraph Browser["Browser (main thread)"]
        UI["UI Layer\n/src/ui/"]
        Render["render.js\nDOM updates"]
        Animate["animate.js\nCSS + rAF"]
        Particles["particles.js\ncanvas rAF loop"]
        Sound["sound.js\nWeb Audio"]
        Tooltips["tooltips.js"]
        Replay["replay.js"]
        Main["main.js\nevent coordinator"]
    end

    subgraph Engine["Engine (pure functions)"]
        Rules["rules.js\ncreateGame · applyMove\nlegalMoves · previewMove\nundo · getOldestMarks"]
        AiEval["ai-eval.js\nevaluate · orderMoves"]
    end

    subgraph Worker["Web Worker"]
        AIWorker["worker.js\nalpha-beta search\niterativeDeepening"]
        Personalities["personalities.js\nline bundles"]
    end

    Main -->|"applyMove / legalMoves"| Rules
    Main -->|"postMessage({state, depth})"| Worker
    Worker -->|"postMessage({move, line})"| Main
    AIWorker --> AiEval
    Main --> Render
    Main --> Animate
    Main --> Sound
    Main --> Tooltips
    Main --> Replay
    Animate --> Particles
```

The UI layer is the only code that touches the DOM. `main.js` is the single coordinator: it calls the engine, forwards state to `render.js`, dispatches events to `animate.js` and `sound.js`, and owns the Worker message channel.

---

## Components and Interfaces

### `/src/engine/rules.js`

Exports pure functions only. No `import` of any browser or Node global except `structuredClone` (available in both environments).

```js
// State shape (TypeScript-style annotation for clarity)
// BoardState  = { cells: (null|'X'|'O')[], order: {X: number[], O: number[]}, owner: null|'X'|'O' }
// GameState   = {
//   boards: BoardState[9],
//   current: 'X'|'O',
//   forced: null|number,       // 0–8 or null (free choice)
//   moves: number,
//   mode: 'classic'|'quick',
//   winner: null|'X'|'O',
//   overtime: boolean,
//   history: HistorySnapshot[], // undo stack — snapshots WITHOUT a nested history field
//   moveLog: {board,cell}[]     // never-pruned ordered list of every move; used for replay
// }
// HistorySnapshot = GameState without history and moveLog fields

export function createGame(mode)                        // → GameState
export function legalMoves(state)                       // → {board,cell}[]
export function previewMove(state, move)                // → {vanishes:{board,cell}|null, nextForced:null|number, claims:boolean}
export function applyMove(state, move)                  // → {state:GameState, events:Event[]}
export function undo(state, plies = 1)                  // → GameState
export function getOldestMarks(state, player)           // → (null|number)[]  length 9, one per board
```

**Event types emitted by `applyMove`:**

| Event type | Payload fields |
|---|---|
| `place` | `board`, `cell`, `player` |
| `vanish` | `board`, `cell`, `player` |
| `claim` | `board`, `player`, `winLine:[number,number,number]` |
| `send` | `fromBoard`, `fromCell`, `toBoard`, `freeChoice:boolean` |
| `macroWin` | `player`, `winLine:[number,number,number]` |
| `overtime` | — |
| `stall` | `winner` |

**Move resolution order (implements Requirement 1.14):**
1. Clone state (snapshot pushed to `history`; `{board,cell}` appended to `moveLog`).
2. Place mark in `cells[cell]`, push `cell` to `order[player]`. Emit `place`.
3. If `order[player].length > 3`: shift oldest, clear that cell. Emit `vanish`.
4. Check three-in-a-row on that board (post-vanish cells). If won: set `owner`, freeze. Emit `claim`.
5. Compute `nextForced`: `state.boards[cell].owner !== null ? null : cell`. Emit `send`.
6. Check macro win / stall / overtime. Emit `macroWin`, `stall`, or `overtime` as appropriate.
7. Flip `current`.

**Guaranteed event order:** Every `events` array from `applyMove` follows this strict sequence:
```
place  →  [vanish]  →  [claim]  →  send  →  [macroWin | stall | overtime]
```
`vanish`, `claim`, and the terminal event are each conditional (present only when triggered). `place` and `send` are always present. No other ordering is ever emitted.

**Win-line detection:**
```
WIN_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]]
```
Used for both mini-board claim detection and macro win detection.

---

### `/src/engine/ai-eval.js`

```js
export function evaluate(state, player)   // → number  heuristic score
export function orderMoves(state, moves)  // → {board,cell}[]  sorted best-first
```

**Heuristic components (Requirement 9.3):**
- `+100` per board claimed by `player`, `-100` per board claimed by opponent.
- `+10` per two-in-a-row threat on an unclaimed board (player), `-10` opponent threats.
- `+5` per macro-line potential (boards on a line with no opponent claim), `-5` opponent.
- `+2` if the move sends the opponent to a heavily contested board, `-2` if it sends them to a free board.
- `-3` for each of the player's marks that are one vanish away (vanish-timing penalty).

---

### `/src/ai/worker.js`

Communicates via `postMessage` / `onmessage`. Accepts `{type:'search', state, difficulty}`. Replies with `{type:'move', move, line}`.

The Worker also handles hint requests: `{type:'hint', state}` triggers an alpha-beta search at depth 2–3 (moderate, between Medium and Hard) and replies with `{type:'hint', move}`. This reuses the same search implementation as the CPU — no separate hint logic exists.

```
Difficulty → Easy:   random pick from legal moves, 30 % chance of skipping win/block
           → Medium: alpha-beta depth 2, 15 % random override
           → Hard:   iterative deepening from depth 1 to 4, time-boxed to 600 ms
           → Hint:   alpha-beta depth 2–3, no random override, no think delay
```

The Worker imports `rules.js` and `ai-eval.js` as ES modules (`type: 'module'`).

---

### `/src/ai/personalities.js`

```js
export const PERSONALITIES = {
  'sarcastic-robot': { name: 'ROBO-X', lines: { start, blunder, cpuClaim, playerClaim, nearLoss, win, loss } },
  'dramatic-rival':  { name: 'RIVAL',  lines: { ... } },
  'calm-monk':       { name: 'MONK',   lines: { ... } },
}
```

Each event key maps to an array of 6–8 strings. `main.js` picks randomly from the array for each trigger.

---

### `/src/ui/main.js`

The application entry point. Responsibilities:
- Initialize engine state via `createGame`.
- Register DOM event listeners (cell clicks, keyboard, button clicks).
- Route engine events to `render.js`, `animate.js`, `sound.js`, `tooltips.js`.
- Own the Worker channel: send search requests, receive moves, apply with think-delay timeout.
- Manage session score, settings state, and replay mode flag.

**Main event loop (simplified):**
```
userClick(boardIdx, cellIdx)
  → if !legalMove(state, {boardIdx, cellIdx}): shakeCell(); return
  → {state, events} = applyMove(state, {board, cell})
  → render.update(state)
  → animate.play(events)
  → sound.play(events)
  → if isCPUTurn: scheduleWorkerSearch()
```

---

### `/src/ui/render.js`

Produces DOM mutations from a `GameState`. Called after every `applyMove`. Never animates — it only sets final CSS classes and data attributes. `animate.js` applies transitions on top.

Key DOM structure:
```html
<div id="macro-grid">
  <div class="mini-board" data-board="0..8" data-owner="null|X|O" data-active="true|false">
    <div class="cell" data-board="0..8" data-cell="0..8" data-mark="null|X|O"
         data-vanish-warn="true|false" data-ghost="true|false">
      <svg class="mark-svg">…</svg>
    </div>
  </div>
</div>
```

CSS selectors drive all visual states:
- `[data-active="true"]` → blue glow, scale 1.02
- `[data-owner="X"]` → purple claimed tile
- `[data-vanish-warn="true"]` → pink tint, reduced opacity
- `[data-ghost="true"]` → 35 % opacity ghost mark

---

### `/src/ui/animate.js`

Consumes the `events[]` array from `applyMove` and schedules CSS/DOM animations in order. All animations use `transform` and `opacity` only (Requirement 7.1).

| Event | Animation |
|---|---|
| `place` | SVG stroke-dashoffset draw-on + shockwave ring div |
| `vanish` | Trigger particle burst from cell; fade mark opacity to 0 |
| `claim` | Laser line SVG overlay → cells scale(0) → tile bloom scale(1) + screen shake |
| `send` | Streak element translates from source cell to target board |
| `macroWin` | Board scale-out → macro win line → confetti burst → mosaic ripple |
| `overtime` | Board edges pulse pink via CSS animation class; banner slides in |

`animate.js` exports `play(events, skipFlag)`. When `skipFlag` is true (reduced motion or setting), it skips scheduling and returns immediately.

---

### `/src/ui/particles.js`

Single exported class `ParticleSystem`. Manages a `<canvas>` element absolutely positioned behind the board.

```js
class ParticleSystem {
  constructor(canvas)
  emit(x, y, targetX, targetY, color, count = 20)  // vanish burst flying to target
  emitConfetti(count = 200)                         // win celebration
  tick(dt)                                          // called each rAF frame
  // Internal: pool of max 300 Particle objects, reused via free list
}
```

Particles use only `x, y, vx, vy, life, color, size` fields. No DOM access inside `tick`.

---

### `/src/ui/tooltips.js`

```js
export function showTooltip(id, text, anchorEl)   // renders tooltip near anchor
export function dismissTooltip(id)
export function replayAll()                        // triggered by "?" button
```

Session flags stored in `sessionStorage` keyed by tooltip `id`. `replayAll` clears all flags and re-shows.

---

### `/src/ui/replay.js`

```js
export function startReplay(moveLog, onStep)   // steps through moveLog at 4× speed; rebuilds state via applyMove
export function seekTo(index)                  // jump to move index
export function stopReplay()
```

`onStep` receives `(state, events)` and routes to `animate.js` and `render.js`. Replay reconstructs states by calling `applyMove` from `createGame` through each entry in `moveLog`. The scrubber is an `<input type="range">` updated by `replay.js`.

---

### `/src/audio/sound.js`

```js
export function init()                 // creates AudioContext on first gesture
export function play(eventType)        // 'place'|'vanish'|'claim'|'win'|'overtime'
export function setVolume(0..1)
export function setMuted(bool)
```

Each sound is a closure over oscillator node factories. `claim` sound pitch = base + claimerBoardCount × semitoneStep.

---

## Data Models

### GameState (canonical)

```js
{
  boards: [
    {
      cells:  [null, null, null, null, null, null, null, null, null],  // 'X'|'O'|null
      order:  { X: [], O: [] },   // oldest-first cell-index queues, max length 3 after vanish
      owner:  null                // 'X'|'O'|null; set once, never cleared
    },
    // × 9
  ],
  current:  'X',
  forced:   null,        // null = free choice; 0–8 = forced board index
  moves:    0,
  mode:     'classic',   // 'classic'|'quick'
  winner:   null,        // 'X'|'O'|null
  overtime: false,
  history:  [],          // undo stack of HistorySnapshots — each is a full state WITHOUT history/moveLog
  moveLog:  []           // [{board, cell}, …] — every move ever played, never pruned; used for replay
}
```

**`history` vs `moveLog`:**
- `history[i]` is a full board/player/forced/moves/mode/winner/overtime snapshot taken *before* move `i+1`. Used by `undo` to rewind state. Snapshots never contain their own `history` or `moveLog` fields, so memory is O(N) not O(N²).
- `moveLog[i]` is the `{board, cell}` pair for move `i` (0-indexed). Never shrunk by undo (undo pops `history`, leaves `moveLog` intact for replay). After N `applyMove` calls, `history.length === N` and `moveLog.length === N`.
- `replay.js` reconstructs game states by calling `createGame(mode)` and replaying `moveLog` entries through `applyMove`, never reading `history`.

### Settings (in-memory, not persisted)

```js
{
  mode:        'classic',
  opponent:    'cpu-medium',    // 'cpu-easy'|'cpu-medium'|'cpu-hard'|'local'
  personality: 'sarcastic-robot',
  soundOn:     true,
  volume:      0.4,
  skipAnim:    false
}
```

### Session Score

```js
{ X: 0, O: 0 }   // incremented on each game win; reset only on page reload
```

---

## Error Handling

| Scenario | Handling |
|---|---|
| `file://` URL detected | `main.js` checks `location.protocol` on load; inserts a full-page overlay with run instructions before mounting the game |
| Illegal cell click | `legalMoves()` check in click handler; `shakeCell()` + status hint; no state mutation |
| Worker crash / timeout | `main.js` sets a 2 s safety timer; if no reply, falls back to a random legal move |
| `AudioContext` blocked | `init()` defers construction to first user gesture; all `play()` calls are no-ops until initialized |
| `sessionStorage` unavailable | `tooltips.js` falls back to in-memory flags; tooltips still work for the session |
| Invalid `mode` argument | `createGame` throws `Error('unknown mode: …')` with the bad value |

---

## CSS Architecture

```
styles/
  tokens.css    — :root custom properties only (colors, easing, durations)
  base.css      — reset, typography, body background, Google Fonts @import
  board.css     — macro grid, mini-board, cell layout; responsive breakpoints
  effects.css   — animation keyframes, glow, particle canvas positioning
  ui.css        — header, status bar, progress bar, buttons, settings panel, footer
```

**Responsive strategy:**

The macro grid uses CSS Grid with `clamp()` sizing:
```css
.macro-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: clamp(4px, 1.5vw, 12px);
  width: min(calc(100vw - 2rem), calc(100vh - 160px), 640px);
}
```
Cells use `aspect-ratio: 1` and `min(44px, …)` to enforce tap targets on mobile.

---

## Title Screen and Mosaic

The title screen is a `<section id="title-screen">` shown before `<section id="game-screen">`. Toggling is done via `display` or `hidden` attribute — not animated width/height.

The mosaic is a 5×5 CSS Grid of `<div class="tile">` elements. Each tile has a `--delay` custom property set inline; a `@keyframes tile-flip` rotates it on `rotateY(180deg)` with staggered delays computed as `(col + row) * 80ms`. On win, `main.js` applies a `.ripple-active` class that re-triggers the keyframe from the winner's tile outward.

---

## Keyboard Navigation

`main.js` maintains `focusBoard` (0–8) and `focusCell` (0–8) cursor state.

| Key | Action |
|---|---|
| Arrow keys | Move `focusCell` within current `focusBoard`; wrap at board edges moves to adjacent board |
| Tab / Shift-Tab | Move `focusBoard` to next/previous unclaimed board |
| Enter / Space | Submit move at `(focusBoard, focusCell)` |
| U | Undo |
| ? | Show tooltips |

A visible focus ring is applied via `[data-focused="true"]` CSS selector (not `:focus` alone, to work with mouse+keyboard mixed input).

---

## Build Order Mapping

The implementation tasks follow the prescribed build order from Requirement 3 and the prompt:

1. **Engine + tests** — `rules.js`, `ai-eval.js`, `engine.test.js`
2. **Static render** — `tokens.css`, `base.css`, `board.css`, `ui.css`, `render.js`, `index.html`
3. **Move flow** — `main.js` (input handling), `animate.js` (placement only), undo, status bar, ghost preview
4. **Full animations** — `effects.css`, `animate.js` (vanish/claim/win), `particles.js`
5. **CPU** — `worker.js`, `ai-eval.js` (search), hint button
6. **Personalities** — `personalities.js`, speech bubble UI
7. **Sound + replay + tooltips + title screen** — `sound.js`, `replay.js`, `tooltips.js`, mosaic
8. **Polish** — accessibility pass, performance pass, `README.md`

---

## Testing Strategy

### Engine unit tests (`node:test`)

Cover every rule as described in Requirement 2. Tests are grouped by concern:

- **Vanishing**: 4th-mark removal, queue length, per-board independence
- **Sending**: forced board set correctly, free choice when claimed
- **Claiming**: three-in-a-row detection, freeze after claim, claim-after-vanish
- **Macro win**: Classic (row/col/diagonal), Quick (any 3)
- **Ending**: all boards claimed, stall cap, overtime
- **Undo**: state restoration
- **No-fill**: prove no board can fill up

### UI / integration tests

Manual and visual inspection. No headless browser framework added (dependency constraint). Key scenarios:
- Full game in both modes (CPU and local 2-player)
- Undo during CPU thinking
- Replay scrubber seek
- Mobile 360 px layout check

### Performance

Target 60 fps on a mid-range phone verified via Chrome DevTools Performance panel. Particle cap (300 objects) enforced by `ParticleSystem` internal free list.

---

## Correctness Properties

The following properties are suitable for property-based testing using a simple generator over `applyMove` call sequences. The testing library is the Node.js built-in `node:test` with a hand-rolled generator (no external PBT library required; at least 100 iterations per property).

---

### Property 1: Per-board queue-length invariant

After any sequence of legal moves, each player's mark-order queue on any single board has length ≤ 3.

```
∀ sequence of N legal moves applied from createGame(mode),
∀ board b ∈ 0..8, ∀ player p ∈ {X, O}:
  state.boards[b].order[p].length ≤ 3
```

**Validates: Requirements 1.3**

---

### Property 2: Claim immutability

Once a board is claimed by a player, no subsequent legal move changes its owner.

```
∀ sequence of moves,
∀ board b where state.boards[b].owner = P at step k:
  state.boards[b].owner = P at all steps > k
```

**Validates: Requirements 1.5, 1.6**

---

### Property 3: Event-order invariant

The `events` array returned by `applyMove` always places event types in the resolution order: `place` appears before `vanish` (if present), `vanish` before `claim` (if present), `claim` before `send`, and `send` before `macroWin`/`stall`/`overtime`.

```
∀ legal move m applied to any reachable state:
  events.indexOf('place') < events.indexOf('vanish')   [if vanish present]
  events.indexOf('vanish') < events.indexOf('claim')   [if claim present]
  events.indexOf('claim') < events.indexOf('send')     [if both present]
  terminal events (macroWin|stall|overtime) always last
```

**Validates: Requirements 1.14, 1.18**

---

### Property 4: Heuristic monotonicity with claimed boards

The `evaluate` function returns a strictly higher score for a state where the subject player has claimed one additional board, all else equal.

```
∀ state S, ∀ player P:
  let S' = S with boards[b].owner = P for one additional board b (not already owned):
  evaluate(S', P) > evaluate(S, P)
```

**Validates: Requirements 9.3**

---

### Property 5: History-length invariant

After N calls to `applyMove` on a game with no winner, both `state.history.length` and `state.moveLog.length` equal N.

```
∀ sequence of N legal moves from createGame(mode) with no terminal event:
  state.history.length = N
  state.moveLog.length = N
```

**Validates: Requirements 1.1, 12.1**

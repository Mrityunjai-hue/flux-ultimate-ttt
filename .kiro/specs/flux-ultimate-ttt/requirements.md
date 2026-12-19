# Requirements Document

## Introduction

FLUX is a polished, single-page web game implementing Ultimate Tic Tac Toe with a vanishing-marks rule. It runs entirely in the browser with no build step, is themed with the AWS Builder visual identity, and targets a demo-quality experience that excels in creativity, visual smoothness, and wow factor when judged at an AWS Student Builder Group event at HBTU Kanpur.

The game supports two players locally or one player versus a CPU opponent. It must feel natural on both desktop and mobile (minimum 360 px wide), look sharp on a projector, and never become frustrating to play.

## Glossary

| Term | Definition |
|---|---|
| **System** | The FLUX application running in a standards-compliant web browser |
| **Macro grid** | The 3×3 grid of mini-boards that makes up the full game board |
| **Mini-board** | One of the nine 3×3 Tic Tac Toe boards inside the macro grid |
| **Cell** | One of the nine positions within a mini-board, indexed 0–8 in row-major order |
| **Board index** | Integer 0–8 identifying a mini-board in the macro grid (row-major) |
| **Mark** | A player's symbol (X or O) placed in a cell |
| **Vanishing rule** | Rule limiting each player to 3 marks per mini-board; the oldest mark is removed when a 4th is placed |
| **Sending rule** | Rule dictating that the cell index played determines which mini-board the opponent must play next |
| **Claimed board** | A mini-board permanently won by a player after they achieve three in a row on it |
| **Free choice** | State where the forced mini-board is already claimed, so the player may play on any unclaimed board |
| **Classic mode** | Win condition: claim three boards in a row (row, column, or diagonal) in the macro grid |
| **Quick mode** | Win condition: first player to claim any three boards wins |
| **Stall cap** | After 60 total moves with no winner, the player with more claimed boards wins |
| **Overtime** | Sudden-death extension triggered when the stall cap ends in a tie on claimed boards |
| **Engine** | Pure-function game logic in `/src/engine/rules.js` with no DOM access |
| **Worker** | Web Worker running the CPU AI search in `/src/ai/worker.js` |
| **Ply** | One half-move (one player's turn); used in undo depth |
| **Ghost preview** | Semi-transparent preview of a mark shown on hover before the move is confirmed |
| **Vanish-warn mark** | The mark highlighted in pink because it is next in the per-board removal queue |
| **CPU personality** | A set of contextual one-liner messages shown by the CPU character bubble |
| **Particle layer** | A `<canvas>` element rendered behind the board, driven by one `requestAnimationFrame` loop |
| **Mosaic** | A 5×5 grid of brand-colored tiles shown on the title screen and in the win animation |
| **EARS** | Easy Approach to Requirements Syntax used to write acceptance criteria |

---

## Requirements

### Requirement 1: Game State and Engine

**User Story:** As a player, I want the game rules to be enforced correctly every turn so that the game is fair and consistent.

#### Acceptance Criteria

1.1 THE System SHALL represent the full game state as a single immutable-style object containing: nine mini-board objects each with a `cells` array of length 9, per-player mark-order queues, and an `owner` field; the current player (`'X'` or `'O'`); the forced board index or `null`; total move count; game mode; winner; overtime flag; and a history array.

1.2 WHEN a player places a mark in a cell, THE System SHALL record the new mark in `cells[cellIndex]` and append the cell index to that player's order queue for that board.

1.3 WHEN a player places a 4th mark on a mini-board, THE System SHALL remove the mark at the head of that player's order queue for that board and clear the corresponding cell before evaluating win conditions.

1.4 WHEN marks are removed under the vanishing rule, THE System SHALL evaluate the win condition using only marks that remain after removal.

1.5 WHEN a player achieves three in a row on a mini-board, THE System SHALL mark that board as claimed by that player and freeze it permanently.

1.6 WHEN a mini-board is claimed, THE System SHALL prevent any further marks from being placed on it.

1.7 WHEN a player plays in cell index `i` of a mini-board, THE System SHALL set the next forced board to board index `i`, unless board `i` is already claimed, in which case THE System SHALL set forced to `null` (free choice).

1.8 WHEN forced is `null`, THE System SHALL allow the current player to place a mark on any cell of any unclaimed mini-board.

1.9 THE System SHALL evaluate the macro win condition in Classic mode as: a player who owns three boards forming a row, column, or diagonal of the macro grid wins.

1.10 THE System SHALL evaluate the macro win condition in Quick mode as: the first player to own any three boards wins.

1.11 WHEN all nine boards are claimed, THE System SHALL declare the player with the greater count of claimed boards the winner.

1.12 WHEN 60 total moves have elapsed without a winner, THE System SHALL check claimed-board counts; if one player leads, that player wins; if counts are equal, THE System SHALL enter Overtime.

1.13 WHILE in Overtime, THE System SHALL declare the next player to claim a board the winner.

1.14 THE System SHALL execute move resolution in this order: (a) place mark, (b) apply vanishing rule, (c) check board claim, (d) set next forced board, (e) check macro win or stall conditions.

1.15 THE System SHALL expose a `createGame(mode)` function that returns a valid initial state for the given mode.

1.16 THE System SHALL expose a `legalMoves(state)` function returning an array of `{board, cell}` objects for all valid moves in the current state.

1.17 THE System SHALL expose a `previewMove(state, move)` function returning `{vanishes, nextForced, claims}` without mutating state.

1.18 THE System SHALL expose an `applyMove(state, move)` function returning `{state, events}` where `events` is an ordered array of typed event objects (`place`, `vanish`, `claim`, `send`, `macroWin`, `overtime`, `stall`).

1.19 THE System SHALL expose an `undo(state, plies)` function that restores the state to `plies` moves ago using the history array.

1.20 THE System SHALL expose a `getOldestMarks(state, player)` function returning the next-to-vanish cell index per board for the given player.

1.21 THE System SHALL keep the Engine free of any DOM access or browser API calls.

---

### Requirement 2: Unit Tests

**User Story:** As a developer, I want automated tests for all engine rules so that regressions are caught immediately.

#### Acceptance Criteria

2.1 THE System SHALL provide a test file at `/tests/engine.test.js` using `node:test` that passes without error when run with `node --test`.

2.2 THE System SHALL include a test verifying that placing a 4th mark on a mini-board removes the oldest mark on that board.

2.3 THE System SHALL include a test verifying that the vanishing rule is applied independently per mini-board (marks on other boards are unaffected).

2.4 THE System SHALL include a test verifying the sending rule (the opponent is forced to the board matching the played cell index).

2.5 THE System SHALL include a test verifying that when the target board is claimed, the opponent gets free choice.

2.6 THE System SHALL include a test verifying that a board can be claimed after the vanishing rule removes a blocking mark.

2.7 THE System SHALL include a test verifying Classic-mode macro win detection.

2.8 THE System SHALL include a test verifying Quick-mode macro win detection.

2.9 THE System SHALL include a test verifying the all-boards-claimed result (most claimed boards wins).

2.10 THE System SHALL include a test verifying that the stall cap triggers after 60 moves.

2.11 THE System SHALL include a test verifying that Overtime activates when the stall cap ends in a tie.

2.12 THE System SHALL include a test verifying that `undo` restores the previous state.

2.13 THE System SHALL include a test verifying that no mini-board can ever be fully filled (proving no draws are possible).

---

### Requirement 3: Project Layout and Delivery

**User Story:** As a developer, I want a clean file structure and a README so that the project is easy to run and understand.

#### Acceptance Criteria

3.1 THE System SHALL organize source files in this layout: `index.html`; `/styles/tokens.css`, `base.css`, `board.css`, `effects.css`, `ui.css`; `/src/engine/rules.js`, `ai-eval.js`; `/src/ai/worker.js`, `personalities.js`; `/src/ui/main.js`, `render.js`, `animate.js`, `particles.js`, `tooltips.js`, `replay.js`; `/src/audio/sound.js`; `/tests/engine.test.js`; `README.md`.

3.2 THE System SHALL deliver all source files as complete, working implementations, not snippets.

3.3 THE System SHALL include a `README.md` containing: how to run the game (`python -m http.server 8080` or `npx serve`), keyboard controls, a rules summary, and a "How it was built with Kiro" section.

3.4 THE System SHALL declare a `<script type="module">` entry point in `index.html` so that ES modules load correctly over HTTP.

3.5 IF the game is opened via `file://` URL, THEN THE System SHALL display a notice instructing the user to serve it over HTTP.

---

### Requirement 4: Visual Theme

**User Story:** As a player, I want the game to look stunning with the AWS Builder identity so that it makes an impression when presented.

#### Acceptance Criteria

4.1 THE System SHALL define all colors, easing curves, and durations as CSS custom properties in `styles/tokens.css` using the values specified: `--bg: #000000`, `--x: #b44dff`, `--o: #6ce04b`, `--pink: #ff4f8b`, `--orange: #ff7a1a`, `--blue: #1a7cff`, and the remaining tokens from the design specification.

4.2 THE System SHALL never hard-code color values in component stylesheets; all colors MUST reference CSS custom properties.

4.3 THE System SHALL load the **Space Grotesk** font (bold) for headings and **IBM Plex Mono** for UI labels, counters, and status text, with system monospace fallbacks, via Google Fonts.

4.4 THE System SHALL render the game on a pure-black (`#000000`) background so it looks sharp on a projector.

4.5 WHEN a mini-board is claimed by X, THE System SHALL collapse it into a flat purple (`--x`) tile bearing a black cross-flower glyph.

4.6 WHEN a mini-board is claimed by O, THE System SHALL collapse it into a flat green (`--o`) tile bearing a black half-circle/dot glyph.

4.7 THE System SHALL distinguish X and O by both color and shape (cross vs ring) so that color is never the only signal.

4.8 THE System SHALL render a 5×5 mosaic of brand-colored tiles as the title screen and idle background, animating them in a slow diagonal-wave flip at low opacity.

4.9 THE System SHALL include a footer styled as a label stack: a white label reading "AWS Student Builder Group" above a purple label reading "HBTU Kanpur", without drawing or reproducing the AWS logo.

4.10 THE System SHALL apply glow effects only to active elements (active board edge, win lines, Overtime pulsing); idle surfaces MUST remain flat.

---

### Requirement 5: Board Layout and Responsiveness

**User Story:** As a player, I want the board to be clearly readable and usable on any screen size from phone to projector.

#### Acceptance Criteria

5.1 THE System SHALL render the macro grid as a 3×3 arrangement of nine mini-boards, with each mini-board containing a 3×3 cell grid.

5.2 THE System SHALL ensure a minimum tap-target size of 44×44 px for every interactive cell on mobile.

5.3 THE System SHALL support viewport widths from 360 px upward without horizontal scrolling or layout overflow.

5.4 THE System SHALL never produce layout shift (CLS) while animations are playing.

5.5 THE System SHALL adapt the board layout for portrait and landscape orientations.

---

### Requirement 6: Move Interaction and Guidance

**User Story:** As a player, I want clear, real-time feedback on where I can play and what will happen, so the game never feels opaque or frustrating.

#### Acceptance Criteria

6.1 THE System SHALL highlight the forced mini-board with a blue edge glow and slight scale increase while it is the active target.

6.2 WHEN forced is `null`, THE System SHALL indicate free choice with a status line reading "Free choice: play anywhere" and no single board highlighted.

6.3 THE System SHALL display a status line above the board describing the current forced board in plain language (e.g., "Play in the top-right board").

6.4 WHEN a player hovers over a legal cell, THE System SHALL show a ghost mark at 35 % opacity and a pink pulse on the mark that would vanish (if any).

6.5 WHEN a player clicks an illegal cell, THE System SHALL animate a horizontal shake on that cell and display a brief hint in the status line.

6.6 THE System SHALL mark the next-to-vanish mark on each board with pink (`--vanish-warn`) coloring and reduced opacity at all times, so it is always visible.

6.7 THE System SHALL show a progress bar tracking total move count toward the 60-move stall cap.

6.8 THE System SHALL show a "Claimed: X N / O N" counter updated after every move.

6.9 WHEN one player is one board claim away from winning, THE System SHALL apply a slow pulse to the status bar as a tension signal.

---

### Requirement 7: Animations

**User Story:** As a player, I want every action to feel alive and satisfying so the game is a joy to watch and play.

#### Acceptance Criteria

7.1 THE System SHALL animate only `transform` and `opacity` properties; width, height, top, left, and box-layout properties MUST NOT be animated.

7.2 THE System SHALL complete all animations within 400 ms, except the board-claim collapse and game-win sequence.

7.3 THE System SHALL never block player input while an animation is playing.

7.4 THE System SHALL draw X and O marks using SVG `stroke-dashoffset` animation so they appear to draw themselves onto the board.

7.5 WHEN a mark is placed, THE System SHALL emit a small shockwave ring expanding outward from the cell.

7.6 WHEN the vanishing rule removes a mark, THE System SHALL dissolve it into particles that fly toward and merge into the newly placed mark.

7.7 WHEN a player plays in cell `i`, THE System SHALL animate a light streak traveling from the played cell to the target mini-board.

7.8 WHEN a mini-board is claimed, THE System SHALL animate a laser line through the winning row, collapse the nine cells inward, bloom a flat color tile with the black glyph, and produce a brief screen shake.

7.9 WHEN the game ends with a winner, THE System SHALL animate: slow zoom-out, the winning macro line lighting up, a full-palette confetti burst, and a mosaic ripple.

7.10 WHEN Overtime begins, THE System SHALL pulse board edges pink and slide in a banner reading "OVERTIME: next claim wins".

7.11 THE System SHALL animate a slow ambient glow pulse and subtle cursor-parallax tilt on the board during idle/active states using CSS 3D perspective.

7.12 THE System SHALL target a steady 60 fps during all animations on a mid-range mobile device.

7.13 THE System SHALL run a single `requestAnimationFrame` loop for the particle layer, capping live particles at approximately 300 and reusing pooled objects.

7.14 THE System SHALL apply `will-change: transform` only on elements that are actively animating.

---

### Requirement 8: Accessibility and Motion Preferences

**User Story:** As a player with motion sensitivity, I want to disable animations without losing functionality.

#### Acceptance Criteria

8.1 THE System SHALL honor the `prefers-reduced-motion` media query by suppressing non-essential animations when it is set.

8.2 THE System SHALL provide a "Skip animations" toggle in the settings panel that suppresses all non-essential animations regardless of system preference.

8.3 WHERE the "Skip animations" setting is active, THE System SHALL still convey all game events through static visual changes (color, glyph, counter updates).

8.4 THE System SHALL support full keyboard navigation: arrow keys to move between cells, Enter to place a mark, Tab to move between boards, and U to trigger undo.

8.5 THE System SHALL ensure that every interactive element is reachable and operable by keyboard alone.

---

### Requirement 9: CPU Opponent

**User Story:** As a solo player, I want a challenging and interesting CPU opponent that never slows down the UI.

#### Acceptance Criteria

9.1 THE System SHALL run all CPU search computation in a Web Worker (`type: 'module'`) so the main thread remains responsive during CPU thinking.

9.2 THE System SHALL implement a depth-limited alpha-beta search with move ordering for the CPU.

9.3 THE System SHALL evaluate positions using: claimed-board count, two-in-a-row threats per board, macro-line potential, mark-vanish timing, and the strategic value of the board the move sends the opponent to.

9.4 THE System SHALL offer three difficulty levels: Easy (random with basic win/block, ~30 % deliberate mistakes), Medium (depth 2, occasional sub-optimal move), and Hard (depth 4, iterative deepening time-boxed to 600 ms).

9.5 THE System SHALL insert a 0.4–0.8 s think delay before displaying the CPU's move so the interaction feels natural.

9.6 THE System SHALL offer three CPU personalities: *Sarcastic Robot*, *Dramatic Rival*, and *Calm Monk*.

9.7 WHEN a CPU personality is active, THE System SHALL display contextual one-liner messages in a speech bubble for: game start, player blunder, CPU claiming a board, player claiming a board, near-loss state, win, and loss.

9.8 THE System SHALL fade each personality speech bubble after 2.5 seconds.

9.9 THE System SHALL keep all personality lines kind and playful, never insulting to the player.

9.10 THE System SHALL provide a Hint button that uses the AI at moderate depth to highlight a good move for the current player.

9.11 WHEN playing against the CPU, THE System SHALL undo both the CPU's last move and the human's last move together, returning to the human's previous turn.

9.12 WHEN playing in local two-player mode, THE System SHALL undo one ply at a time.

---

### Requirement 10: Sound

**User Story:** As a player, I want subtle, synthesized sound effects that add atmosphere without being annoying.

#### Acceptance Criteria

10.1 THE System SHALL synthesize all audio using the Web Audio API with oscillators and gain envelopes; no external audio files are used.

10.2 THE System SHALL produce: a soft tick on mark placement, a filtered-noise whoosh on mark vanish, a rising arpeggio on board claim (pitch rising with the claimer's board count), a fanfare on game win, and a low pulse when Overtime begins.

10.3 THE System SHALL unlock the AudioContext on the first user gesture to comply with browser autoplay policy.

10.4 THE System SHALL provide a master mute button and a volume control, with volume defaulting to a modest level.

---

### Requirement 11: Guided First Game and Tooltips

**User Story:** As a first-time player, I want just-in-time guidance so I learn the unique rules without reading a manual.

#### Acceptance Criteria

11.1 THE System SHALL display a one-time tooltip on the first game reading: "Your move decides where your opponent plays."

11.2 WHEN the first mark vanishes during the first game, THE System SHALL display a one-time tooltip reading: "Your oldest mark on a board vanishes on your 4th move there."

11.3 THE System SHALL show each first-game tooltip at most once per session.

11.4 THE System SHALL provide a "?" button that re-displays all tooltips on demand.

---

### Requirement 12: Replay and Session Scoring

**User Story:** As a player, I want to review completed games and track scores across rounds so the session stays engaging.

#### Acceptance Criteria

12.1 THE System SHALL record every move in the history array during play.

12.2 WHEN a game ends, THE System SHALL offer a "Replay" button that re-animates the full game at 4× speed.

12.3 THE System SHALL provide a scrubber control in Replay mode to seek to any move.

12.4 THE System SHALL maintain a session score tracker counting wins per player across rounds without a page reload.

12.5 WHEN a game ends, THE System SHALL offer a "Rematch" button that starts a new game with the same settings.

---

### Requirement 13: Game Mode and Settings Panel

**User Story:** As a player, I want to configure the game before starting so the experience matches my preference.

#### Acceptance Criteria

13.1 THE System SHALL offer a mode selector with two options: Classic and Quick.

13.2 THE System SHALL offer an opponent selector with options: CPU Easy, CPU Medium, CPU Hard (each with personality choice), and Local 2-Player.

13.3 THE System SHALL provide a settings panel containing: sound on/off, volume slider, and Skip Animations toggle.

13.4 THE System SHALL apply setting changes immediately without requiring a page reload.

---

### Requirement 14: Title Screen

**User Story:** As a player, I want an impressive title screen that sets the visual tone before the game starts.

#### Acceptance Criteria

14.1 THE System SHALL display a title screen before the first game showing the FLUX logo, game subtitle, mode and opponent selectors, and a Start button.

14.2 THE System SHALL animate the title screen background mosaic in a slow diagonal-wave tile-flip at very low opacity.

14.3 WHEN the game ends and the player chooses to replay, THE System SHALL return to the title screen and reset the mosaic animation.

14.4 WHEN the game ends with a winner, THE System SHALL animate the winner's brand-color tiles rippling outward across the full mosaic.

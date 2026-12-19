# FLUX — Ultimate Tic Tac Toe

Ultimate Tic Tac Toe with a **vanishing-marks rule**, built with zero dependencies (plain HTML, CSS, ES modules, Web Worker AI, Web Audio synthesis, and pooled canvas particles) and styled with the AWS Builder identity.

## How to Run

ES modules and Web Workers require HTTP (opening `index.html` over `file://` shows an instructional overlay).

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` in a modern browser.

To run the engine unit and invariant tests:

```bash
node --test
```

## Rules

- **9 mini-boards** arranged in a 3×3 macro grid (cells and boards indexed `0–8`). **X** moves first.
- **Sending rule:** the cell you play chooses which mini-board your opponent must play in next. If that target board is already claimed, your opponent gets **free choice** among unclaimed boards.
- **Per-board vanishing:** each player can have at most **3 marks** on any single mini-board. Placing a 4th mark on that board removes that player's oldest mark there before checking for a claim.
- **Move resolution & event order:** `place → [vanish] → [claim] → send → [macroWin | stall | overtime]`.
- **No draws on mini-boards:** at most 6 marks fit on a 9-cell board, so mini-boards never fill up.
- **Claiming:** three in a row after vanish claims a mini-board permanently as a flat color tile with a black geometric glyph.
- **Modes:**
  - **Classic:** claim 3 mini-boards in a row.
  - **Quick:** first player to claim any 3 mini-boards wins.
- **End conditions:** if all 9 boards are claimed or the **60-move stall cap** is reached, more claimed boards wins. If tied at 60 moves, **Overtime** starts and the next claim wins.

## Deploy (Netlify)

FLUX needs no build step. `netlify.toml` is preconfigured with `publish = "."`.

- **Netlify Drop:** drag `F:\TicTacToe` onto <https://app.netlify.com/drop>
- **CLI:**
  ```powershell
  npx --yes netlify-cli deploy --prod --dir=.
  ```
- **Git:** push to GitHub, then connect the repo in Netlify (build command: blank, publish directory: `.`).

## Controls

- **Mouse / Touch:** hover (or focus) to preview your mark and which mark would vanish in pink; click/tap to place.
- **Keyboard:**
  - `Arrow` keys — move between cells (wraps across adjacent boards)
  - `Tab` / `Shift+Tab` — switch between unclaimed mini-boards
  - `Enter` / `Space` — place mark
  - `U` — undo (unlimited vs CPU, 1 ply in local 2-player)
  - `?` — replay guided tips

## Architecture

- `index.html` — title screen, game shell, `file://` guard, settings drawer, footer (`AWS Student Builder Group` / `HBTU Kanpur`).
- `styles/` — `tokens.css` (all color & motion variables), `base.css`, `board.css`, `effects.css`, `ui.css`.
- `src/engine/` — pure functions with zero DOM access (`rules.js`, `ai-eval.js`).
- `src/ai/` — module Web Worker (`worker.js` with alpha-beta, move ordering, iterative deepening, Easy/Medium/Hard/Hint) and `personalities.js` (`ROBO-X`, `RIVAL`, `MONK`).
- `src/ui/` — `main.js`, `render.js`, `animate.js`, `particles.js` (pooled 300-particle rAF canvas), `tooltips.js`, `replay.js`.
- `src/audio/sound.js` — Web Audio API synthesis (tick, whoosh, rising claim arpeggio, win fanfare, overtime pulse).
- `tests/engine.test.js` — `node:test` suite covering rules, event ordering, history invariants, and 100 seeded random games.

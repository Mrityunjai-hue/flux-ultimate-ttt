# FLUX — Ultimate Tic Tac Toe (Vanishing Marks Edition)

> **Built with Kiro** as part of an **AWS Student Builder Group (SBG), HBTU Kanpur** workshop project.

FLUX takes classic Ultimate Tic Tac Toe and adds a **per-board vanishing-marks twist**: each player can hold at most **3 marks** on any mini-board. Place your 4th mark there and your oldest dissolves into energy particles flying straight into the new mark — so **mini-boards can never fill up and games never stall in a draw.**

Zero frameworks, zero bundlers, zero runtime dependencies. Pure **HTML, CSS, JavaScript ES modules**, a **Web Worker alpha-beta AI**, **Web Audio synthesis**, and a **pooled 300-particle rAF canvas**.

---

## Features

- **Vanishing-Marks Engine (`/src/engine`)** — Pure, DOM-free rules engine with strict event-ordered output (`place → [vanish] → [claim] → send → [macroWin | stall | overtime]`) and immutable history snapshots.
- **Two Game Modes:**
  - **Classic** — claim 3 mini-boards in a row (row, column, or diagonal).
  - **Quick** — first player to claim any 3 mini-boards wins.
- **Stall Cap & Sudden-Death Overtime** — after 60 total moves, more claimed boards wins; ties trigger **Overtime** (next claim wins).
- **Web Worker CPU AI (`/src/ai`)** — alpha-beta search with move ordering and iterative deepening (`Easy`, `Medium`, `Hard`, plus `Hint`), with 2s random-move fallback and 3 playful personalities (**ROBO-X**, **RIVAL**, **MONK**).
- **Customizable Board Designs** — 4 token-driven themes (**Builder Neon**, **Midnight Blueprint**, **Solar Ember**, **High-Contrast Mono**) × 3 tile styles (**Sharp**, **Rounded**, **Glass**), persisted safely in `localStorage`.
- **Signature Visuals & Motion** — `transform`/`opacity`-only 60fps animations, pooled 300-particle canvas, energy-transfer vanish particles, curved Bezier send preview arcs & move comets, gliding active-board focus frame, claim laser + inward collapse, `VANISH CLAIM!` callout, winner mosaic ripple, and full `prefers-reduced-motion` + `Skip animations` support.
- **Playable Title Demo** — tap any cell on the home-screen 3×3 preview grid to test vanishing energy particles before starting a match.
- **Synthesized Web Audio** — tick on place, filtered-noise whoosh on vanish, rising arpeggio on claim, win fanfare, overtime pulse (zero audio files), plus guarded mobile haptic feedback.
- **Replay, Undo & Accessibility** — move-log replay at 4× speed with scrubber, unlimited undo vs CPU (1 ply local 2-player), guided one-time tooltips (`?`), portal-fixed custom dropdowns with live theme swatches (never clipped behind buttons), touch-safe mobile controls with optional **Two-Tap Confirm**, lingering curved opponent-move arc, full keyboard navigation, and portrait/landscape mobile layouts.
- **Heroic `P1 vs P2` Match Intro** — split diagonal Purple (`X`) vs Green (`O`) clash screen with `VS` slam, spark burst, and Web Audio impact hit (skippable on tap/`Enter`, reduced-motion safe).
- **Online Arena & Remote PvP (`/cloudflare` + `/src/net`)** — powered by **Cloudflare Workers + SQLite Durable Objects** (Free plan: never expires, never pauses, zero cold start, `100k req/day`):
  - Live online player directory with random 2-by-2 matchmaking and explicit **`"Not enough players online"`** state for solo/odd players.
  - Friend PvP rooms with 5-char codes, `?room=CODE` invite links, native mobile share, optimistic frame-0 prediction, monotonic `seq`/hash ACK sync, live ping pill, and phone-lock auto-rejoin.

---

## Rules

1. **9 mini-boards** arranged in a 3×3 macro grid (boards and cells indexed `0–8`). **X** moves first.
2. **Sending rule:** the cell you play chooses which mini-board your opponent must play in next. If that board is already claimed, they get **free choice** among unclaimed boards.
3. **Per-board vanishing:** each player can have at most **3 marks** on any single mini-board. Placing a 4th removes that player's oldest mark there **before** checking for a win.
4. **Claiming:** three in a row after vanish claims the mini-board permanently as a flat color tile with a black geometric glyph (cross-flower for X, half-circle + dot for O).
5. **No draws on mini-boards:** at most 6 marks fit on 9 cells, so play always stays dynamic.
6. **End conditions:** Classic (3 claimed boards in a row), Quick (any 3 claimed boards), all 9 claimed (most boards wins), or 60-move stall cap (most boards wins; tie triggers **Overtime** sudden death).

---

## Run Locally

ES modules and Web Workers require HTTP (opening `index.html` over `file://` shows an instructional overlay).

```bash
python -m http.server 8080
```

Open **http://localhost:8080** in your browser.

To run the engine unit & property-based invariant tests (Node.js 20+):

```bash
node --test
```

### Share on Local Wi-Fi

```bash
python -m http.server 8080 --bind 0.0.0.0
```

Check your `IPv4 Address` via `ipconfig` (Windows) and share `http://<IPv4>:8080`.

---

## Deploy

### Netlify (zero build step)
`netlify.toml` is preconfigured with `publish = "."`, security headers, and UTF-8 JS MIME headers.
- **Netlify Drop:** drag this folder onto <https://app.netlify.com/drop>
- **Netlify CLI:**
  ```bash
  npx --yes netlify-cli deploy --prod --dir=.
  ```
- **Git Connect:** connect this GitHub repo in Netlify (leave **Build command** blank, set **Publish directory** to `.`).

### Online Multiplayer Backend (Cloudflare Workers + SQLite Durable Objects)

Free plan never expires, never pauses for inactivity, and has zero cold start.

```bash
cd cloudflare
npx wrangler login
npx wrangler deploy
```

Copy your deployed `https://flux-multiplayer.<subdomain>.workers.dev` URL into `DEFAULT_WS_URL` in `src/net/config.js` (or paste it straight into the Online Arena's **Server Settings** in the browser).

### GitHub Pages
Enable **Settings → Pages → Deploy from branch** (`master`, `/ (root)`).

---

## Controls

- **Mouse / Touch:** hover (desktop) to preview your mark, pink vanish target, `CLAIM` badge, and curved send arc; click or tap to place.
- **Keyboard:**
  - `Arrow` keys — move between cells (wraps across adjacent boards) with live previews
  - `Tab` / `Shift+Tab` — switch between unclaimed mini-boards
  - `Enter` / `Space` — place mark
  - `U` — undo (both plies vs CPU, 1 ply in local 2-player)
  - `?` — replay guided tips
  - `Escape` — close open dropdowns or Settings drawer

---

## Project Structure

```text
├── index.html               # Title screen, game shell, file:// guard, settings, footer
├── netlify.toml             # Zero-build static Netlify config & headers
├── styles/
│   ├── tokens.css           # All colors, 4 themes, tile styles, easing & timing tokens
│   ├── base.css             # Reset, typography, 5x5 mosaic backdrop, canvas layer
│   ├── board.css            # Macro grid, mini-boards, cells, marks, gliding frame, callout
│   ├── effects.css          # Transform/opacity keyframes & reduced-motion rules
│   └── ui.css               # Title hero, HUD, custom dropdowns, drawer, responsive layouts
├── src/
│   ├── engine/
│   │   ├── rules.js         # Pure game state & event-ordered rules (zero DOM)
│   │   └── ai-eval.js       # Heuristic evaluation & alpha-beta move ordering
│   ├── ai/
│   │   ├── worker.js        # ES-module Web Worker AI (Easy / Medium / Hard / Hint)
│   │   └── personalities.js # ROBO-X, RIVAL, and MONK one-liners
│   ├── ui/
│   │   ├── main.js          # Event coordinator, keyboard nav, worker & UI glue
│   │   ├── render.js        # Pure DOM renderer, minimap, mark pips, playable title demo
│   │   ├── animate.js       # Sequenced event timeline, active frame, callouts, mosaic wave
│   │   ├── particles.js     # Pooled 300-particle rAF canvas, Bezier send arcs & comets
│   │   ├── select.js        # Accessible custom dropdown enhancement
│   │   ├── tooltips.js      # Guided one-time tips with sessionStorage fallback
│   │   └── replay.js        # 4x move-log replay engine with scrubber
│   └── audio/
│       └── sound.js         # Web Audio API synthesis (no external files)
└── tests/
    └── engine.test.js       # 42 unit & 100-game seeded property tests (node:test)
```

---

## Credits

- **Built with [Kiro](https://kiro.dev)** during an **AWS Student Builder Group (SBG), HBTU Kanpur** workshop.
- Inspired by the **AWS Builder Center** visual identity (no AWS logo is drawn or reproduced).
- Fonts: **Space Grotesk** and **IBM Plex Mono**.

---

## License

MIT — feel free to fork, remix, and share.

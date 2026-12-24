<div align="center">

![FLUX Banner](https://img.shields.io/badge/FLUX-ULTIMATE%20TIC%20TAC%20TOE-000000?style=for-the-badge&labelColor=b44dff&color=000000)

![Vanishing Marks](https://img.shields.io/badge/RULE-3%20MARKS%20PER%20BOARD-ff4f8b?style=flat-square&labelColor=0b0b10)
![Built With Kiro](https://img.shields.io/badge/BUILT%20WITH-KIRO-b44dff?style=flat-square&labelColor=0b0b10)
![AWS SBG HBTU](https://img.shields.io/badge/AWS%20SBG-HBTU%20KANPUR-6ce04b?style=flat-square&labelColor=0b0b10)
![Zero Dependencies](https://img.shields.io/badge/STACK-PURE%20HTML%20%2F%20CSS%20%2F%20ES%20MODULES-1a7cff?style=flat-square&labelColor=0b0b10)
![Cloudflare Durable Objects](https://img.shields.io/badge/ONLINE-CLOUDFLARE%20WORKERS-ff7a1a?style=flat-square&labelColor=0b0b10)
![Tests Passing](https://img.shields.io/badge/TESTS-51%20%2F%2051%20PASS-6ce04b?style=flat-square&labelColor=0b0b10)

<br />

### **Ultimate Tic Tac Toe where your oldest mark dissolves into energy.**

Play your 4th mark on any mini-board and your oldest vanishes **before** checking for a win — no draws, pure momentum, silky 60fps.

<br />

[![PLAY FLUX LIVE](https://img.shields.io/badge/%E2%96%B6%20%20PLAY%20FLUX%20LIVE-6ce04b?style=for-the-badge&logoColor=000000)](https://mrityunjai-hue.github.io/flux-ultimate-ttt/)
&nbsp;
[![ONLINE ARENA](https://img.shields.io/badge/%E2%9A%A1%20%20ONLINE%20%26%20PVP%20BACKEND-1a7cff?style=for-the-badge&logoColor=ffffff)](https://flux-multiplayer.flux-mj.workers.dev/health)
&nbsp;
[![VIEW SOURCE](https://img.shields.io/badge/SOURCE-GITHUB-b44dff?style=for-the-badge&logo=github&logoColor=ffffff)](https://github.com/Mrityunjai-hue/flux-ultimate-ttt)

<br />

> **Built with [Kiro](https://kiro.dev)** · An **AWS Student Builder Group (SBG), HBTU Kanpur** Workshop Project

</div>

---

## Official FLUX Color System

| Role | Token | Hex | Swatch |
|---|---|---|---|
| Canvas / Background | `--bg` | `#000000` | ![#000000](https://img.shields.io/badge/-%20-000000?style=flat-square) |
| Surface | `--surface` | `#0b0b10` | ![#0b0b10](https://img.shields.io/badge/-%20-0b0b10?style=flat-square) |
| Player **X** (Cross) | `--x` | `#b44dff` | ![#b44dff](https://img.shields.io/badge/-%20-b44dff?style=flat-square) |
| Player **O** (Ring) | `--o` | `#6ce04b` | ![#6ce04b](https://img.shields.io/badge/-%20-6ce04b?style=flat-square) |
| Active Board Glow | `--blue` | `#1a7cff` | ![#1a7cff](https://img.shields.io/badge/-%20-1a7cff?style=flat-square) |
| Next-to-Vanish & Defeat | `--pink` | `#ff4f8b` | ![#ff4f8b](https://img.shields.io/badge/-%20-ff4f8b?style=flat-square) |
| Hint & Send Target | `--orange` | `#ff7a1a` | ![#ff7a1a](https://img.shields.io/badge/-%20-ff7a1a?style=flat-square) |

Fonts: **Space Grotesk** (display & headings) · **IBM Plex Mono** (labels, HUD, counters).  
*(Inspired by the AWS Builder Center identity — zero AWS logo is drawn or reproduced.)*

---

## Key Highlights

- **Per-Board Vanishing Rules (`/src/engine`)** — Pure, DOM-free rules engine with strict event order:
  `place → [vanish] → [claim] → send → [macroWin | stall | overtime]`
- **Online Arena & Remote PvP (`/cloudflare` + `/src/net`)** — Powered by **Cloudflare Workers + SQLite Durable Objects** (Free plan: never expires, never pauses, zero cold starts, WebSocket Hibernation):
  - **Live Online Lobby** showing all online players, random 2-by-2 pairing, and explicit **`"Not enough players online"`** handling for solo/odd players (with instant Play CPU fallback).
  - **Friend PvP Rooms** with 5-char codes, `?room=CODE` invite links, and native mobile Share.
  - **Zero-Delay / Zero-Glitch Sync** with frame-0 optimistic prediction, monotonic `seq` + checksum `hash` ACKs, double-tap lock, live ping badge, `visibilitychange` auto-rejoin, **20s reconnect countdown**, and automatic **Forfeit Victory / Opponent Left** screens.
- **Heroic `P1 vs P2` Intro, Victory & Brutal Defeat Screens** — Diagonal Purple (`X`) vs Green (`O`) clash intro with spark burst and synthesized hit chord (skippable on tap/`Enter`), crown-lit **Victory** screens, and fractured crimson/pink **Defeat** screens (`SHATTERED`, `OBLITERATED`, `DEFEATED`, `OUTFLUXED`) with descending synth sting.
- **Web Worker Alpha-Beta AI (`/src/ai`)** — `Easy`, `Medium`, `Hard` (iterative deepening, 600ms time-box), plus `Hint`, 2s fallback safety timer, and 3 playful personalities (**ROBO-X**, **RIVAL**, **MONK**).
- **Signature Visuals & Motion** — `transform`/`opacity`-only 60fps animations, pooled 300-particle canvas, energy-transfer vanish particles, curved Bezier send arcs & lingering `1.25s` opponent-move trails, gliding `#active-frame`, claim laser + collapse, `VANISH CLAIM!` callout, playable title-screen demo, and `prefers-reduced-motion` + `Skip animations` support.
- **Customizable Board Designs** — 4 themes (**Builder Neon**, **Midnight Blueprint**, **Solar Ember**, **High-Contrast Mono**) × 3 tile styles (**Sharp**, **Rounded**, **Glass**), persisted safely in `localStorage`.
- **Live ELO, Win Streaks & Top-10 Leaderboard** — Persistent **SQLite Durable Objects** rankings reported authoritatively by `RoomDO` (`GET /leaderboard` + live Lobby push), plus local win-streak badge (`3W`) in the HUD.
- **Best-of-3 (BO3) Series & Blitz Turn Fuse** — Optional `Single` / `Best of 3` series tracker with live pips (`● ○`) and optional `10s` / `15s` draining turn fuse (turns pink + ticks in the last 3s, auto-plays a safe legal move at `0`).
- **Web Audio, Replay & Accessibility** — Synthesized sound effects (zero audio files), guarded mobile haptics, 4× move-log replay with scrubber, unlimited undo vs CPU (1 ply local 2-player), portal-fixed custom dropdowns (never clipped), optional **Two-Tap Confirm (touch)**, guided tips (`?`), and portrait/landscape mobile layouts.

---

## Game Rules

| Rule | How It Works |
|---|---|
| **Grid** | 9 mini-boards in a 3×3 macro grid (boards & cells indexed `0–8`). **X** moves first. |
| **Sending** | The cell you play chooses which mini-board the opponent must play in next. If claimed, **free choice** among unclaimed boards. |
| **Vanishing** | Max **3 marks per player per mini-board**. Placing a 4th removes your oldest mark there *before* checking for a claim. |
| **Claiming** | Three in a row (post-vanish) permanently turns the mini-board into a flat color tile with a black geometric glyph. |
| **Classic Mode** | Claim **3 mini-boards in a row** (row, column, or diagonal). |
| **Quick Mode** | First player to claim **any 3 mini-boards** wins. |
| **End / Overtime** | At 9 claimed boards or **60 total moves**, more claimed boards wins. Tied at 60 → **Overtime** (next claim wins). |

---

## Run Locally

```bash
python -m http.server 8080
```

Open **http://localhost:8080** *(ES modules and Web Workers require HTTP; `file://` shows a clear instructions overlay).*

Run all unit & property-based tests (47 tests — Node.js 20+):

```bash
node --test
```

### Share on Local Wi-Fi

```bash
python -m http.server 8080 --bind 0.0.0.0
```

---

## Controls

| Action | Desktop | Mobile |
|---|---|---|
| Move focus / Preview | Hover or `Arrow` keys / `Tab` | Tap *(enable **Two-tap confirm** in Settings to preview before placing)* |
| Place mark | Click or `Enter` / `Space` | Tap cell |
| Undo | `U` or **Undo** button | **Undo** button |
| Guided Tips | `?` key or **?** button | **?** button |
| Close menus / drawers | `Escape` | Tap outside or **Close** |

---

## Architecture

```text
├── index.html                   # Title, game shell, VS & result overlays, lobby, settings, footer
├── netlify.toml                 # Zero-build static Netlify config & headers
├── cloudflare/
│   ├── wrangler.toml            # SQLite Durable Objects config (Free plan)
│   └── src/
│       ├── matchmaker.js        # Pure presence, random pairing, room sync & hash logic
│       └── worker.js            # LobbyDO & RoomDO (WebSocket Hibernation API)
├── styles/
│   ├── tokens.css               # All colors, 4 themes, tile styles & motion tokens
│   ├── base.css                 # Reset, fonts, vivid 5x5 mosaic backdrop, canvas layer
│   ├── board.css                # Macro grid, mini-boards, pips, gliding frame, callout
│   ├── effects.css              # Transform/opacity keyframes & reduced-motion guards
│   └── ui.css                   # Title hero, HUD, portal dropdowns, lobby, VS & result screens
├── src/
│   ├── engine/
│   │   ├── rules.js             # Pure state & event-ordered rules (zero DOM)
│   │   └── ai-eval.js           # Heuristic evaluation & alpha-beta move ordering
│   ├── ai/
│   │   ├── worker.js            # ES-module Web Worker AI (Easy / Medium / Hard / Hint)
│   │   └── personalities.js     # ROBO-X, RIVAL & MONK one-liners
│   ├── net/
│   │   ├── config.js            # Live Cloudflare Worker URL config
│   │   └── client.js            # WebSocket adapter, ping heartbeat & auto-resync
│   ├── ui/
│   │   ├── main.js              # Coordinator, input, online sync & forfeit handling
│   │   ├── render.js            # Pure DOM renderer, minimap, mark pips, playable demo
│   │   ├── animate.js           # Sequenced event timeline, active frame, callouts
│   │   ├── particles.js         # Pooled 300-particle rAF canvas, Bezier arcs & comets
│   │   ├── select.js            # Portal-fixed accessible custom dropdowns
│   │   ├── lobby.js             # Online Arena & Friend PvP modal controller
│   │   ├── vs-screen.js         # Heroic P1 vs P2 clash intro screen
│   │   ├── result-screen.js     # Victory, brutal Defeat & Forfeit Win overlays
│   │   ├── tooltips.js          # One-time guided tips with sessionStorage fallback
│   │   └── replay.js            # 4x move-log replay engine with scrubber
│   └── audio/
│       └── sound.js             # Web Audio API synth (zero external audio files)
└── tests/
    ├── engine.test.js           # 42 rules & 100-game seeded invariant tests
    └── matchmaker.test.js       # 5 matchmaking, room & rematch tests
```

---

## Credits & License

<div align="center">

![AWS Student Builder Group](https://img.shields.io/badge/AWS%20STUDENT%20BUILDER%20GROUP-ffffff?style=for-the-badge&logoColor=000000)
<br />
![HBTU Kanpur](https://img.shields.io/badge/HBTU%20KANPUR-b44dff?style=for-the-badge&logoColor=000000)

<br />

Built with **[Kiro](https://kiro.dev)** · MIT License — fork, remix, and share!

</div>

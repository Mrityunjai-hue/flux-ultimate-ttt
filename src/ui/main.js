/**
 * FLUX — Main UI coordinator.
 * Connects pure engine state/events to render, animations, audio, CPU worker,
 * personalities, tooltips, and replay.
 */

import {
  createGame,
  legalMoves,
  previewMove,
  applyMove,
  undo,
  WIN_LINES,
} from '../engine/rules.js';
import { pickLine } from '../ai/personalities.js';
import {
  BOARD_NAMES,
  buildMosaic,
  buildBoardDom,
  renderState,
  renderMacroWinLine,
} from './render.js';
import { createAnimator } from './animate.js';

// ── State ─────────────────────────────────────────────────────────────────────
const settings = {
  mode: 'classic',
  opponent: 'cpu-medium',
  personality: 'sarcastic-robot',
  soundOn: true,
  volume: 0.4,
  skipAnim: false,
};

const sessionScore = { X: 0, O: 0 };
let state = createGame(settings.mode);
let winLine = null;
let hintMove = null;
let ghostMove = null;
let vanishPreview = null;
let focusBoard = 4;
let focusCell = 4;
let noticeTimer = null;
let bubbleTimer = null;

// CPU worker state
let aiWorker = null;
let aiReqId = 0;
let aiTimeout = null;
let thinkTimer = null;
let cpuThinking = false;
let workerFailed = false;

// ── DOM refs ──────────────────────────────────────────────────────────────────
const mosaicEl = document.getElementById('mosaic');
const titleScreen = document.getElementById('title-screen');
const gameScreen = document.getElementById('game-screen');
const stageWrap = document.getElementById('stage-wrap');
const macroGrid = document.getElementById('macro-grid');
const statusLine = document.getElementById('status-line');
const sessionScoreEl = document.getElementById('session-score');
const noticeBanner = document.getElementById('notice-banner');
const winPanel = document.getElementById('win-panel');
const winTitle = document.getElementById('win-title');
const speechBubble = document.getElementById('speech-bubble');
const speechTag = document.getElementById('speech-tag');
const speechText = document.getElementById('speech-text');
const btnUndo = document.getElementById('btn-undo');
const btnReplayOpen = document.getElementById('btn-replay-open');

const dom = buildBoardDom(macroGrid);
buildMosaic(mosaicEl);
const animator = createAnimator(document.getElementById('fx-canvas'), dom, macroGrid, mosaicEl);

// ── Helpers ───────────────────────────────────────────────────────────────────
function showNotice(msg, ms = 2200) {
  clearTimeout(noticeTimer);
  noticeBanner.textContent = msg;
  noticeBanner.hidden = false;
  noticeTimer = setTimeout(() => {
    noticeBanner.hidden = true;
  }, ms);
}

function speak(trigger) {
  if (!isCpuMode()) return;
  const { name, text } = pickLine(settings.personality, trigger);
  speechTag.textContent = name;
  speechText.textContent = text;
  speechBubble.classList.add('visible');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => {
    speechBubble.classList.remove('visible');
  }, 2500);
}

function isPlayerNearWin() {
  const xOwned = state.boards.filter((b) => b.owner === 'X').length;
  if (state.mode === 'quick') return xOwned === 2;
  return WIN_LINES.some((l) => {
    const owners = l.map((i) => state.boards[i].owner);
    return owners.filter((o) => o === 'X').length === 2 && owners.includes(null);
  });
}

function cpuHasImmediateClaim() {
  return legalMoves(state).some((m) => previewMove(state, m).claims);
}

function isLegal(board, cell) {
  return legalMoves(state).some((m) => m.board === board && m.cell === cell);
}

function isCpuMode() {
  return settings.opponent !== 'local';
}

function isCpuTurn() {
  return isCpuMode() && state.winner === null && state.current === 'O';
}

function cancelPendingAi() {
  aiReqId += 1;
  clearTimeout(aiTimeout);
  clearTimeout(thinkTimer);
  cpuThinking = false;
}

function getWorker() {
  if (workerFailed) return null;
  if (aiWorker) return aiWorker;
  try {
    aiWorker = new Worker(new URL('../ai/worker.js', import.meta.url), { type: 'module' });
    aiWorker.onerror = () => {
      workerFailed = true;
      aiWorker = null;
      showNotice('CPU worker unavailable — using quick fallback.', 2800);
    };
  } catch {
    workerFailed = true;
    showNotice('CPU worker unavailable — using quick fallback.', 2800);
    return null;
  }
  return aiWorker;
}

function randomLegalMove() {
  const moves = legalMoves(state);
  return moves.length ? moves[Math.floor(Math.random() * moves.length)] : null;
}

function packState(s) {
  return {
    boards: s.boards,
    current: s.current,
    forced: s.forced,
    moves: s.moves,
    mode: s.mode,
    winner: s.winner,
    overtime: s.overtime,
    history: [],
    moveLog: [],
  };
}

function scheduleCpuMove() {
  if (!isCpuTurn()) return;
  cancelPendingAi();
  cpuThinking = true;
  const myReq = aiReqId;
  const startTs = performance.now();
  const minDelay = 400 + Math.random() * 400; // 0.4–0.8s think feel
  syncUI();

  const applyWithDelay = (move) => {
    if (myReq !== aiReqId || !isCpuTurn()) return;
    const wait = Math.max(0, minDelay - (performance.now() - startTs));
    thinkTimer = setTimeout(() => {
      if (myReq !== aiReqId || !isCpuTurn()) return;
      cpuThinking = false;
      const chosen = move && isLegal(move.board, move.cell) ? move : randomLegalMove();
      if (chosen) submitMove(chosen.board, chosen.cell, true);
    }, wait);
  };

  const w = getWorker();
  if (!w) {
    applyWithDelay(randomLegalMove());
    return;
  }

  aiTimeout = setTimeout(() => {
    if (myReq !== aiReqId || !isCpuTurn()) return;
    showNotice('CPU timed out — playing fallback move.', 2400);
    applyWithDelay(randomLegalMove());
  }, 2000);

  w.onmessage = (ev) => {
    const data = ev.data || {};
    if (data.reqId !== myReq) return;
    if (data.type === 'move') {
      clearTimeout(aiTimeout);
      applyWithDelay(data.move);
    } else if (data.type === 'hint' && data.move) {
      clearTimeout(aiTimeout);
      hintMove = data.move;
      focusBoard = data.move.board;
      focusCell = data.move.cell;
      showNotice(`Hint: ${BOARD_NAMES[data.move.board]} board, ${BOARD_NAMES[data.move.cell]} cell.`, 2600);
      syncUI();
    }
  };

  w.postMessage({ type: 'search', reqId: myReq, state: packState(state), difficulty: settings.opponent });
}

function requestHint() {
  if (state.winner !== null || isCpuTurn()) return;
  const w = getWorker();
  if (!w) {
    hintMove = randomLegalMove();
    syncUI();
    return;
  }
  const myReq = ++aiReqId;
  clearTimeout(aiTimeout);
  aiTimeout = setTimeout(() => {
    if (myReq !== aiReqId) return;
    hintMove = randomLegalMove();
    showNotice('Hint fallback suggested a legal move.', 2200);
    syncUI();
  }, 2000);
  w.onmessage = (ev) => {
    const data = ev.data || {};
    if (data.reqId !== myReq || data.type !== 'hint') return;
    clearTimeout(aiTimeout);
    if (data.move) {
      hintMove = data.move;
      focusBoard = data.move.board;
      focusCell = data.move.cell;
      showNotice(`Hint: ${BOARD_NAMES[data.move.board]} board, ${BOARD_NAMES[data.move.cell]} cell.`, 2600);
      syncUI();
    }
  };
  w.postMessage({ type: 'hint', reqId: myReq, state: packState(state) });
}

function syncUI() {
  renderState(state, dom, {
    focusBoard,
    focusCell,
    hintMove,
    winLine,
    ghostMove,
    vanishPreview,
  });
  renderMacroWinLine(winLine);
  sessionScoreEl.textContent = `Session X ${sessionScore.X} — ${sessionScore.O} O`;
  btnUndo.disabled = state.history.length === 0;
  btnReplayOpen.disabled = state.moveLog.length === 0;
  document.getElementById('btn-hint').disabled = state.winner !== null || isCpuTurn();
  winPanel.hidden = state.winner === null;
  if (state.winner !== null) {
    winTitle.textContent = `${state.winner} Wins (${state.mode === 'quick' ? 'Quick' : 'Classic'})`;
  } else if (cpuThinking) {
    statusLine.innerHTML = `<span class="turn-o">O</span> is thinking…`;
  }
}

function shakeInvalid(board, cell) {
  const cellEl = dom.cells[board][cell];
  cellEl.classList.remove('invalid');
  void cellEl.offsetWidth;
  cellEl.classList.add('invalid');
  const reason =
    state.winner !== null
      ? 'Match is over — press Rematch.'
      : state.boards[board].owner !== null
        ? 'That board is already claimed.'
        : state.forced !== null && state.forced !== board
          ? `Play in the ${BOARD_NAMES[state.forced]} board.`
          : 'That cell is already occupied.';
  statusLine.textContent = reason;
}

function submitMove(board, cell, fromCpu = false) {
  if (!fromCpu && isCpuTurn()) return false;
  if (!isLegal(board, cell)) {
    shakeInvalid(board, cell);
    return false;
  }

  const result = applyMove(state, { board, cell });
  state = result.state;
  hintMove = null;
  ghostMove = null;
  vanishPreview = null;

  const macroEvt = result.events.find((e) => e.type === 'macroWin');
  if (macroEvt) winLine = macroEvt.winLine;
  if (state.winner !== null) {
    sessionScore[state.winner] += 1;
  }

  if (state.forced !== null) {
    focusBoard = state.forced;
  }
  syncUI();
  animator.play(result.events, settings.skipAnim);

  // Personality reactions (only in CPU mode)
  if (isCpuMode()) {
    const claimEvt = result.events.find((e) => e.type === 'claim');
    if (state.winner === 'O') {
      speak('win');
    } else if (state.winner === 'X') {
      speak('loss');
    } else if (claimEvt && claimEvt.player === 'O') {
      speak('cpuClaim');
    } else if (claimEvt && claimEvt.player === 'X') {
      speak(isPlayerNearWin() ? 'nearLoss' : 'playerClaim');
    } else if (!fromCpu && cpuHasImmediateClaim()) {
      speak('blunder');
    }
  }

  if (isCpuTurn()) scheduleCpuMove();
  return true;
}

function startNewMatch() {
  cancelPendingAi();
  state = createGame(settings.mode);
  winLine = null;
  hintMove = null;
  ghostMove = null;
  vanishPreview = null;
  focusBoard = 4;
  focusCell = 4;
  animator.resetMosaicColors();
  animator.clearParticles();
  document.body.dataset.screen = 'game';
  titleScreen.hidden = true;
  gameScreen.hidden = false;
  syncUI();
  speak('start');
}

function handleUndo() {
  if (state.history.length === 0) return;
  cancelPendingAi();
  const plies = settings.opponent === 'local' ? 1 : state.current === 'O' ? 1 : 2;
  state = undo(state, plies);
  winLine = null;
  hintMove = null;
  ghostMove = null;
  vanishPreview = null;
  animator.resetMosaicColors();
  syncUI();
}

// ── Events ────────────────────────────────────────────────────────────────────
macroGrid.addEventListener('click', (e) => {
  const cellEl = e.target.closest('.cell');
  if (!cellEl) return;
  const b = Number(cellEl.dataset.board);
  const c = Number(cellEl.dataset.cell);
  focusBoard = b;
  focusCell = c;
  submitMove(b, c);
});

macroGrid.addEventListener('pointerover', (e) => {
  const cellEl = e.target.closest('.cell');
  if (!cellEl) return;
  const b = Number(cellEl.dataset.board);
  const c = Number(cellEl.dataset.cell);
  if (!isLegal(b, c)) {
    if (ghostMove || vanishPreview) {
      ghostMove = null;
      vanishPreview = null;
      syncUI();
    }
    return;
  }
  const prev = previewMove(state, { board: b, cell: c });
  ghostMove = { board: b, cell: c };
  vanishPreview = prev.vanishes;
  syncUI();
});

macroGrid.addEventListener('pointerleave', () => {
  if (ghostMove || vanishPreview) {
    ghostMove = null;
    vanishPreview = null;
    syncUI();
  }
});

// Subtle CSS 3D cursor parallax tilt
stageWrap.addEventListener('pointermove', (e) => {
  if (settings.skipAnim || e.pointerType === 'touch') return;
  const rect = stageWrap.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width - 0.5;
  const ny = (e.clientY - rect.top) / rect.height - 0.5;
  macroGrid.style.setProperty('--tilt-x', `${(-ny * 5).toFixed(2)}deg`);
  macroGrid.style.setProperty('--tilt-y', `${(nx * 5).toFixed(2)}deg`);
});

stageWrap.addEventListener('pointerleave', () => {
  macroGrid.style.setProperty('--tilt-x', '0deg');
  macroGrid.style.setProperty('--tilt-y', '0deg');
});

// Keyboard navigation: Arrows, Tab, Enter/Space, U
document.addEventListener('keydown', (e) => {
  if (gameScreen.hidden) return;
  if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;

  const key = e.key;
  if (key === 'u' || key === 'U') {
    e.preventDefault();
    handleUndo();
    return;
  }
  if (key === 'Tab') {
    e.preventDefault();
    const dir = e.shiftKey ? -1 : 1;
    for (let i = 1; i <= 9; i++) {
      const next = (focusBoard + dir * i + 9) % 9;
      if (state.boards[next].owner === null) {
        focusBoard = next;
        break;
      }
    }
    syncUI();
    return;
  }
  if (key === 'ArrowRight' || key === 'ArrowLeft' || key === 'ArrowDown' || key === 'ArrowUp') {
    e.preventDefault();
    let r = Math.floor(focusCell / 3);
    let c = focusCell % 3;
    let br = Math.floor(focusBoard / 3);
    let bc = focusBoard % 3;
    if (key === 'ArrowRight') c += 1;
    if (key === 'ArrowLeft') c -= 1;
    if (key === 'ArrowDown') r += 1;
    if (key === 'ArrowUp') r -= 1;
    if (c > 2) { c = 0; bc = (bc + 1) % 3; }
    if (c < 0) { c = 2; bc = (bc + 2) % 3; }
    if (r > 2) { r = 0; br = (br + 1) % 3; }
    if (r < 0) { r = 2; br = (br + 2) % 3; }
    focusBoard = br * 3 + bc;
    focusCell = r * 3 + c;
    syncUI();
    return;
  }
  if (key === 'Enter' || key === ' ') {
    if (e.target.tagName === 'BUTTON' && e.target !== dom.cells[focusBoard][focusCell]) return;
    e.preventDefault();
    submitMove(focusBoard, focusCell);
  }
});

// Buttons
document.getElementById('btn-start').addEventListener('click', () => {
  settings.mode = document.getElementById('title-mode').value;
  settings.opponent = document.getElementById('title-opponent').value;
  settings.personality = document.getElementById('title-personality').value;
  startNewMatch();
});
document.getElementById('btn-rematch').addEventListener('click', startNewMatch);
document.getElementById('btn-win-rematch').addEventListener('click', startNewMatch);
document.getElementById('btn-undo').addEventListener('click', handleUndo);
document.getElementById('btn-title').addEventListener('click', () => {
  document.body.dataset.screen = 'title';
  gameScreen.hidden = true;
  titleScreen.hidden = false;
});
document.getElementById('btn-hint').addEventListener('click', requestHint);

syncUI();

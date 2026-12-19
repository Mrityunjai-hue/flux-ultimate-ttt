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
import * as sound from '../audio/sound.js';
import { showTooltipOnce, replayAllTooltips } from './tooltips.js';
import {
  initReplay,
  seekReplay,
  toggleReplayPlay,
  stopReplay,
  isReplayActive,
} from './replay.js';
import {
  initCustomSelects,
  syncCustomSelects,
  closeCustomSelects,
} from './select.js';
import {
  BOARD_NAMES,
  buildMosaic,
  buildBoardDom,
  buildMinimap,
  startTitleDemo,
  renderState,
  renderMacroWinLine,
} from './render.js';
import { createAnimator } from './animate.js';

// ── State ─────────────────────────────────────────────────────────────────────
const settings = {
  mode: 'classic',
  opponent: 'cpu-medium',
  personality: 'sarcastic-robot',
  theme: 'builder',
  boardStyle: 'sharp',
  soundOn: true,
  volume: 0.4,
  skipAnim: false,
};

// Restore saved board design safely
try {
  const savedTheme = localStorage.getItem('flux-theme');
  const savedStyle = localStorage.getItem('flux-board-style');
  if (['builder', 'blueprint', 'ember', 'mono'].includes(savedTheme)) settings.theme = savedTheme;
  if (['sharp', 'soft', 'glass'].includes(savedStyle)) settings.boardStyle = savedStyle;
} catch {
  // localStorage unavailable — keep defaults
}

const sessionScore = { X: 0, O: 0 };
let state = createGame(settings.mode);
let winLine = null;
let hintMove = null;
let ghostMove = null;
let vanishPreview = null;
let sendTargetBoard = null;
let sendFreePreview = false;
let claimPreviewMove = null;
let lastMove = null;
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
const btnMute = document.getElementById('btn-mute');
const settingsPanel = document.getElementById('settings-panel');
const settingsScrim = document.getElementById('settings-scrim');
const replayBar = document.getElementById('replay-bar');
const replayScrubber = document.getElementById('replay-scrubber');
const replayLabel = document.getElementById('replay-label');
const btnReplayToggle = document.getElementById('btn-replay-toggle');

let liveStateBackup = null;
let liveWinLineBackup = null;

const dom = buildBoardDom(macroGrid);
const minimapCells = buildMinimap(document.getElementById('macro-minimap'));
buildMosaic(mosaicEl);
const animator = createAnimator(document.getElementById('fx-canvas'), dom, macroGrid, mosaicEl);
startTitleDemo(document.getElementById('title-demo'), (fromEl, toEl, player) => {
  animator.emitVanishTransfer(fromEl, toEl, player, settings.skipAnim);
});
window.addEventListener('resize', () => {
  if (!gameScreen.hidden) animator.updateActiveFrame(state.forced, state.winner !== null);
}, { passive: true });

// ── Helpers ───────────────────────────────────────────────────────────────────
function buzz(pattern) {
  if (settings.skipAnim || !settings.soundOn) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate(pattern); } catch { /* ignore blocked vibration */ }
  }
}

let transitionTimer = null;
function switchScreen(fromEl, toEl, nextScreenName, afterFn) {
  clearTimeout(transitionTimer);
  if (settings.skipAnim) {
    fromEl.hidden = true;
    toEl.hidden = false;
    document.body.dataset.screen = nextScreenName;
    if (afterFn) afterFn();
    return;
  }
  fromEl.classList.remove('screen-entering');
  fromEl.classList.add('screen-leaving');
  transitionTimer = setTimeout(() => {
    fromEl.hidden = true;
    fromEl.classList.remove('screen-leaving');
    document.body.dataset.screen = nextScreenName;
    toEl.hidden = false;
    toEl.classList.remove('screen-entering');
    void toEl.offsetWidth;
    toEl.classList.add('screen-entering');
    if (afterFn) afterFn();
  }, 160);
}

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
  if (isReplayActive() || state.winner !== null || isCpuTurn()) return;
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

function clearPreview() {
  if (
    ghostMove ||
    vanishPreview ||
    sendTargetBoard !== null ||
    sendFreePreview ||
    claimPreviewMove
  ) {
    ghostMove = null;
    vanishPreview = null;
    sendTargetBoard = null;
    sendFreePreview = false;
    claimPreviewMove = null;
    animator.clearPreviewArc();
    return true;
  }
  animator.clearPreviewArc();
  return false;
}

function applyPreview(b, c) {
  if (!isLegal(b, c) || isReplayActive() || isCpuTurn()) {
    if (clearPreview()) syncUI();
    return;
  }
  const prev = previewMove(state, { board: b, cell: c });
  ghostMove = { board: b, cell: c };
  vanishPreview = prev.vanishes;
  sendTargetBoard = prev.nextForced;
  sendFreePreview = prev.nextForced === null;
  claimPreviewMove = prev.claims ? { board: b, cell: c } : null;
  syncUI();
  if (prev.nextForced !== null && prev.nextForced !== b) {
    animator.setPreviewArc(dom.cells[b][c], dom.boards[prev.nextForced], prev.claims, settings.skipAnim);
  } else {
    animator.clearPreviewArc();
  }
}

function syncUI() {
  renderState(state, dom, {
    focusBoard,
    focusCell,
    hintMove,
    winLine,
    ghostMove,
    vanishPreview,
    sendTargetBoard,
    sendFreePreview,
    claimPreviewMove,
    lastMove,
    minimapCells,
  });
  renderMacroWinLine(winLine);
  document.body.dataset.thinking = String(cpuThinking);
  sessionScoreEl.textContent = `Session X ${sessionScore.X} — ${sessionScore.O} O`;
  btnUndo.disabled = state.history.length === 0;
  btnReplayOpen.disabled = state.moveLog.length === 0;
  document.getElementById('btn-hint').disabled = state.winner !== null || isCpuTurn();
  macroGrid.setAttribute('aria-busy', String(cpuThinking));
  if (!gameScreen.hidden) {
    requestAnimationFrame(() => animator.updateActiveFrame(state.forced, state.winner !== null));
  }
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
  buzz([18, 28, 18]);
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

function syncSettingsControls() {
  document.getElementById('set-mode').value = settings.mode;
  document.getElementById('set-opponent').value = settings.opponent;
  document.getElementById('set-personality').value = settings.personality;
  document.getElementById('set-theme').value = settings.theme;
  document.getElementById('title-theme').value = settings.theme;
  document.getElementById('set-board-style').value = settings.boardStyle;
  syncCustomSelects();
  document.body.dataset.theme = settings.theme;
  document.body.dataset.boardStyle = settings.boardStyle;
  try {
    localStorage.setItem('flux-theme', settings.theme);
    localStorage.setItem('flux-board-style', settings.boardStyle);
  } catch {
    // ignore storage errors
  }
  document.getElementById('set-sound').checked = settings.soundOn;
  document.getElementById('set-volume').value = String(settings.volume);
  document.getElementById('set-skip-anim').checked = settings.skipAnim;
  const muteLabel = btnMute.querySelector('.btn-label');
  if (muteLabel) muteLabel.textContent = settings.soundOn ? 'SFX On' : 'Muted';
  btnMute.dataset.muted = String(!settings.soundOn);
  document.body.dataset.skipAnim = String(settings.skipAnim);
  sound.setMuted(!settings.soundOn);
  sound.setVolume(settings.volume);
}

function submitMove(board, cell, fromCpu = false) {
  if (isReplayActive()) return false;
  if (!fromCpu && isCpuTurn()) return false;
  if (!isLegal(board, cell)) {
    shakeInvalid(board, cell);
    return false;
  }

  sound.init();
  const result = applyMove(state, { board, cell });
  state = result.state;
  hintMove = null;
  ghostMove = null;
  vanishPreview = null;
  sendTargetBoard = null;
  sendFreePreview = false;
  claimPreviewMove = null;
  lastMove = { board, cell };
  animator.clearPreviewArc();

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
  sound.playEvents(result.events, state);
  // Subtle mobile haptics synced to engine event types
  if (result.events.some((e) => e.type === 'macroWin' || (e.type === 'stall' && e.winner))) {
    buzz([35, 30, 35, 30, 60]);
  } else if (result.events.some((e) => e.type === 'claim')) {
    buzz([20, 28, 36]);
  } else if (result.events.some((e) => e.type === 'vanish')) {
    buzz([14, 22, 10]);
  } else {
    buzz(9);
  }

  // One-time guided tooltips
  if (!fromCpu && state.moves === 1) {
    showTooltipOnce('send', statusLine);
  }
  if (result.events.some((e) => e.type === 'vanish')) {
    showTooltipOnce('vanish', dom.boards[board]);
  }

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

function enterReplay() {
  if (state.moveLog.length === 0) return;
  cancelPendingAi();
  liveStateBackup = state;
  liveWinLineBackup = winLine;
  replayBar.hidden = false;
  winPanel.hidden = true;
  replayScrubber.max = String(state.moveLog.length);
  initReplay(state.mode, state.moveLog, (repState, repEvents, idx, total, playing) => {
    state = repState;
    const mEvt = repEvents.find((e) => e.type === 'macroWin');
    winLine = mEvt ? mEvt.winLine : null;
    replayScrubber.value = String(idx);
    replayLabel.textContent = `Move ${idx}/${total}`;
    btnReplayToggle.textContent = playing && idx < total ? 'Pause' : 'Play';
    const repLast = idx > 0 ? liveStateBackup?.moveLog?.[idx - 1] ?? null : null;
    renderState(state, dom, { winLine, lastMove: repLast, minimapCells });
    renderMacroWinLine(winLine);
    animator.updateActiveFrame(state.forced, state.winner !== null);
    if (repEvents.length) animator.play(repEvents, settings.skipAnim);
  });
  toggleReplayPlay();
  btnReplayToggle.textContent = 'Pause';
}

function exitReplay() {
  if (!isReplayActive()) return;
  stopReplay();
  replayBar.hidden = true;
  if (liveStateBackup) {
    state = liveStateBackup;
    winLine = liveWinLineBackup;
    liveStateBackup = null;
    liveWinLineBackup = null;
  }
  syncUI();
}

function startNewMatch() {
  sound.init();
  stopReplay();
  replayBar.hidden = true;
  liveStateBackup = null;
  liveWinLineBackup = null;
  cancelPendingAi();
  state = createGame(settings.mode);
  winLine = null;
  hintMove = null;
  ghostMove = null;
  vanishPreview = null;
  sendTargetBoard = null;
  sendFreePreview = false;
  claimPreviewMove = null;
  lastMove = null;
  focusBoard = 4;
  focusCell = 4;
  animator.clearPreviewArc();
  animator.resetMosaicColors();
  animator.clearParticles();
  if (!titleScreen.hidden) {
    switchScreen(titleScreen, gameScreen, 'game', () => {
      syncUI();
      animator.playBoardWaveIn(settings.skipAnim);
      speak('start');
    });
  } else {
    document.body.dataset.screen = 'game';
    gameScreen.hidden = false;
    syncUI();
    animator.playBoardWaveIn(settings.skipAnim);
    speak('start');
  }
}

function handleUndo() {
  if (isReplayActive() || state.history.length === 0) return;
  cancelPendingAi();
  const plies = settings.opponent === 'local' ? 1 : state.current === 'O' ? 1 : 2;
  state = undo(state, plies);
  buzz(12);
  winLine = null;
  hintMove = null;
  ghostMove = null;
  vanishPreview = null;
  sendTargetBoard = null;
  sendFreePreview = false;
  claimPreviewMove = null;
  lastMove = null;
  animator.clearPreviewArc();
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
  applyPreview(Number(cellEl.dataset.board), Number(cellEl.dataset.cell));
});

macroGrid.addEventListener('pointerleave', () => {
  if (clearPreview()) syncUI();
});

// Subtle CSS 3D reactive parallax tilt (works on desktop cursor AND mobile touch drag)
stageWrap.addEventListener('pointermove', (e) => {
  if (settings.skipAnim) return;
  const rect = stageWrap.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width - 0.5;
  const ny = (e.clientY - rect.top) / rect.height - 0.5;
  const strength = e.pointerType === 'touch' ? 7 : 5;
  macroGrid.style.setProperty('--tilt-x', `${(-ny * strength).toFixed(2)}deg`);
  macroGrid.style.setProperty('--tilt-y', `${(nx * strength).toFixed(2)}deg`);
});

const resetStageTilt = () => {
  macroGrid.style.setProperty('--tilt-x', '0deg');
  macroGrid.style.setProperty('--tilt-y', '0deg');
};
stageWrap.addEventListener('pointerleave', resetStageTilt);
stageWrap.addEventListener('pointerup', resetStageTilt);
stageWrap.addEventListener('pointercancel', resetStageTilt);

// Reactive title-screen hero parallax (desktop cursor + mobile touch)
const titleHero = titleScreen.querySelector('.title-hero');
if (titleHero) {
  titleScreen.addEventListener('pointermove', (e) => {
    if (settings.skipAnim) return;
    const rect = titleScreen.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    const strength = e.pointerType === 'touch' ? 8 : 5;
    titleHero.style.setProperty('--hero-tilt-x', `${(-ny * strength).toFixed(2)}deg`);
    titleHero.style.setProperty('--hero-tilt-y', `${(nx * strength).toFixed(2)}deg`);
  });
  const resetHeroTilt = () => {
    titleHero.style.setProperty('--hero-tilt-x', '0deg');
    titleHero.style.setProperty('--hero-tilt-y', '0deg');
  };
  titleScreen.addEventListener('pointerleave', resetHeroTilt);
  titleScreen.addEventListener('pointerup', resetHeroTilt);
  titleScreen.addEventListener('pointercancel', resetHeroTilt);
}

// Universal tactile tap bounce (desktop + mobile touch feedback)
document.addEventListener('pointerdown', (e) => {
  if (settings.skipAnim) return;
  const el = e.target.closest('.chip, .title-demo, .icon-btn, .cselect-trigger');
  if (!el || el.disabled) return;
  el.classList.remove('tap-pop');
  void el.offsetWidth;
  el.classList.add('tap-pop');
});

// Keyboard navigation: Arrows, Tab, Enter/Space, U
document.addEventListener('keydown', (e) => {
  if (gameScreen.hidden) return;
  if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;

  const key = e.key;
  if (key === '?') {
    e.preventDefault();
    replayAllTooltips(statusLine);
    return;
  }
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
    applyPreview(focusBoard, focusCell);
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
    applyPreview(focusBoard, focusCell);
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
  settings.theme = document.getElementById('title-theme').value;
  syncSettingsControls();
  startNewMatch();
});
document.getElementById('title-theme').addEventListener('change', (e) => {
  settings.theme = e.target.value;
  syncSettingsControls();
});
document.getElementById('btn-rematch').addEventListener('click', startNewMatch);
document.getElementById('btn-win-rematch').addEventListener('click', startNewMatch);
document.getElementById('btn-undo').addEventListener('click', handleUndo);
document.getElementById('btn-title').addEventListener('click', () => {
  cancelPendingAi();
  exitReplay();
  animator.clearPreviewArc();
  animator.clearParticles();
  animator.resetMosaicColors();
  switchScreen(gameScreen, titleScreen, 'title');
});
document.getElementById('btn-hint').addEventListener('click', requestHint);

// Sound, Help, Settings
btnMute.addEventListener('click', () => {
  sound.init();
  settings.soundOn = !settings.soundOn;
  syncSettingsControls();
});
document.getElementById('btn-help').addEventListener('click', () => {
  replayAllTooltips(statusLine);
});
let drawerTimer = null;
function openSettings() {
  clearTimeout(drawerTimer);
  syncSettingsControls();
  settingsScrim.hidden = false;
  settingsPanel.hidden = false;
  requestAnimationFrame(() => {
    settingsScrim.classList.add('open');
    settingsPanel.classList.add('open');
  });
}

function closeSettings() {
  closeCustomSelects();
  settingsScrim.classList.remove('open');
  settingsPanel.classList.remove('open');
  clearTimeout(drawerTimer);
  drawerTimer = setTimeout(() => {
    settingsScrim.hidden = true;
    settingsPanel.hidden = true;
  }, 240);
}

document.getElementById('btn-settings').addEventListener('click', openSettings);
document.getElementById('btn-settings-close').addEventListener('click', closeSettings);
settingsScrim.addEventListener('click', closeSettings);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !settingsPanel.hidden) closeSettings();
});
document.getElementById('set-mode').addEventListener('change', (e) => {
  settings.mode = e.target.value;
  document.getElementById('title-mode').value = settings.mode;
  startNewMatch();
});
document.getElementById('set-opponent').addEventListener('change', (e) => {
  settings.opponent = e.target.value;
  document.getElementById('title-opponent').value = settings.opponent;
  cancelPendingAi();
  if (isCpuTurn()) scheduleCpuMove();
  syncUI();
});
document.getElementById('set-personality').addEventListener('change', (e) => {
  settings.personality = e.target.value;
  document.getElementById('title-personality').value = settings.personality;
  if (isCpuMode()) speak('start');
});
document.getElementById('set-theme').addEventListener('change', (e) => {
  settings.theme = e.target.value;
  syncSettingsControls();
});
document.getElementById('set-board-style').addEventListener('change', (e) => {
  settings.boardStyle = e.target.value;
  syncSettingsControls();
});
document.getElementById('set-sound').addEventListener('change', (e) => {
  sound.init();
  settings.soundOn = e.target.checked;
  syncSettingsControls();
});
document.getElementById('set-volume').addEventListener('input', (e) => {
  sound.init();
  settings.volume = Number(e.target.value);
  syncSettingsControls();
});
document.getElementById('set-skip-anim').addEventListener('change', (e) => {
  settings.skipAnim = e.target.checked;
  syncSettingsControls();
});

// Replay controls
btnReplayOpen.addEventListener('click', enterReplay);
document.getElementById('btn-win-replay').addEventListener('click', enterReplay);
document.getElementById('btn-replay-exit').addEventListener('click', exitReplay);
btnReplayToggle.addEventListener('click', () => {
  const nowPlaying = toggleReplayPlay();
  btnReplayToggle.textContent = nowPlaying ? 'Pause' : 'Play';
});
replayScrubber.addEventListener('input', (e) => {
  seekReplay(e.target.value);
});

initCustomSelects();
syncSettingsControls();
syncUI();

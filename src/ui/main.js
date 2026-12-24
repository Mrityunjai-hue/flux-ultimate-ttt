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
import { pickLine, PERSONALITIES, speakAloud, stopSpeech } from '../ai/personalities.js';
import * as sound from '../audio/sound.js';
import { showTooltipOnce, replayAllTooltips, dismissActiveTooltip } from './tooltips.js';
import { showVsScreen } from './vs-screen.js';
import { showResultScreen, hideResultScreen } from './result-screen.js';
import { createNetClient } from '../net/client.js';
import { createLobbyUI } from './lobby.js';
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
  twoTap: false,
  seriesMode: 'single', // 'single' | 'bo3'
  blitzSec: 0, // 0 | 10 | 15
};

// Restore saved board design & preferences safely
let localStreak = 0;
let bestStreak = 0;
const series = { X: 0, O: 0 };

try {
  const savedTheme = localStorage.getItem('flux-theme');
  const savedStyle = localStorage.getItem('flux-board-style');
  const savedTwoTap = localStorage.getItem('flux-two-tap');
  const savedSeries = localStorage.getItem('flux-series');
  const savedBlitz = Number(localStorage.getItem('flux-blitz'));
  const savedStreak = JSON.parse(localStorage.getItem('flux-streak') || '{}');
  if (['builder', 'blueprint', 'ember', 'mono'].includes(savedTheme)) settings.theme = savedTheme;
  if (['sharp', 'soft', 'glass'].includes(savedStyle)) settings.boardStyle = savedStyle;
  if (savedTwoTap === '1') settings.twoTap = true;
  if (savedSeries === 'bo3') settings.seriesMode = 'bo3';
  if (savedBlitz === 10 || savedBlitz === 15) settings.blitzSec = savedBlitz;
  if (typeof savedStreak.streak === 'number') localStreak = savedStreak.streak;
  if (typeof savedStreak.best === 'number') bestStreak = savedStreak.best;
} catch {
  // localStorage unavailable — keep defaults
}

function saveStreak() {
  try {
    localStorage.setItem('flux-streak', JSON.stringify({ streak: localStreak, best: bestStreak }));
  } catch { /* ignore */ }
}

// Blitz turn fuse timer state
const fuseBar = document.getElementById('fuse-bar');
const fuseFill = document.getElementById('fuse-fill');
let fuseRaf = 0;
let fuseDeadline = 0;
let fuseLastWholeSec = -1;

function stopFuse() {
  if (fuseRaf) {
    cancelAnimationFrame(fuseRaf);
    fuseRaf = 0;
  }
  if (fuseBar) {
    fuseBar.hidden = true;
    fuseBar.classList.remove('danger');
  }
}

function canRunFuse() {
  if (!settings.blitzSec || gameScreen.hidden || state.winner !== null) return false;
  if (isReplayActive() || isCpuTurn() || isOnlineWaiting()) return false;
  if (!settingsPanel.hidden) return false;
  const vs = document.getElementById('vs-overlay');
  const res = document.getElementById('result-overlay');
  if ((vs && !vs.hidden) || (res && !res.hidden)) return false;
  const lob = document.getElementById('lobby-panel');
  if (lob && !lob.hidden) return false;
  return true;
}

function startTurnFuse() {
  stopFuse();
  if (!canRunFuse() || !fuseBar || !fuseFill) return;
  const totalMs = settings.blitzSec * 1000;
  fuseDeadline = performance.now() + totalMs;
  fuseLastWholeSec = settings.blitzSec;
  fuseBar.hidden = false;
  fuseFill.style.transform = 'scaleX(1)';

  const tick = (now) => {
    if (!canRunFuse()) {
      stopFuse();
      return;
    }
    const rem = Math.max(0, fuseDeadline - now);
    const frac = rem / totalMs;
    fuseFill.style.transform = `scaleX(${frac.toFixed(4)})`;
    const wholeSec = Math.ceil(rem / 1000);
    if (rem <= 3000) {
      fuseBar.classList.add('danger');
      if (wholeSec < fuseLastWholeSec && wholeSec > 0) {
        sound.play('tick');
      }
    }
    fuseLastWholeSec = wholeSec;
    if (rem <= 0) {
      stopFuse();
      const auto = randomLegalMove();
      if (auto) {
        showNotice("Time's up — auto move!", 1800);
        submitMove(auto.board, auto.cell, false, false);
      }
      return;
    }
    fuseRaf = requestAnimationFrame(tick);
  };
  fuseRaf = requestAnimationFrame(tick);
}

// Online multiplayer state (null when playing Local / CPU)
const net = createNetClient();
let onlineSession = null; // { roomId, role, name, opponentName, seq, awaitingAck, waitingForOpponent, opponentLeft, vsShown }
let armedTapCell = null; // for optional mobile Two-Tap Confirm
let lastPointerType = 'mouse';
let resultTimer = null;
let disconnectTimer = null;
let disconnectCountdown = null;

function clearOnlineTimers() {
  clearTimeout(disconnectTimer);
  clearInterval(disconnectCountdown);
  disconnectTimer = null;
  disconnectCountdown = null;
}

function returnToMenu() {
  stopFuse();
  clearTimeout(resultTimer);
  clearOnlineTimers();
  hideResultScreen();
  cancelPendingAi();
  exitReplay();
  if (onlineSession) {
    net.leaveRoom(true);
    onlineSession = null;
    updatePingBadge(null);
  }
  animator.clearPreviewArc();
  animator.clearParticles();
  animator.resetMosaicColors();
  switchScreen(gameScreen, titleScreen, 'title');
}

function handleOpponentForfeit(wasActiveMatch) {
  if (!onlineSession || onlineSession.opponentLeft) return;
  stopFuse();
  clearOnlineTimers();
  onlineSession.opponentLeft = true;
  onlineSession.awaitingAck = false;
  onlineSession.waitingForOpponent = false;
  const oppName = onlineSession.opponentName || 'Opponent';
  if (wasActiveMatch && state.winner === null) {
    sessionScore[onlineSession.role] += 1;
  }
  syncUI();
  showResultScreen({
    outcome: wasActiveMatch && state.winner === null ? 'forfeit' : 'left',
    winner: onlineSession.role,
    mode: state.mode,
    moves: state.moves,
    countX: state.boards.filter((b) => b.owner === 'X').length,
    countO: state.boards.filter((b) => b.owner === 'O').length,
    sessionText: `vs ${oppName}`,
    opponentLabel: oppName,
    rematchLabel: 'Find New Match',
    replayHidden: state.moveLog.length === 0,
    skipAnim: settings.skipAnim,
    onBurst: (x, y, c, cnt) => animator.burstAt(x, y, c, cnt),
    onRematch: () => {
      net.leaveRoom(false);
      onlineSession = null;
      updatePingBadge(null);
      switchScreen(gameScreen, titleScreen, 'title', () => lobbyUI.open());
    },
    onReplay: () => enterReplay(),
    onViewBoard: () => {},
    onMenu: returnToMenu,
  });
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
const netPingEl = document.getElementById('net-ping');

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

function speak(trigger, forcePreview = false) {
  if (!forcePreview && !isCpuMode()) return;
  const { name, text } = pickLine(settings.personality, trigger);
  speechBubble.dataset.voice = settings.personality;
  speechTag.textContent = name;
  speechText.textContent = text;
  speechBubble.classList.add('visible');
  speakAloud(text, settings.personality, !settings.soundOn);
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => {
    speechBubble.classList.remove('visible');
  }, 3800);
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
  return !onlineSession && settings.opponent !== 'local';
}

function isOnlineWaiting() {
  return Boolean(
    onlineSession && (
      onlineSession.waitingForOpponent ||
      onlineSession.opponentLeft ||
      onlineSession.awaitingAck ||
      state.current !== onlineSession.role
    ),
  );
}

function updatePingBadge(ms) {
  if (!netPingEl) return;
  if (!onlineSession || ms === null || ms === undefined) {
    netPingEl.hidden = true;
    return;
  }
  netPingEl.hidden = false;
  netPingEl.textContent = `${ms}ms`;
  netPingEl.dataset.quality = ms < 80 ? 'good' : ms < 180 ? 'warn' : 'bad';
}

function startOnlineMatch(opts) {
  clearTimeout(resultTimer);
  clearOnlineTimers();
  hideResultScreen();
  cancelPendingAi();
  stopReplay();
  replayBar.hidden = true;
  state = createGame(opts.mode);
  settings.mode = opts.mode;
  winLine = null;
  hintMove = null;
  lastMove = null;
  clearPreview();
  animator.resetMosaicColors();
  animator.clearParticles();

  onlineSession = {
    roomId: opts.roomId,
    role: opts.role,
    name: opts.name,
    opponentName: opts.opponentName || 'Opponent',
    seq: 0,
    awaitingAck: false,
    waitingForOpponent: Boolean(opts.isHostWait),
    vsShown: false,
  };

  document.body.dataset.screen = 'game';
  titleScreen.hidden = true;
  gameScreen.hidden = false;
  syncUI();
  if (opts.isHostWait) {
    showNotice(`Room ${opts.roomId} created — share the code/link and wait for your friend!`, 6000);
  }

  const launchVs = (players) => {
    if (!onlineSession || onlineSession.vsShown) return;
    onlineSession.vsShown = true;
    const pX = players?.find((p) => p.role === 'X')?.name || (onlineSession.role === 'X' ? onlineSession.name : onlineSession.opponentName);
    const pO = players?.find((p) => p.role === 'O')?.name || (onlineSession.role === 'O' ? onlineSession.name : onlineSession.opponentName);
    showVsScreen({
      p1Name: pX,
      p2Name: pO,
      myRole: onlineSession.role,
      mode: state.mode,
      skipAnim: settings.skipAnim,
      onBurst: (x, y, color, cnt) => animator.burstAt(x, y, color, cnt),
      onDone: () => {
        animator.playBoardWaveIn(settings.skipAnim);
        startTurnFuse();
      },
    });
  };

  net.joinRoom({
    roomId: opts.roomId,
    mode: opts.mode,
    name: opts.name,
    role: opts.role,
    onPing: updatePingBadge,
    onError: (err) => {
      showNotice(err || 'Online connection issue.', 3600);
      if (/full|not found/i.test(String(err || ''))) {
        clearOnlineTimers();
        net.leaveRoom(false);
        onlineSession = null;
        updatePingBadge(null);
        switchScreen(gameScreen, titleScreen, 'title', () => lobbyUI.open());
      }
    },
    onClose: () => {
      if (onlineSession && !onlineSession.opponentLeft) {
        showNotice('Connection dropped — return to lobby if it does not recover.', 5000);
      }
    },
    onJoined: (msg) => {
      if (!onlineSession) return;
      onlineSession.role = msg.role;
      onlineSession.seq = msg.seq;
      onlineSession.waitingForOpponent = !msg.started;
      if (msg.state && msg.seq > 0) {
        state = { ...msg.state, history: [] };
      }
      if (msg.started) {
        const opp = msg.players?.find((p) => p.role !== onlineSession.role);
        if (opp) onlineSession.opponentName = opp.name;
        launchVs(msg.players);
      }
      syncUI();
    },
    onRoomReady: (msg) => {
      if (!onlineSession) return;
      clearOnlineTimers();
      onlineSession.waitingForOpponent = false;
      onlineSession.seq = msg.seq;
      const opp = msg.players?.find((p) => p.role !== onlineSession.role);
      if (opp) onlineSession.opponentName = opp.name;
      launchVs(msg.players);
      syncUI();
    },
    onAck: (msg) => {
      if (!onlineSession) return;
      onlineSession.awaitingAck = false;
      onlineSession.seq = msg.seq;
      syncUI();
    },
    onOpponentMove: (msg) => {
      if (!onlineSession) return;
      if (msg.seq <= onlineSession.seq) return; // idempotent guard
      onlineSession.seq = msg.seq;
      submitMove(msg.board, msg.cell, false, true);
    },
    onResync: (msg) => {
      if (!onlineSession || !msg.state) return;
      onlineSession.awaitingAck = false;
      onlineSession.seq = msg.seq;
      state = { ...msg.state, history: [] };
      const log = msg.state.moveLog || [];
      lastMove = log.length ? log[log.length - 1] : null;
      syncUI();
      if (state.winner !== null && document.getElementById('result-overlay')?.hidden) {
        const outcome = state.winner === onlineSession.role ? 'win' : 'lose';
        showResultScreen({
          outcome,
          winner: state.winner,
          mode: state.mode,
          moves: state.moves,
          countX: state.boards.filter((b) => b.owner === 'X').length,
          countO: state.boards.filter((b) => b.owner === 'O').length,
          sessionText: `vs ${onlineSession.opponentName}`,
          opponentLabel: onlineSession.opponentName,
          skipAnim: settings.skipAnim,
          onBurst: (x, y, c, cnt) => animator.burstAt(x, y, c, cnt),
          onRematch: () => startNewMatch(false),
          onReplay: () => enterReplay(),
          onViewBoard: () => {},
          onMenu: returnToMenu,
        });
      }
    },
    onMoveRejected: (msg) => {
      if (!onlineSession) return;
      onlineSession.awaitingAck = false;
      showNotice(msg.error || 'Move synced with server.', 2400);
      syncUI();
    },
    onRematchWaiting: () => {
      showNotice('Opponent requested a rematch — press Rematch to accept!', 4000);
    },
    onRematchStart: (msg) => {
      if (!onlineSession) return;
      hideResultScreen();
      const me = msg.players?.find((p) => p.name === onlineSession.name);
      onlineSession.role = me ? me.role : (onlineSession.role === 'X' ? 'O' : 'X');
      onlineSession.seq = 0;
      onlineSession.awaitingAck = false;
      onlineSession.vsShown = false;
      state = createGame(msg.mode || state.mode);
      winLine = null;
      lastMove = null;
      clearPreview();
      animator.resetMosaicColors();
      animator.clearParticles();
      launchVs(msg.players);
      syncUI();
    },
    onOpponentState: (evtType) => {
      if (!onlineSession || onlineSession.opponentLeft) return;
      if (evtType === 'opponentReconnected') {
        clearOnlineTimers();
        showNotice(`${onlineSession.opponentName} reconnected!`, 2400);
        return;
      }
      if (evtType === 'opponentLeft') {
        handleOpponentForfeit(state.moves > 0 && state.winner === null);
        return;
      }
      if (evtType === 'opponentDisconnected') {
        clearOnlineTimers();
        let secs = 20;
        showNotice(`Opponent disconnected — waiting ${secs}s to reconnect…`, 21000);
        disconnectCountdown = setInterval(() => {
          secs -= 1;
          if (secs > 0) {
            showNotice(`Opponent disconnected — waiting ${secs}s to reconnect…`, 2000);
          }
        }, 1000);
        disconnectTimer = setTimeout(() => {
          handleOpponentForfeit(state.moves > 0 && state.winner === null);
        }, 20000);
      }
    },
  });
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
  if (!isLegal(b, c) || isReplayActive() || isCpuTurn() || isOnlineWaiting()) {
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
  sessionScoreEl.textContent = onlineSession
    ? `Room ${onlineSession.roomId} · You: ${onlineSession.role}`
    : `Session X ${sessionScore.X} — ${sessionScore.O} O`;
  btnUndo.disabled = onlineSession !== null || state.history.length === 0;
  btnReplayOpen.disabled = state.moveLog.length === 0;
  document.getElementById('btn-hint').disabled = onlineSession !== null || state.winner !== null || isCpuTurn();
  macroGrid.setAttribute('aria-busy', String(cpuThinking || Boolean(onlineSession?.awaitingAck)));
  if (!gameScreen.hidden) {
    requestAnimationFrame(() => animator.updateActiveFrame(state.forced, state.winner !== null));
  }
  // Update win-streak badge & Best-of-3 series pips
  const streakEl = document.getElementById('streak-badge');
  if (streakEl) {
    streakEl.hidden = localStreak < 1;
    streakEl.textContent = `${localStreak}W`;
    streakEl.title = `Win streak: ${localStreak} (best: ${bestStreak})`;
  }
  const spEl = document.getElementById('series-pips');
  if (spEl) {
    const showBo3 = settings.seriesMode === 'bo3' && !onlineSession;
    spEl.hidden = !showBo3;
    if (showBo3) {
      document.querySelectorAll('#sp-x i').forEach((dot, i) => dot.classList.toggle('won', i < series.X));
      document.querySelectorAll('#sp-o i').forEach((dot, i) => dot.classList.toggle('won', i < series.O));
    }
  }

  winPanel.hidden = state.winner === null && !onlineSession?.opponentLeft;
  if (onlineSession?.opponentLeft && state.winner === null) {
    winTitle.textContent = state.moves > 0 ? 'Forfeit Victory!' : 'Opponent Left';
  } else if (state.winner !== null) {
    winTitle.textContent = `${state.winner} Wins (${state.mode === 'quick' ? 'Quick' : 'Classic'})`;
  } else if (onlineSession?.waitingForOpponent) {
    statusLine.textContent = `Room ${onlineSession.roomId} — waiting for friend to join…`;
  } else if (onlineSession && state.current !== onlineSession.role) {
    statusLine.textContent = `${onlineSession.opponentName} (${state.current}) to move…`;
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
  document.getElementById('title-mode').value = settings.mode;
  document.getElementById('set-opponent').value = settings.opponent;
  document.getElementById('title-opponent').value = settings.opponent;
  document.getElementById('set-personality').value = settings.personality;
  document.getElementById('title-personality').value = settings.personality;
  document.getElementById('set-theme').value = settings.theme;
  document.getElementById('title-theme').value = settings.theme;
  document.getElementById('set-board-style').value = settings.boardStyle;
  syncCustomSelects();
  // Dim CPU Voice selector when Local 2-Player is selected (not used there)
  const isLocal = settings.opponent === 'local';
  const titleVoiceField = document.getElementById('title-personality')?.closest('.field');
  const setVoiceRow = document.getElementById('set-personality')?.closest('.settings-row');
  if (titleVoiceField) titleVoiceField.style.opacity = isLocal ? '0.45' : '1';
  if (setVoiceRow) setVoiceRow.style.opacity = isLocal ? '0.45' : '1';
  if (!settings.soundOn) stopSpeech();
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
  const twoTapEl = document.getElementById('set-two-tap');
  if (twoTapEl) twoTapEl.checked = settings.twoTap;
  const seriesEl = document.getElementById('set-series');
  const blitzEl = document.getElementById('set-blitz');
  if (seriesEl) seriesEl.value = settings.seriesMode;
  if (blitzEl) blitzEl.value = String(settings.blitzSec);
  syncCustomSelects();
  try {
    localStorage.setItem('flux-two-tap', settings.twoTap ? '1' : '0');
    localStorage.setItem('flux-series', settings.seriesMode);
    localStorage.setItem('flux-blitz', String(settings.blitzSec));
  } catch {
    // ignore storage errors
  }
  const muteLabel = btnMute.querySelector('.btn-label');
  if (muteLabel) muteLabel.textContent = settings.soundOn ? 'SFX On' : 'Muted';
  btnMute.dataset.muted = String(!settings.soundOn);
  document.body.dataset.skipAnim = String(settings.skipAnim);
  sound.setMuted(!settings.soundOn);
  sound.setVolume(settings.volume);
}

function submitMove(board, cell, fromCpu = false, fromRemote = false) {
  if (isReplayActive()) return false;
  if (!fromCpu && !fromRemote && isCpuTurn()) return false;
  if (!fromRemote && onlineSession) {
    if (onlineSession.waitingForOpponent) {
      showNotice('Waiting for your friend to join…', 2000);
      return false;
    }
    if (onlineSession.awaitingAck || state.current !== onlineSession.role) {
      shakeInvalid(board, cell);
      return false;
    }
  }
  if (!isLegal(board, cell)) {
    shakeInvalid(board, cell);
    return false;
  }

  sound.init();
  armedTapCell = null;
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

  if (!fromRemote && onlineSession) {
    onlineSession.awaitingAck = true;
    const nextSeq = onlineSession.seq + 1;
    net.sendMove(nextSeq, board, cell);
  }

  const macroEvt = result.events.find((e) => e.type === 'macroWin');
  if (macroEvt) winLine = macroEvt.winLine;
  const justEnded = state.winner !== null || result.events.some((e) => e.type === 'stall');
  if (state.winner !== null) {
    sessionScore[state.winner] += 1;
  }

  if (state.forced !== null) {
    focusBoard = state.forced;
  }
  syncUI();
  animator.play(result.events, settings.skipAnim, { isOpponentMove: fromCpu || fromRemote });
  sound.playEvents(result.events, state);

  // Schedule cinematic Victory / brutal Defeat screen after win-line & ripple beat
  if (justEnded) {
    stopFuse();
    const endState = state;
    const endOnline = onlineSession;
    const outcome = endState.winner === null
      ? 'draw'
      : endOnline
        ? (endState.winner === endOnline.role ? 'win' : 'lose')
        : isCpuMode()
          ? (endState.winner === 'X' ? 'win' : 'lose')
          : 'pvp';

    // Update persistent win streak (for solo vs CPU & Online matches)
    if (outcome === 'win') {
      localStreak += 1;
      bestStreak = Math.max(bestStreak, localStreak);
      saveStreak();
    } else if (outcome === 'lose') {
      localStreak = 0;
      saveStreak();
    }

    // Best-of-3 series score tracking (local/CPU)
    let bo3Done = false;
    let rematchLbl = null;
    if (settings.seriesMode === 'bo3' && !endOnline && endState.winner) {
      series[endState.winner] += 1;
      if (series[endState.winner] >= 2) {
        bo3Done = true;
        rematchLbl = 'New Series';
      } else {
        rematchLbl = `Next Round (${series.X}–${series.O})`;
      }
      syncUI();
    }

    const oppLabel = endOnline
      ? endOnline.opponentName
      : (PERSONALITIES[settings.personality]?.name || 'CPU');
    const delay = settings.skipAnim ? 120 : 520;
    clearTimeout(resultTimer);
    const endMoves = endState.moves;
    const endWinner = endState.winner;
    resultTimer = setTimeout(() => {
      // Compare winner + move count instead of object identity so online resync never cancels the result screen
      if (state.winner !== endWinner || state.moves !== endMoves) return;
      showResultScreen({
        outcome,
        winner: endState.winner,
        mode: endState.mode,
        moves: endState.moves,
        countX: endState.boards.filter((b) => b.owner === 'X').length,
        countO: endState.boards.filter((b) => b.owner === 'O').length,
        sessionText: bo3Done
          ? `BO3 ${series.X}–${series.O}`
          : localStreak >= 2 && outcome === 'win'
            ? `${localStreak}W Streak`
            : endOnline ? `vs ${endOnline.opponentName}` : sessionScoreEl.textContent,
        opponentLabel: oppLabel,
        rematchLabel: rematchLbl,
        skipAnim: settings.skipAnim,
        onBurst: (x, y, c, cnt) => animator.burstAt(x, y, c, cnt),
        onRematch: () => {
          if (bo3Done) {
            series.X = 0;
            series.O = 0;
          }
          startNewMatch(false);
        },
        onReplay: () => enterReplay(),
        onViewBoard: () => {},
        onMenu: returnToMenu,
      });
    }, delay);
  } else {
    startTurnFuse();
  }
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
    const vanishEvt = result.events.find((e) => e.type === 'vanish');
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
    } else if (vanishEvt) {
      speak('vanish');
    }
  }

  if (isCpuTurn()) scheduleCpuMove();
  return true;
}

function enterReplay() {
  if (state.moveLog.length === 0) return;
  stopFuse();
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

function startNewMatch(showClash = false) {
  sound.init();
  stopFuse();
  clearTimeout(resultTimer);
  clearOnlineTimers();
  hideResultScreen();
  stopReplay();
  if (showClash) {
    series.X = 0;
    series.O = 0;
  }
  replayBar.hidden = true;
  liveStateBackup = null;
  liveWinLineBackup = null;
  cancelPendingAi();
  if (onlineSession) {
    if (onlineSession.opponentLeft) {
      net.leaveRoom(false);
      onlineSession = null;
      updatePingBadge(null);
      switchScreen(gameScreen, titleScreen, 'title', () => lobbyUI.open());
      return;
    }
    if (onlineSession.waitingForOpponent) {
      showNotice('Still waiting for your friend to join…', 2400);
      return;
    }
    net.voteRematch();
    showNotice('Rematch vote sent — waiting for opponent…', 3000);
    return;
  }
  updatePingBadge(null);
  state = createGame(settings.mode);
  winLine = null;
  hintMove = null;
  ghostMove = null;
  vanishPreview = null;
  sendTargetBoard = null;
  sendFreePreview = false;
  claimPreviewMove = null;
  armedTapCell = null;
  lastMove = null;
  focusBoard = 4;
  focusCell = 4;
  animator.clearPreviewArc();
  animator.resetMosaicColors();
  animator.clearParticles();
  const runReveal = () => {
    syncUI();
    if (showClash) {
      const p2 = isCpuMode()
        ? (PERSONALITIES[settings.personality]?.name || 'CPU')
        : 'Player O';
      showVsScreen({
        p1Name: isCpuMode() ? 'You' : 'Player X',
        p2Name: p2,
        myRole: isCpuMode() ? 'X' : null,
        mode: state.mode,
        skipAnim: settings.skipAnim,
        onBurst: (x, y, color, cnt) => animator.burstAt(x, y, color, cnt),
        onDone: () => {
          animator.playBoardWaveIn(settings.skipAnim);
          speak('start');
          startTurnFuse();
        },
      });
    } else {
      animator.playBoardWaveIn(settings.skipAnim);
      speak('start');
      startTurnFuse();
    }
  };
  if (!titleScreen.hidden) {
    switchScreen(titleScreen, gameScreen, 'game', runReveal);
  } else {
    document.body.dataset.screen = 'game';
    gameScreen.hidden = false;
    runReveal();
  }
}

function handleUndo() {
  if (isReplayActive() || state.history.length === 0) return;
  clearTimeout(resultTimer);
  hideResultScreen();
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
  startTurnFuse();
}

// ── Events ────────────────────────────────────────────────────────────────────
macroGrid.addEventListener('pointerdown', (e) => {
  lastPointerType = e.pointerType || 'mouse';
}, { passive: true });

macroGrid.addEventListener('click', (e) => {
  const cellEl = e.target.closest('.cell');
  if (!cellEl) return;
  const b = Number(cellEl.dataset.board);
  const c = Number(cellEl.dataset.cell);
  focusBoard = b;
  focusCell = c;

  // Optional mobile Two-Tap Confirm: first tap previews, second tap places
  if (settings.twoTap && lastPointerType === 'touch' && isLegal(b, c) && !isOnlineWaiting() && !isCpuTurn()) {
    if (!armedTapCell || armedTapCell.board !== b || armedTapCell.cell !== c) {
      armedTapCell = { board: b, cell: c };
      applyPreview(b, c);
      return;
    }
  }
  submitMove(b, c);
});

// Mouse-only hover preview so touch taps never mutate DOM between pointerdown & click
macroGrid.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return;
  const cellEl = e.target.closest('.cell');
  if (!cellEl) return;
  applyPreview(Number(cellEl.dataset.board), Number(cellEl.dataset.cell));
});

macroGrid.addEventListener('pointerleave', (e) => {
  if (e.pointerType !== 'mouse') return;
  if (clearPreview()) syncUI();
});

// CSS 3D parallax tilt (desktop mouse only so touch taps never shift under fingers)
stageWrap.addEventListener('pointermove', (e) => {
  if (settings.skipAnim || e.pointerType !== 'mouse') return;
  const rect = stageWrap.getBoundingClientRect();
  const nx = (e.clientX - rect.left) / rect.width - 0.5;
  const ny = (e.clientY - rect.top) / rect.height - 0.5;
  macroGrid.style.setProperty('--tilt-x', `${(-ny * 5).toFixed(2)}deg`);
  macroGrid.style.setProperty('--tilt-y', `${(nx * 5).toFixed(2)}deg`);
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

// Remove synchronous reflow from pointerdown so mobile tap clicks are never dropped
document.addEventListener('pointerdown', (e) => {
  if (settings.skipAnim || e.pointerType !== 'mouse') return;
  const el = e.target.closest('.chip, .title-demo, .icon-btn, .cselect-trigger');
  if (!el || el.disabled) return;
  el.classList.remove('tap-pop');
  requestAnimationFrame(() => el.classList.add('tap-pop'));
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
  startNewMatch(true);
});
document.getElementById('title-theme').addEventListener('change', (e) => {
  settings.theme = e.target.value;
  syncSettingsControls();
});
document.getElementById('title-opponent').addEventListener('change', (e) => {
  settings.opponent = e.target.value;
  syncSettingsControls();
});
document.getElementById('title-personality').addEventListener('change', (e) => {
  settings.personality = e.target.value;
  syncSettingsControls();
  speak('start', true);
});
const lobbyUI = createLobbyUI({
  net,
  getMode: () => document.getElementById('title-mode').value || settings.mode,
  onPlayCpuFallback: () => {
    settings.opponent = 'cpu-medium';
    syncSettingsControls();
    startNewMatch(true);
  },
  onStartOnlineRoom: startOnlineMatch,
  onOpenChange: (open) => {
    dismissActiveTooltip();
    closeCustomSelects();
    document.body.classList.toggle('scroll-locked', open);
  },
});
document.getElementById('btn-online').addEventListener('click', () => {
  sound.init();
  lobbyUI.open();
});
document.getElementById('btn-rematch').addEventListener('click', () => startNewMatch(false));
document.getElementById('btn-win-rematch').addEventListener('click', () => startNewMatch(false));
document.getElementById('btn-undo').addEventListener('click', handleUndo);
document.getElementById('btn-title').addEventListener('click', returnToMenu);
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
  stopFuse();
  clearTimeout(drawerTimer);
  dismissActiveTooltip();
  closeCustomSelects();
  syncSettingsControls();
  document.body.classList.add('scroll-locked');
  settingsScrim.hidden = false;
  settingsPanel.hidden = false;
  requestAnimationFrame(() => {
    settingsScrim.classList.add('open');
    settingsPanel.classList.add('open');
  });
}

function closeSettings() {
  closeCustomSelects();
  document.body.classList.remove('scroll-locked');
  settingsScrim.classList.remove('open');
  settingsPanel.classList.remove('open');
  clearTimeout(drawerTimer);
  drawerTimer = setTimeout(() => {
    settingsScrim.hidden = true;
    settingsPanel.hidden = true;
    startTurnFuse();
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
  syncSettingsControls();
  speak('start', true);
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
document.getElementById('set-two-tap').addEventListener('change', (e) => {
  settings.twoTap = e.target.checked;
  armedTapCell = null;
  syncSettingsControls();
});
document.getElementById('set-series').addEventListener('change', (e) => {
  settings.seriesMode = e.target.value;
  series.X = 0;
  series.O = 0;
  syncSettingsControls();
  syncUI();
});
document.getElementById('set-blitz').addEventListener('change', (e) => {
  settings.blitzSec = Number(e.target.value) || 0;
  syncSettingsControls();
  if (settings.blitzSec === 0) stopFuse();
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

// Auto-open Online Lobby prefilled when opened via a Friend PvP invite link (?room=CODE)
try {
  const params = new URLSearchParams(window.location.search);
  const inviteCode = params.get('room');
  const inviteMode = params.get('mode');
  if (inviteMode === 'classic' || inviteMode === 'quick') {
    settings.mode = inviteMode;
    document.getElementById('title-mode').value = inviteMode;
    syncSettingsControls();
  }
  if (inviteCode) lobbyUI.open(inviteCode);
} catch {
  // ignore malformed URL params
}

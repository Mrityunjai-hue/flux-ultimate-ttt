/**
 * FLUX — Unique Victory & brutal playful Defeat match-result overlays.
 * Matches the heroic P1 vs P2 clash screen: transform/opacity only,
 * instant View Board / Replay / Rematch actions, reduced-motion safe.
 */

import * as sound from '../audio/sound.js';

const reducedMotionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');

const DEFEAT_TITLES = ['SHATTERED', 'OBLITERATED', 'DEFEATED', 'OUTFLUXED'];
const DEFEAT_LINES = [
  'Your oldest marks still remember that blunder.',
  'Plot armor officially expired right there.',
  'Brutal. Even the vanish rule watched in silence.',
  'That board belongs to history now. Want revenge?',
  'Zero mercy, full chaos. Run it back?',
];

const VICTORY_TITLES = ['VICTORY', 'DOMINANT', 'UNSTOPPABLE'];
const VICTORY_LINES = [
  'Clean execution. Every vanish worked in your favor.',
  'Cold-blooded precision across the ninefold grid.',
  'The board bent to your rhythm. Well played!',
];

let hideTimer = null;

export function hideResultScreen() {
  clearTimeout(hideTimer);
  const overlay = document.getElementById('result-overlay');
  if (!overlay) return;
  overlay.classList.remove('res-active', 'res-win', 'res-lose', 'res-draw', 'res-reduced', 'res-exit');
  overlay.style.opacity = '';
  overlay.hidden = true;
}

export function showResultScreen({
  outcome, // 'win' | 'lose' | 'draw' | 'pvp' | 'forfeit' | 'left'
  winner, // 'X' | 'O' | null
  mode,
  moves,
  countX,
  countO,
  sessionText,
  opponentLabel,
  rematchLabel = null,
  replayHidden = false,
  skipAnim = false,
  onBurst = null,
  onRematch = null,
  onReplay = null,
  onViewBoard = null,
  onMenu = null,
}) {
  const overlay = document.getElementById('result-overlay');
  if (!overlay) return;
  clearTimeout(hideTimer);

  const reduced = Boolean(skipAnim || (reducedMotionMq && reducedMotionMq.matches));
  const titleEl = document.getElementById('res-title');
  const subEl = document.getElementById('res-sub');
  const badgeEl = document.getElementById('res-badge');
  const statsEl = document.getElementById('res-stats');
  const rematchBtn = document.getElementById('btn-res-rematch');
  const replayBtn = document.getElementById('btn-res-replay');
  const viewBtn = document.getElementById('btn-res-view');
  const menuBtn = document.getElementById('btn-res-menu');
  const crownEl = document.getElementById('res-icon-win');
  const crackEl = document.getElementById('res-icon-lose');

  const isLose = outcome === 'lose';
  const isDraw = outcome === 'draw' || outcome === 'left';
  const cls = isLose ? 'res-lose' : isDraw ? 'res-draw' : 'res-win';

  overlay.dataset.winner = winner || 'none';
  overlay.classList.remove('res-win', 'res-lose', 'res-draw', 'res-active', 'res-exit', 'res-reduced');
  overlay.classList.add(cls);
  if (reduced) overlay.classList.add('res-reduced');

  if (crownEl) crownEl.hidden = isLose || isDraw;
  if (crackEl) crackEl.hidden = !isLose;
  replayBtn.hidden = Boolean(replayHidden);

  if (outcome === 'forfeit') {
    titleEl.textContent = 'FORFEIT WIN';
    subEl.textContent = `${opponentLabel || 'Your opponent'} left the match. Victory is yours!`;
    badgeEl.textContent = 'OPPONENT DISCONNECTED';
    rematchBtn.textContent = rematchLabel || 'Find New Match';
  } else if (outcome === 'left') {
    titleEl.textContent = 'OPPONENT LEFT';
    subEl.textContent = `${opponentLabel || 'Your opponent'} exited the room.`;
    badgeEl.textContent = 'ROOM CLOSED';
    rematchBtn.textContent = rematchLabel || 'Find New Match';
  } else if (isLose) {
    titleEl.textContent = DEFEAT_TITLES[Math.floor(Math.random() * DEFEAT_TITLES.length)];
    subEl.textContent = DEFEAT_LINES[Math.floor(Math.random() * DEFEAT_LINES.length)];
    badgeEl.textContent = `CRUSHED BY ${String(opponentLabel || 'OPPONENT').toUpperCase()}`;
    rematchBtn.textContent = rematchLabel || 'Revenge Rematch';
    if (!reduced) sound.play('defeat');
  } else if (isDraw) {
    titleEl.textContent = 'STALEMATE';
    subEl.textContent = 'All nine gardens fought to an exact deadlock.';
    badgeEl.textContent = `${mode === 'quick' ? 'QUICK' : 'CLASSIC'} · TIED`;
    rematchBtn.textContent = rematchLabel || 'Rematch';
  } else if (outcome === 'pvp') {
    titleEl.textContent = `${winner} WINS`;
    subEl.textContent = `Player ${winner} sealed the grid in ${moves} moves.`;
    badgeEl.textContent = `${mode === 'quick' ? 'QUICK' : 'CLASSIC'} · LOCAL PVP`;
    rematchBtn.textContent = rematchLabel || 'Rematch';
  } else {
    titleEl.textContent = VICTORY_TITLES[Math.floor(Math.random() * VICTORY_TITLES.length)];
    subEl.textContent = VICTORY_LINES[Math.floor(Math.random() * VICTORY_LINES.length)];
    badgeEl.textContent = `${mode === 'quick' ? 'QUICK' : 'CLASSIC'} · ${winner} TRIUMPHS`;
    rematchBtn.textContent = rematchLabel || 'Play Again';
  }

  statsEl.innerHTML = '';
  const items = [
    ['Claimed', `${countX}–${countO}`],
    ['Moves', `${moves}/60`],
    ['Session', sessionText.replace(/^Session\s+/i, '')],
  ];
  for (const [label, val] of items) {
    const box = document.createElement('div');
    box.className = 'res-stat';
    const l = document.createElement('span');
    l.textContent = label;
    const v = document.createElement('strong');
    v.textContent = val;
    box.append(l, v);
    statsEl.append(box);
  }

  const dismiss = (cb) => {
    overlay.classList.add('res-exit');
    hideTimer = setTimeout(() => {
      hideResultScreen();
      if (cb) cb();
    }, reduced ? 40 : 200);
  };

  rematchBtn.onclick = () => dismiss(onRematch);
  replayBtn.onclick = () => dismiss(onReplay);
  viewBtn.onclick = () => dismiss(onViewBoard);
  if (menuBtn) menuBtn.onclick = () => dismiss(onMenu);

  overlay.hidden = false;
  overlay.style.opacity = '1';
  void overlay.offsetWidth;
  overlay.classList.add('res-active');

  if (!reduced && onBurst) {
    if (isLose) {
      onBurst(window.innerWidth * 0.5, window.innerHeight * 0.45, '--pink', 32);
      onBurst(window.innerWidth * 0.42, window.innerHeight * 0.52, '--crimson', 20);
    } else if (!isDraw) {
      onBurst(window.innerWidth * 0.5, window.innerHeight * 0.42, winner === 'X' ? '--x' : '--o', 36);
      onBurst(window.innerWidth * 0.5, window.innerHeight * 0.42, '--text', 20);
    }
  }
}

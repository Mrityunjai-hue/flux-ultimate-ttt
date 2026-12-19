/**
 * FLUX — Pure DOM renderer for board state, HUD, marks, claimed tiles, and mosaic.
 * Never animates directly; sets data attributes and classes driven by GameState.
 */

import { WIN_LINES, getOldestMarks } from '../engine/rules.js';

export const BOARD_NAMES = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

const MOSAIC_COLORS = [
  'var(--x)',
  'var(--o)',
  'var(--pink)',
  'var(--orange)',
  'var(--blue)',
  'var(--navy)',
  'var(--deep-violet)',
  'var(--crimson)',
  'var(--rust)',
  'var(--olive)',
];

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Create an inline SVG element for X (cross) or O (ring). */
export function createMarkSvg(player, extraClass = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('mark-svg', player.toLowerCase());
  if (extraClass) svg.classList.add(extraClass);

  if (player === 'X') {
    const p1 = document.createElementNS(SVG_NS, 'path');
    p1.setAttribute('d', 'M20 20 L80 80');
    p1.style.setProperty('--dash', '90');
    const p2 = document.createElementNS(SVG_NS, 'path');
    p2.setAttribute('d', 'M80 20 L20 80');
    p2.style.setProperty('--dash', '90');
    svg.append(p1, p2);
  } else {
    const c = document.createElementNS(SVG_NS, 'circle');
    c.setAttribute('cx', '50');
    c.setAttribute('cy', '50');
    c.setAttribute('r', '31');
    c.style.setProperty('--dash', '196');
    svg.append(c);
  }
  return svg;
}

/** Black geometric glyph rendered on a claimed board tile. */
function createClaimGlyph(player) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('claim-glyph');

  if (player === 'X') {
    // Cross-flower: four bold geometric petals meeting at the center
    const d = [
      'M50 50 C42 36 30 22 40 12 C48 4 52 4 60 12 C70 22 58 36 50 50 Z',
      'M50 50 C64 42 78 30 88 40 C96 48 96 52 88 60 C78 70 64 58 50 50 Z',
      'M50 50 C58 64 70 78 60 88 C52 96 48 96 40 88 C30 78 42 64 50 50 Z',
      'M50 50 C36 58 22 70 12 60 C4 52 4 48 12 40 C22 30 36 42 50 50 Z',
    ].join(' ');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  } else {
    // Half-circle + dot
    const semi = document.createElementNS(SVG_NS, 'path');
    semi.setAttribute('d', 'M14 54 A36 36 0 0 1 86 54 Z');
    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', '50');
    dot.setAttribute('cy', '74');
    dot.setAttribute('r', '11');
    svg.append(semi, dot);
  }
  return svg;
}

/** Build the 5x5 background mosaic tiles once. */
export function buildMosaic(mosaicEl) {
  mosaicEl.innerHTML = '';
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const tile = document.createElement('div');
      tile.className = 'mosaic-tile';
      tile.dataset.row = String(row);
      tile.dataset.col = String(col);
      tile.style.setProperty('--tile-color', MOSAIC_COLORS[(row * 3 + col * 2) % MOSAIC_COLORS.length]);
      tile.style.setProperty('--delay', `${(row + col) * 260}ms`);
      mosaicEl.append(tile);
    }
  }
}

/** Build the 9 mini-boards × 9 cells DOM tree once and return lookup maps. */
export function buildBoardDom(macroGrid) {
  macroGrid.innerHTML = '';
  const boards = [];
  const cells = [];

  for (let b = 0; b < 9; b++) {
    const boardEl = document.createElement('div');
    boardEl.className = 'mini-board';
    boardEl.dataset.board = String(b);
    boardEl.dataset.owner = 'null';
    boardEl.dataset.active = 'true';
    boardEl.setAttribute('role', 'rowgroup');
    boardEl.setAttribute('aria-label', `${BOARD_NAMES[b]} mini-board`);

    const boardCells = [];
    for (let c = 0; c < 9; c++) {
      const cellEl = document.createElement('button');
      cellEl.type = 'button';
      cellEl.className = 'cell';
      cellEl.dataset.board = String(b);
      cellEl.dataset.cell = String(c);
      cellEl.dataset.mark = 'null';
      cellEl.dataset.vanishWarn = 'false';
      cellEl.dataset.ghost = 'false';
      cellEl.setAttribute('aria-label', `${BOARD_NAMES[b]} board, ${BOARD_NAMES[c]} cell, empty`);
      boardEl.append(cellEl);
      boardCells.push(cellEl);
    }

    const laserSvg = document.createElementNS(SVG_NS, 'svg');
    laserSvg.setAttribute('viewBox', '0 0 100 100');
    laserSvg.setAttribute('aria-hidden', 'true');
    laserSvg.classList.add('laser-svg');
    const line = document.createElementNS(SVG_NS, 'line');
    laserSvg.append(line);

    const claimTile = document.createElement('div');
    claimTile.className = 'claim-tile';
    claimTile.setAttribute('aria-hidden', 'true');

    boardEl.append(laserSvg, claimTile);
    macroGrid.append(boardEl);
    boards.push(boardEl);
    cells.push(boardCells);
  }

  return { boards, cells };
}

/** True if player is one mini-board claim away from winning in the current mode. */
function isOneClaimFromWin(state, player) {
  const owned = state.boards.filter((b) => b.owner === player).length;
  if (state.mode === 'quick') return owned === 2;
  return WIN_LINES.some((line) => {
    const owners = line.map((i) => state.boards[i].owner);
    return owners.filter((o) => o === player).length === 2 && owners.includes(null);
  });
}

/** Render full GameState onto DOM without breaking in-progress animations. */
export function renderState(state, dom, opts = {}) {
  const {
    focusBoard = null,
    focusCell = null,
    hintMove = null,
    winLine = null,
    ghostMove = null,
    vanishPreview = null,
  } = opts;

  const isFree = state.forced === null && state.winner === null;
  document.body.dataset.freeChoice = String(isFree);
  document.body.dataset.overtime = String(state.overtime && state.winner === null);
  document.body.dataset.won = String(state.winner !== null);

  const oldestX = getOldestMarks(state, 'X');
  const oldestO = getOldestMarks(state, 'O');

  for (let b = 0; b < 9; b++) {
    const board = state.boards[b];
    const boardEl = dom.boards[b];
    const ownerStr = board.owner ?? 'null';
    const isActive =
      state.winner === null &&
      board.owner === null &&
      (state.forced === null || state.forced === b);

    boardEl.dataset.owner = ownerStr;
    boardEl.dataset.active = String(isActive);
    boardEl.dataset.macroWin = String(Boolean(winLine && winLine.includes(b)));

    const claimTile = boardEl.querySelector('.claim-tile');
    if (board.owner !== null && claimTile.dataset.glyph !== board.owner) {
      claimTile.innerHTML = '';
      claimTile.append(createClaimGlyph(board.owner));
      claimTile.dataset.glyph = board.owner;
    } else if (board.owner === null && claimTile.dataset.glyph) {
      claimTile.innerHTML = '';
      delete claimTile.dataset.glyph;
    }

    for (let c = 0; c < 9; c++) {
      const cellEl = dom.cells[b][c];
      const mark = board.cells[c];
      const prevMark = cellEl.dataset.mark;
      const isGhost =
        mark === null &&
        ghostMove &&
        ghostMove.board === b &&
        ghostMove.cell === c;

      cellEl.dataset.mark = mark ?? 'null';
      cellEl.dataset.ghost = String(Boolean(isGhost));

      const warnX = mark === 'X' && oldestX[b] === c;
      const warnO = mark === 'O' && oldestO[b] === c;
      cellEl.dataset.vanishWarn = String(warnX || warnO);

      const isVanishPreview = Boolean(
        vanishPreview && vanishPreview.board === b && vanishPreview.cell === c,
      );
      cellEl.dataset.vanishPreview = String(isVanishPreview);

      const isHint = Boolean(hintMove && hintMove.board === b && hintMove.cell === c);
      cellEl.dataset.hint = String(isHint);

      const isFocused = focusBoard === b && focusCell === c;
      cellEl.dataset.focused = String(isFocused);

      // Update mark SVG only when mark or ghost status actually changed
      if (mark !== null) {
        if (prevMark !== mark || !cellEl.querySelector('.mark-svg') || cellEl.querySelector('.ghost-svg')) {
          cellEl.innerHTML = '';
          cellEl.append(createMarkSvg(mark));
        }
      } else if (isGhost) {
        if (!cellEl.querySelector('.ghost-svg')) {
          cellEl.innerHTML = '';
          cellEl.append(createMarkSvg(state.current, 'ghost-svg'));
        }
      } else if (cellEl.firstChild) {
        cellEl.innerHTML = '';
      }

      const warnLabel = warnX || warnO ? ', next to vanish' : '';
      const markLabel = mark ? `marked ${mark}${warnLabel}` : 'empty';
      cellEl.setAttribute('aria-label', `${BOARD_NAMES[b]} board, ${BOARD_NAMES[c]} cell, ${markLabel}`);
      cellEl.disabled = board.owner !== null;
    }
  }

  // HUD counters
  const countX = state.boards.filter((b) => b.owner === 'X').length;
  const countO = state.boards.filter((b) => b.owner === 'O').length;
  document.getElementById('count-x').textContent = String(countX);
  document.getElementById('count-o').textContent = String(countO);
  document.getElementById('stat-x').classList.toggle('pulse-alert', state.winner === null && isOneClaimFromWin(state, 'X'));
  document.getElementById('stat-o').classList.toggle('pulse-alert', state.winner === null && isOneClaimFromWin(state, 'O'));

  document.getElementById('mode-badge').textContent = state.mode === 'quick' ? 'Quick' : 'Classic';
  document.getElementById('move-counter').textContent = `${state.moves}/60`;
  document.getElementById('progress-fill').style.transform = `scaleX(${Math.min(1, state.moves / 60)})`;

  // Overtime banner
  document.getElementById('overtime-banner').hidden = !(state.overtime && state.winner === null);

  // Status line
  const statusEl = document.getElementById('status-line');
  if (state.winner !== null) {
    const cls = state.winner === 'X' ? 'turn-x' : 'turn-o';
    statusEl.innerHTML = `<span class="${cls}">${state.winner}</span> wins the match!`;
  } else {
    const cls = state.current === 'X' ? 'turn-x' : 'turn-o';
    const dest =
      state.forced === null
        ? 'Free choice: play anywhere'
        : `Play in the ${BOARD_NAMES[state.forced]} board`;
    statusEl.innerHTML = `<span class="${cls}">${state.current}</span> to move — ${dest}`;
  }
}

/** Draw/hide the SVG line across the winning macro boards. */
export function renderMacroWinLine(winLine) {
  const lineEl = document.getElementById('macro-win-line');
  const isAligned =
    winLine &&
    winLine.length === 3 &&
    WIN_LINES.some((l) => l[0] === winLine[0] && l[1] === winLine[1] && l[2] === winLine[2]);
  if (!isAligned) {
    lineEl.setAttribute('hidden', '');
    return;
  }
  const center = (idx) => [(idx % 3) * 100 + 50, Math.floor(idx / 3) * 100 + 50];
  const [x1, y1] = center(winLine[0]);
  const [x2, y2] = center(winLine[2]);
  lineEl.setAttribute('x1', String(x1));
  lineEl.setAttribute('y1', String(y1));
  lineEl.setAttribute('x2', String(x2));
  lineEl.setAttribute('y2', String(y2));
  lineEl.removeAttribute('hidden');
}

/**
 * FLUX — Sequenced event-driven animation coordinator.
 * Consumes ordered engine events[] only; animates transform, opacity, and
 * the single pooled rAF canvas; never blocks user input.
 */

import { ParticleSystem } from './particles.js';
import { createMarkSvg } from './render.js';

const reducedMotionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');

function getVarColor(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#ffffff';
}

function centerOf(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function cellCoordInBoard(cellIdx) {
  const col = cellIdx % 3;
  const row = Math.floor(cellIdx / 3);
  return { x: col * 33.33 + 16.66, y: row * 33.33 + 16.66 };
}

export function createAnimator(canvas, dom, macroGrid, mosaicEl) {
  const particles = new ParticleSystem(canvas);
  const calloutEl = document.getElementById('callout-badge');
  const activeFrame = document.getElementById('active-frame');
  let timers = [];
  let calloutTimer = null;

  function shouldSkip(skipFlag) {
    return Boolean(skipFlag || (reducedMotionMq && reducedMotionMq.matches));
  }

  function schedule(fn, delayMs) {
    if (delayMs <= 0) {
      fn();
      return;
    }
    const id = setTimeout(() => {
      timers = timers.filter((t) => t !== id);
      fn();
    }, delayMs);
    timers.push(id);
  }

  function clearTimers() {
    timers.forEach((id) => clearTimeout(id));
    timers = [];
  }

  function showCallout(text, colorVar) {
    if (!calloutEl) return;
    clearTimeout(calloutTimer);
    calloutEl.textContent = text;
    calloutEl.style.setProperty('--callout-color', `var(${colorVar})`);
    calloutEl.hidden = false;
    calloutEl.classList.remove('pop');
    void calloutEl.offsetWidth;
    calloutEl.classList.add('pop');
    calloutTimer = setTimeout(() => {
      calloutEl.hidden = true;
    }, 820);
  }

  function spawnShockwave(cellEl, color) {
    const ring = document.createElement('span');
    ring.className = 'shockwave';
    ring.style.setProperty('--wave-color', color);
    cellEl.append(ring);
    setTimeout(() => ring.remove(), 360);
  }

  function fireClaimLaser(boardEl, winLine) {
    const laserSvg = boardEl.querySelector('.laser-svg');
    const line = laserSvg.querySelector('line');
    const p0 = cellCoordInBoard(winLine[0]);
    const p2 = cellCoordInBoard(winLine[2]);
    line.setAttribute('x1', String(p0.x));
    line.setAttribute('y1', String(p0.y));
    line.setAttribute('x2', String(p2.x));
    line.setAttribute('y2', String(p2.y));
    laserSvg.classList.remove('firing');
    void laserSvg.offsetWidth;
    laserSvg.classList.add('firing');
    setTimeout(() => laserSvg.classList.remove('firing'), 420);
  }

  function triggerMosaicRipple(winner) {
    const color = winner === 'X' ? 'var(--x)' : 'var(--o)';
    const tiles = mosaicEl.querySelectorAll('.mosaic-tile');
    mosaicEl.classList.remove('ripple-active');
    void mosaicEl.offsetWidth;
    tiles.forEach((tile) => {
      const r = Number(tile.dataset.row);
      const c = Number(tile.dataset.col);
      const dist = Math.hypot(r - 2, c - 2);
      tile.style.setProperty('--tile-color', color);
      tile.style.setProperty('--ripple-delay', `${Math.round(dist * 140)}ms`);
    });
    mosaicEl.classList.add('ripple-active');
  }

  function resetMosaicColors() {
    const palette = [
      'var(--x)', 'var(--o)', 'var(--pink)', 'var(--orange)', 'var(--blue)',
      'var(--navy)', 'var(--deep-violet)', 'var(--crimson)', 'var(--rust)', 'var(--olive)',
    ];
    mosaicEl.classList.remove('ripple-active');
    mosaicEl.querySelectorAll('.mosaic-tile').forEach((tile) => {
      const r = Number(tile.dataset.row);
      const c = Number(tile.dataset.col);
      tile.style.setProperty('--tile-color', palette[(r * 3 + c * 2) % palette.length]);
    });
    macroGrid.style.setProperty('--win-scale', '1');
  }

  /** Glide the single glowing focus frame smoothly onto the forced mini-board. */
  function updateActiveFrame(forcedBoard, isGameOver) {
    if (!activeFrame) return;
    if (forcedBoard === null || isGameOver) {
      activeFrame.style.opacity = '0';
      return;
    }
    const target = dom.boards[forcedBoard];
    if (!target) return;
    const x = target.offsetLeft;
    const y = target.offsetTop;
    const w = target.offsetWidth;
    const h = target.offsetHeight;
    if (w === 0 || h === 0) return;
    activeFrame.style.width = `${w}px`;
    activeFrame.style.height = `${h}px`;
    activeFrame.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    activeFrame.style.opacity = '1';
  }

  /** Trigger a subtle staggered 9-board entrance wave when starting a match. */
  function playBoardWaveIn(skipFlag = false) {
    if (shouldSkip(skipFlag)) return;
    dom.boards.forEach((bEl, idx) => {
      const r = Math.floor(idx / 3);
      const c = idx % 3;
      bEl.style.setProperty('--wave-delay', `${(r + c) * 45}ms`);
      bEl.classList.remove('board-wave-in');
      void bEl.offsetWidth;
      bEl.classList.add('board-wave-in');
      schedule(() => bEl.classList.remove('board-wave-in'), 460 + (r + c) * 45);
    });
  }

  /** Play the signature energy-transfer vanish particles (shared by title demo). */
  function emitVanishTransfer(fromEl, toEl, player, skipFlag = false) {
    if (shouldSkip(skipFlag)) return;
    const fromPt = centerOf(fromEl);
    const toPt = centerOf(toEl);
    const color = getVarColor(player === 'X' ? '--x' : '--o');
    particles.emitEnergyTransfer(fromPt.x, fromPt.y, toPt.x, toPt.y, color, 26);
  }

  /** Live curved Bezier send-target preview arc (hover & keyboard focus). */
  function setPreviewArc(fromEl, toEl, claims = false, skipFlag = false) {
    if (shouldSkip(skipFlag)) {
      particles.clearPreviewArc();
      return;
    }
    const a = centerOf(fromEl);
    const b = centerOf(toEl);
    const color = getVarColor(claims ? '--o' : '--orange');
    particles.setPreviewArc(a.x, a.y, b.x, b.y, color);
  }

  function clearPreviewArc() {
    particles.clearPreviewArc();
  }

  /** Sequenced non-blocking event micro-timeline. */
  function play(events, skipFlag = false, opts = {}) {
    if (shouldSkip(skipFlag)) return;
    clearPreviewArc();

    const linger = opts.isOpponentMove ? 1.25 : 0;
    const hadVanish = events.some((e) => e.type === 'vanish');
    let lastPlace = null;

    for (const evt of events) {
      if (evt.type === 'place') {
        lastPlace = evt;
        const cellEl = dom.cells[evt.board][evt.cell];
        const svg = cellEl.querySelector('.mark-svg');
        if (svg) {
          svg.classList.remove('mark-draw', 'mark-pop');
          void svg.offsetWidth;
          svg.classList.add('mark-draw', 'mark-pop');
        }
        spawnShockwave(cellEl, getVarColor(evt.player === 'X' ? '--x' : '--o'));
      } else if (evt.type === 'vanish') {
        const placeRef = lastPlace;
        schedule(() => {
          const fromEl = dom.cells[evt.board][evt.cell];
          const fromPt = centerOf(fromEl);
          const targetPt = placeRef ? centerOf(dom.cells[placeRef.board][placeRef.cell]) : fromPt;
          const color = getVarColor(evt.player === 'X' ? '--x' : '--o');

          const ghost = createMarkSvg(evt.player, 'mark-vanish');
          ghost.style.position = 'absolute';
          ghost.style.pointerEvents = 'none';
          fromEl.append(ghost);
          setTimeout(() => ghost.remove(), 280);

          particles.emitEnergyTransfer(fromPt.x, fromPt.y, targetPt.x, targetPt.y, color, 28);
        }, 55);
      } else if (evt.type === 'claim') {
        schedule(() => {
          const boardEl = dom.boards[evt.board];
          boardEl.classList.add('claiming');
          setTimeout(() => boardEl.classList.remove('claiming'), 420);
          fireClaimLaser(boardEl, evt.winLine);

          const pt = centerOf(boardEl);
          const color = getVarColor(evt.player === 'X' ? '--x' : '--o');
          particles.emitBurst(pt.x, pt.y, color, 32);

          macroGrid.classList.remove('shake');
          void macroGrid.offsetWidth;
          macroGrid.classList.add('shake');

          if (hadVanish) {
            showCallout('VANISH CLAIM!', evt.player === 'X' ? '--x' : '--o');
          }
        }, hadVanish ? 140 : 75);
      } else if (evt.type === 'send' && !evt.freeChoice) {
        schedule(() => {
          const fromEl = dom.cells[evt.fromBoard][evt.fromCell];
          const toEl = dom.boards[evt.toBoard];
          const a = centerOf(fromEl);
          const b = centerOf(toEl);
          particles.emitSendComet(a.x, a.y, b.x, b.y, getVarColor(opts.isOpponentMove ? '--orange' : '--blue'), 0.36, linger);
        }, 90);
      } else if (evt.type === 'macroWin' || (evt.type === 'stall' && evt.winner)) {
        schedule(() => {
          const winLine = document.getElementById('macro-win-line');
          if (winLine && !winLine.hasAttribute('hidden')) {
            winLine.classList.remove('macro-line-draw');
            void winLine.offsetWidth;
            winLine.classList.add('macro-line-draw');
          }
          macroGrid.style.setProperty('--win-scale', '0.95');
          particles.emitConfetti(180);
          triggerMosaicRipple(evt.player || evt.winner);
        }, 210);
      }
    }
  }

  function burstAt(x, y, colorVar = '--text', count = 36) {
    particles.emitBurst(x, y, getVarColor(colorVar), count);
  }

  return {
    play,
    burstAt,
    updateActiveFrame,
    playBoardWaveIn,
    emitVanishTransfer,
    setPreviewArc,
    clearPreviewArc,
    resetMosaicColors,
    clearParticles: () => {
      clearTimers();
      particles.clear();
    },
  };
}

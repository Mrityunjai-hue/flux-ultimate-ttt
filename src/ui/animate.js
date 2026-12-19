/**
 * FLUX — Event-driven animation coordinator.
 * Consumes ordered engine events[] only; animates transform & opacity exclusively;
 * never blocks user input.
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

  function shouldSkip(skipFlag) {
    return Boolean(skipFlag || (reducedMotionMq && reducedMotionMq.matches));
  }

  function spawnShockwave(cellEl, color) {
    const ring = document.createElement('span');
    ring.className = 'shockwave';
    ring.style.setProperty('--wave-color', color);
    cellEl.append(ring);
    setTimeout(() => ring.remove(), 360);
  }

  function spawnSendBeam(fromEl, toEl) {
    const a = centerOf(fromEl);
    const b = centerOf(toEl);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return;
    const angle = Math.atan2(dy, dx);

    const beam = document.createElement('div');
    beam.className = 'send-beam';
    beam.style.left = `${a.x}px`;
    beam.style.top = `${a.y - 2}px`;
    beam.style.width = `${dist}px`;
    beam.style.transform = `rotate(${angle}rad)`;
    document.body.append(beam);
    setTimeout(() => beam.remove(), 360);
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

  function play(events, skipFlag = false) {
    if (shouldSkip(skipFlag)) return;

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
        const color = getVarColor(evt.player === 'X' ? '--x' : '--o');
        spawnShockwave(cellEl, color);
      } else if (evt.type === 'vanish') {
        const fromEl = dom.cells[evt.board][evt.cell];
        const fromPt = centerOf(fromEl);
        const targetPt = lastPlace ? centerOf(dom.cells[lastPlace.board][lastPlace.cell]) : fromPt;
        const color = getVarColor(evt.player === 'X' ? '--x' : '--o');

        // Brief fading ghost of the old mark
        const ghost = createMarkSvg(evt.player, 'mark-vanish');
        ghost.style.position = 'absolute';
        ghost.style.pointerEvents = 'none';
        fromEl.append(ghost);
        setTimeout(() => ghost.remove(), 280);

        particles.emitEnergyTransfer(fromPt.x, fromPt.y, targetPt.x, targetPt.y, color, 28);
      } else if (evt.type === 'claim') {
        const boardEl = dom.boards[evt.board];
        boardEl.classList.add('claiming');
        setTimeout(() => boardEl.classList.remove('claiming'), 420);
        fireClaimLaser(boardEl, evt.winLine);

        const pt = centerOf(boardEl);
        const color = getVarColor(evt.player === 'X' ? '--x' : '--o');
        particles.emitBurst(pt.x, pt.y, color, 30);

        macroGrid.classList.remove('shake');
        void macroGrid.offsetWidth;
        macroGrid.classList.add('shake');
      } else if (evt.type === 'send' && !evt.freeChoice) {
        const fromEl = dom.cells[evt.fromBoard][evt.fromCell];
        const toEl = dom.boards[evt.toBoard];
        spawnSendBeam(fromEl, toEl);
      } else if (evt.type === 'macroWin' || (evt.type === 'stall' && evt.winner)) {
        macroGrid.style.setProperty('--win-scale', '0.94');
        particles.emitConfetti(180);
        triggerMosaicRipple(evt.player || evt.winner);
      }
    }
  }

  return {
    play,
    resetMosaicColors,
    clearParticles: () => particles.clear(),
  };
}

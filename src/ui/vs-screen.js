/**
 * FLUX — Heroic "P1 vs P2" match-intro clash overlay.
 * Pure transform/opacity choreography, skippable on tap/click/Enter,
 * honors prefers-reduced-motion and Skip animations.
 */

import * as sound from '../audio/sound.js';

const reducedMotionMq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
let activeCleanup = null;

export function showVsScreen({
  p1Name = 'Player X',
  p2Name = 'Player O',
  myRole = null, // 'X' | 'O' | null
  mode = 'classic',
  skipAnim = false,
  onBurst = null,
  onDone = null,
}) {
  if (activeCleanup) activeCleanup();

  const overlay = document.getElementById('vs-overlay');
  if (!overlay) {
    if (onDone) onDone();
    return;
  }

  document.getElementById('vs-p1-name').textContent = p1Name;
  document.getElementById('vs-p2-name').textContent = p2Name;
  document.getElementById('vs-p1-you').hidden = myRole !== 'X';
  document.getElementById('vs-p2-you').hidden = myRole !== 'O';
  document.getElementById('vs-mode-tag').textContent =
    mode === 'quick' ? 'QUICK · FIRST TO 3' : 'CLASSIC · 3 IN A ROW';

  const reduced = Boolean(skipAnim || (reducedMotionMq && reducedMotionMq.matches));
  const totalMs = reduced ? 280 : 1750;
  let done = false;
  const timers = [];

  const finish = () => {
    if (done) return;
    done = true;
    timers.forEach((t) => clearTimeout(t));
    overlay.removeEventListener('click', finish);
    document.removeEventListener('keydown', onKey);
    overlay.classList.add('vs-exit');
    const exitId = setTimeout(() => {
      overlay.hidden = true;
      overlay.classList.remove('vs-active', 'vs-exit', 'vs-reduced');
      activeCleanup = null;
      if (onDone) onDone();
    }, reduced ? 80 : 260);
    activeCleanup = () => clearTimeout(exitId);
  };

  const openedAt = performance.now();
  const onKey = (e) => {
    // Ignore the Enter/Space press that just launched the match
    if (performance.now() - openedAt < 180) return;
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
      e.preventDefault();
      finish();
    }
  };

  overlay.hidden = false;
  overlay.classList.remove('vs-exit', 'vs-active', 'vs-reduced');
  if (reduced) overlay.classList.add('vs-reduced');
  void overlay.offsetWidth;
  overlay.classList.add('vs-active');

  overlay.addEventListener('click', finish);
  document.addEventListener('keydown', onKey);

  if (!reduced) {
    timers.push(setTimeout(() => {
      sound.play('vs');
      if (onBurst) {
        onBurst(window.innerWidth * 0.5, window.innerHeight * 0.5, '--text', 38);
        onBurst(window.innerWidth * 0.48, window.innerHeight * 0.5, '--x', 18);
        onBurst(window.innerWidth * 0.52, window.innerHeight * 0.5, '--o', 18);
      }
    }, 340));
  }

  timers.push(setTimeout(finish, totalMs));
  activeCleanup = () => {
    done = true;
    timers.forEach((t) => clearTimeout(t));
    overlay.removeEventListener('click', finish);
    document.removeEventListener('keydown', onKey);
    overlay.hidden = true;
    overlay.classList.remove('vs-active', 'vs-exit', 'vs-reduced');
  };
}

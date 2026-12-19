/**
 * FLUX — Move replay controller.
 * Reconstructs game states from `moveLog` via `createGame` + `applyMove` at 4x speed
 * with scrubber support.
 */

import { createGame, applyMove } from '../engine/rules.js';

let timer = null;
let mode = 'classic';
let log = [];
let index = 0;
let playing = false;
let stepCb = null;

const STEP_MS = 220; // ~4x snappy replay pacing

function buildAt(targetIdx) {
  let s = createGame(mode);
  let lastEvents = [];
  for (let i = 0; i < targetIdx && i < log.length; i++) {
    const res = applyMove(s, log[i]);
    s = res.state;
    lastEvents = res.events;
  }
  return { state: s, events: targetIdx > 0 ? lastEvents : [] };
}

export function initReplay(gameMode, moveLog, onStep) {
  stopReplay();
  mode = gameMode;
  log = moveLog.slice();
  index = 0;
  stepCb = onStep;
  const { state, events } = buildAt(0);
  if (stepCb) stepCb(state, events, index, log.length, playing);
}

export function seekReplay(targetIdx) {
  index = Math.max(0, Math.min(log.length, Number(targetIdx) || 0));
  const { state, events } = buildAt(index);
  if (stepCb) stepCb(state, events, index, log.length, playing);
}

export function toggleReplayPlay() {
  if (playing) {
    pauseReplay();
    return false;
  }
  if (index >= log.length) index = 0;
  playing = true;
  const tick = () => {
    if (!playing) return;
    if (index >= log.length) {
      pauseReplay();
      return;
    }
    index += 1;
    const { state, events } = buildAt(index);
    if (stepCb) stepCb(state, events, index, log.length, playing);
    if (index < log.length) {
      timer = setTimeout(tick, STEP_MS);
    } else {
      pauseReplay();
    }
  };
  tick();
  return true;
}

export function pauseReplay() {
  playing = false;
  clearTimeout(timer);
  timer = null;
}

export function stopReplay() {
  pauseReplay();
  stepCb = null;
}

export function isReplayActive() {
  return stepCb !== null;
}

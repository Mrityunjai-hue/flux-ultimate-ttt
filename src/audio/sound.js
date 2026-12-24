/**
 * FLUX — Web Audio API synthesizer (zero external audio files).
 * Safely guarded if AudioContext is missing or blocked until user gesture.
 */

let ctx = null;
let masterGain = null;
let muted = false;
let volume = 0.4;

export function init() {
  if (ctx) {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return;
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : volume;
    masterGain.connect(ctx.destination);
  } catch {
    ctx = null;
  }
}

export function setVolume(v) {
  volume = Math.max(0, Math.min(1, Number(v) || 0));
  if (masterGain && ctx) {
    masterGain.gain.setValueAtTime(muted ? 0 : volume, ctx.currentTime);
  }
}

export function setMuted(flag) {
  muted = Boolean(flag);
  if (masterGain && ctx) {
    masterGain.gain.setValueAtTime(muted ? 0 : volume, ctx.currentTime);
  }
}

function playTone(freq, startOffset, duration, type = 'triangle', peak = 0.35, endFreq = null) {
  if (!ctx || !masterGain || muted) return;
  const t = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
  }
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

function playWhoosh() {
  if (!ctx || !masterGain || muted) return;
  const dur = 0.24;
  const sampleCount = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.4;
  const t = ctx.currentTime;
  filter.frequency.setValueAtTime(1400, t);
  filter.frequency.exponentialRampToValueAtTime(340, t + dur);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.32, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  src.start(t);
}

/**
 * Play sound for a single event type.
 * For `claim`, pitch rises with the claimer's board count.
 */
export function play(type, claimerBoardCount = 1) {
  if (!ctx || muted) return;
  if (ctx.state === 'suspended') return;

  if (type === 'place') {
    playTone(540, 0, 0.065, 'square', 0.14, 280);
  } else if (type === 'vanish') {
    playWhoosh();
  } else if (type === 'claim') {
    // Rising arpeggio shifted up 2 semitones per claimed board
    const shift = Math.pow(2, ((Math.max(1, claimerBoardCount) - 1) * 2) / 12);
    const notes = [330, 415.3, 493.88, 659.25];
    notes.forEach((n, i) => playTone(n * shift, i * 0.055, 0.18, 'triangle', 0.28));
  } else if (type === 'win') {
    const fanfare = [392, 493.88, 587.33, 783.99, 987.77];
    fanfare.forEach((n, i) => playTone(n, i * 0.085, 0.36, 'triangle', 0.32));
  } else if (type === 'overtime') {
    playTone(110, 0, 0.32, 'sawtooth', 0.2, 82);
    playTone(110, 0.36, 0.32, 'sawtooth', 0.2, 82);
  } else if (type === 'vs') {
    // Punchy heroic clash chord for P1 vs P2 intro
    playTone(146.83, 0, 0.38, 'sawtooth', 0.16, 110);
    playTone(220, 0.04, 0.42, 'triangle', 0.24);
    playTone(440, 0.06, 0.28, 'triangle', 0.18, 659.25);
  } else if (type === 'defeat') {
    // Dramatic descending shatter sting for brutal loss screen
    playTone(196, 0, 0.28, 'sawtooth', 0.18, 130);
    playTone(138.59, 0.16, 0.42, 'sawtooth', 0.16, 68);
    playTone(98, 0.28, 0.48, 'triangle', 0.22, 55);
  } else if (type === 'tick') {
    // Subtle blitz fuse countdown tick (last 3 seconds)
    playTone(880, 0, 0.035, 'square', 0.08, 620);
  }
}

/** Route an ordered engine events array through sound synthesis. */
export function playEvents(events, nextState) {
  for (const evt of events) {
    if (evt.type === 'claim') {
      const count = nextState.boards.filter((b) => b.owner === evt.player).length;
      play('claim', count);
    } else if (evt.type === 'macroWin' || (evt.type === 'stall' && evt.winner)) {
      play('win');
    } else if (evt.type === 'place' || evt.type === 'vanish' || evt.type === 'overtime') {
      play(evt.type);
    }
  }
}

/**
 * FLUX — Two one-time guided tooltips with sessionStorage fallback.
 */

const TIPS = {
  send: 'Your move decides where your opponent plays.',
  vanish: 'Your oldest mark on a board vanishes on your 4th move there.',
};

const memSeen = new Set();
const root = () => document.getElementById('tooltip-root');
let activeBox = null;
let queue = [];

function hasSeen(id) {
  try {
    return sessionStorage.getItem(`flux-tip-${id}`) === '1';
  } catch {
    return memSeen.has(id);
  }
}

function markSeen(id) {
  memSeen.add(id);
  try {
    sessionStorage.setItem(`flux-tip-${id}`, '1');
  } catch {
    // sessionStorage unavailable — in-memory set still tracks this session
  }
}

function clearSeen() {
  memSeen.clear();
  try {
    Object.keys(TIPS).forEach((id) => sessionStorage.removeItem(`flux-tip-${id}`));
  } catch {
    // ignore storage errors
  }
}

function renderTip(id, text, anchorEl) {
  if (activeBox) activeBox.remove();
  const box = document.createElement('div');
  box.className = 'tooltip-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Game tip');

  const p = document.createElement('p');
  p.textContent = text;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = queue.length > 0 ? 'Next' : 'Got it';
  btn.addEventListener('click', () => {
    box.remove();
    activeBox = null;
    if (queue.length > 0) {
      const next = queue.shift();
      renderTip(next.id, next.text, next.anchorEl);
    }
  });

  box.append(p, btn);
  root().append(box);
  activeBox = box;

  // Position near anchor while keeping inside the viewport
  const rect = anchorEl?.getBoundingClientRect?.() || {
    left: window.innerWidth / 2,
    bottom: 90,
    width: 0,
  };
  const x = Math.max(12, Math.min(window.innerWidth - 296, rect.left + rect.width / 2 - 140));
  const y = Math.max(12, Math.min(window.innerHeight - 130, rect.bottom + 8));
  box.style.left = `${x}px`;
  box.style.top = `${y}px`;
}

export function showTooltipOnce(id, anchorEl) {
  if (!TIPS[id] || hasSeen(id)) return;
  markSeen(id);
  renderTip(id, TIPS[id], anchorEl);
}

export function dismissActiveTooltip() {
  queue = [];
  if (activeBox) {
    activeBox.remove();
    activeBox = null;
  }
}

export function replayAllTooltips(anchorEl) {
  clearSeen();
  queue = [
    { id: 'vanish', text: TIPS.vanish, anchorEl },
  ];
  markSeen('send');
  markSeen('vanish');
  renderTip('send', TIPS.send, anchorEl);
}

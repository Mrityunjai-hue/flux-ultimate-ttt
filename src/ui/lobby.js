/**
 * FLUX — Online Lobby & Remote PvP UI controller.
 * Manages live online player list, random matchmaking with explicit
 * "Not enough players online" state, and friend room codes / invite links.
 */

import { getWsUrl, setWsUrl } from '../net/config.js';

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = () => Array.from({ length: 5 }, () => ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]).join('');

export function createLobbyUI({ net, getMode, onPlayCpuFallback, onStartOnlineRoom, onOpenChange }) {
  const scrim = document.getElementById('lobby-scrim');
  const panel = document.getElementById('lobby-panel');
  const nameInput = document.getElementById('online-name');
  const statusEl = document.getElementById('lobby-status');
  const countEl = document.getElementById('online-count');
  const listEl = document.getElementById('online-list');
  const lbEl = document.getElementById('leaderboard-list');
  const roomBox = document.getElementById('room-share-box');
  const roomCodeEl = document.getElementById('room-code-display');
  const joinInput = document.getElementById('join-room-input');
  const serverInput = document.getElementById('online-server-url');
  const btnQueue = document.getElementById('btn-find-match');
  const btnCancelQueue = document.getElementById('btn-cancel-queue');
  const btnShare = document.getElementById('btn-share-room');
  const btnCpuFallback = document.getElementById('btn-queue-cpu');
  const avatarEl = document.getElementById('arena-avatar');
  const quickCard = document.getElementById('card-quick');
  const tabs = Array.from(panel.querySelectorAll('.arena-tab'));
  const panes = Array.from(panel.querySelectorAll('.arena-pane'));

  const syncAvatar = () => {
    if (!avatarEl) return;
    const ch = (nameInput.value || 'B').trim().charAt(0).toUpperCase() || 'B';
    avatarEl.textContent = ch;
  };

  const setTab = (id) => {
    tabs.forEach((t) => {
      const on = t.dataset.tab === id;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', String(on));
    });
    panes.forEach((p) => {
      const on = p.dataset.pane === id;
      p.hidden = !on;
      p.classList.toggle('active', on);
    });
    if (id === 'ranks') loadLeaderboard();
  };

  tabs.forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)));
  nameInput.addEventListener('input', syncAvatar);

  let activeRoomLink = '';
  let queued = false;
  let timer = null;

  // Initialize nickname once per session
  try {
    const saved = localStorage.getItem('flux-nickname');
    nameInput.value = saved || `Builder-${Math.floor(100 + Math.random() * 900)}`;
  } catch {
    nameInput.value = `Builder-${Math.floor(100 + Math.random() * 900)}`;
  }
  if (serverInput) serverInput.value = getWsUrl();
  syncAvatar();
  if (btnShare && typeof navigator.share !== 'function') btnShare.hidden = true;

  function playerName() {
    const val = (nameInput.value || '').trim().slice(0, 18) || 'Builder';
    try { localStorage.setItem('flux-nickname', val); } catch { /* ignore */ }
    return val;
  }

  function setStatus(text, tone = '') {
    statusEl.textContent = text;
    statusEl.dataset.tone = tone;
  }

  function renderPresence(msg) {
    const users = msg.users || [];
    countEl.textContent = String(msg.count ?? users.length);
    listEl.innerHTML = '';
    if (users.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'online-empty';
      empty.textContent = 'No players online yet.';
      listEl.append(empty);
      return;
    }
    for (const u of users) {
      const li = document.createElement('li');
      li.className = 'online-user';
      const dot = document.createElement('i');
      dot.className = `presence-dot ${u.status || 'idle'}`;
      const nm = document.createElement('span');
      nm.textContent = u.name;
      const badge = document.createElement('em');
      const modeTag = u.mode === 'quick' ? 'Quick' : 'Classic';
      badge.textContent = u.status === 'queued'
        ? `Searching · ${modeTag}`
        : u.status === 'playing'
          ? `In match · ${modeTag}`
          : 'Online';
      li.append(dot, nm, badge);
      listEl.append(li);
    }
  }

  function renderLeaderboard(top, emptyMsg = 'No ranked matches yet — play one to claim #1!') {
    if (!lbEl) return;
    lbEl.innerHTML = '';
    if (!top || top.length === 0) {
      const li = document.createElement('li');
      li.className = 'online-empty';
      li.textContent = emptyMsg;
      lbEl.append(li);
      return;
    }
    top.forEach((row, idx) => {
      const li = document.createElement('li');
      li.className = 'lb-row';
      const rank = document.createElement('span');
      rank.className = 'lb-rank';
      rank.textContent = `#${idx + 1}`;
      const nm = document.createElement('span');
      nm.className = 'lb-name';
      nm.textContent = row.name;
      const meta = document.createElement('em');
      meta.className = 'lb-meta';
      const streakTxt = row.streak >= 2 ? ` · ${row.streak}W` : '';
      meta.textContent = `${row.rating} · ${row.wins}-${row.losses}${streakTxt}`;
      li.append(rank, nm, meta);
      lbEl.append(li);
    });
  }

  function loadLeaderboard() {
    if (!getWsUrl()) {
      renderLeaderboard([], 'Configure an online server URL to load rankings.');
      return;
    }
    net.fetchLeaderboard()
      .then((res) => {
        // Support both { ok, top } and legacy array shapes safely
        if (Array.isArray(res)) {
          renderLeaderboard(res);
        } else if (res && res.ok) {
          renderLeaderboard(res.top);
        } else {
          renderLeaderboard([], 'Could not reach leaderboard right now. Tap Rankings to retry.');
        }
      })
      .catch(() => renderLeaderboard([], 'Could not reach leaderboard right now. Tap Rankings to retry.'));
  }

  function connect() {
    loadLeaderboard();
    if (!getWsUrl()) {
      countEl.textContent = '0';
      setStatus('Online server not configured yet. Deploy /cloudflare or enter its URL in Server Settings below.', 'warn');
      return;
    }
    setStatus('Connecting to online lobby…');
    net.connectLobby({
      name: playerName(),
      mode: getMode(),
      onOpen: () => setStatus('Connected. Find a random match or play a friend!'),
      onPresence: renderPresence,
      onLeaderboard: renderLeaderboard,
      onQueueStatus: (msg) => {
        if (msg.notEnoughPlayers) {
          setStatus(msg.message || 'Not enough players online — waiting for a challenger…', 'warn');
          btnCpuFallback.hidden = false;
        }
      },
      onMatchFound: (msg) => {
        queued = false;
        quickCard?.classList.remove('searching');
        btnQueue.hidden = false;
        btnCancelQueue.hidden = true;
        btnCpuFallback.hidden = true;
        close();
        onStartOnlineRoom({
          roomId: msg.roomId,
          mode: msg.mode,
          role: msg.role,
          name: playerName(),
          opponentName: msg.opponent,
          isMatchmade: true,
        });
      },
      onRoomCreated: (msg) => {
        showCreatedRoom(msg.roomId, msg.mode);
      },
      onError: (err) => setStatus(err, 'warn'),
      onClose: () => {
        queued = false;
        quickCard?.classList.remove('searching');
        btnQueue.hidden = false;
        btnCancelQueue.hidden = true;
      },
    });
  }

  function showCreatedRoom(code, mode) {
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    url.searchParams.set('mode', mode);
    activeRoomLink = url.toString();
    roomCodeEl.textContent = code;
    roomBox.hidden = false;
    setStatus(`Room ${code} ready! Share the code or link with your friend.`);
    // Host joins immediately and waits inside the match screen
    onStartOnlineRoom({
      roomId: code,
      mode,
      role: 'X',
      name: playerName(),
      opponentName: 'Waiting…',
      isHostWait: true,
      roomLink: activeRoomLink,
    });
  }

  function open(prefillCode = '') {
    clearTimeout(timer);
    setTab('play');
    syncAvatar();
    if (prefillCode) joinInput.value = prefillCode.toUpperCase();
    scrim.hidden = false;
    panel.hidden = false;
    onOpenChange?.(true);
    requestAnimationFrame(() => {
      scrim.classList.add('open');
      panel.classList.add('open');
    });
    connect();
  }

  function close() {
    if (queued) {
      net.cancelQueue();
      queued = false;
      quickCard?.classList.remove('searching');
      btnQueue.hidden = false;
      btnCancelQueue.hidden = true;
    }
    net.disconnectLobby();
    scrim.classList.remove('open');
    panel.classList.remove('open');
    onOpenChange?.(false);
    clearTimeout(timer);
    timer = setTimeout(() => {
      scrim.hidden = true;
      panel.hidden = true;
    }, 220);
  }

  document.getElementById('btn-lobby-close').addEventListener('click', close);
  scrim.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) close();
  });

  btnQueue.addEventListener('click', () => {
    if (!getWsUrl()) {
      setStatus('Online server URL is not configured yet.', 'warn');
      return;
    }
    queued = true;
    quickCard?.classList.add('searching');
    btnQueue.hidden = true;
    btnCancelQueue.hidden = false;
    btnCpuFallback.hidden = true;
    setStatus('Searching for another online player…');
    net.queueRandom(playerName(), getMode());
  });

  btnCancelQueue.addEventListener('click', () => {
    queued = false;
    quickCard?.classList.remove('searching');
    btnQueue.hidden = false;
    btnCancelQueue.hidden = true;
    btnCpuFallback.hidden = true;
    net.cancelQueue();
    setStatus('Matchmaking cancelled.');
  });

  btnCpuFallback.addEventListener('click', () => {
    close();
    onPlayCpuFallback?.();
  });

  document.getElementById('btn-create-room').addEventListener('click', () => {
    if (!getWsUrl()) {
      setStatus('Configure an online server URL below to host a Friend PvP room.', 'warn');
      return;
    }
    const mode = getMode();
    if (!net.requestCreateRoom(mode)) {
      showCreatedRoom(makeCode(), mode);
    }
  });

  document.getElementById('btn-copy-room').addEventListener('click', async () => {
    if (!activeRoomLink) return;
    try {
      await navigator.clipboard.writeText(activeRoomLink);
      setStatus('Invite link copied!');
    } catch {
      setStatus(`Copy this link: ${activeRoomLink}`);
    }
  });

  if (btnShare) {
    btnShare.addEventListener('click', async () => {
      if (!activeRoomLink) return;
      try {
        await navigator.share({ title: 'Play FLUX with me!', text: `Join my FLUX room: ${roomCodeEl.textContent}`, url: activeRoomLink });
      } catch { /* user cancelled */ }
    });
  }

  document.getElementById('btn-join-room').addEventListener('click', () => {
    const code = (joinInput.value || '').trim().toUpperCase();
    if (code.length < 4) {
      setStatus('Enter a valid 5-character room code.', 'warn');
      return;
    }
    if (!getWsUrl()) {
      setStatus('Configure an online server URL below to join a Friend PvP room.', 'warn');
      return;
    }
    close();
    onStartOnlineRoom({
      roomId: code,
      mode: getMode(),
      role: 'O',
      name: playerName(),
      opponentName: 'Friend',
      isJoin: true,
    });
  });

  document.getElementById('btn-save-server').addEventListener('click', () => {
    setWsUrl(serverInput.value);
    connect();
  });

  return { open, close };
}

/**
 * FLUX — Real-time WebSocket client adapter for Cloudflare Durable Objects.
 * Handles Lobby presence/matchmaking, Friend PvP rooms, ping heartbeats,
 * and visibilitychange auto-rejoin on mobile phones.
 */

import { getWsUrl } from './config.js';

function wsBase() {
  const raw = getWsUrl();
  if (!raw) return '';
  return raw.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
}

function makeSocket(path, handlers) {
  const base = wsBase();
  if (!base) {
    handlers.onError?.('Online server URL is not configured yet. Deploy /cloudflare or enter a server URL below.');
    return null;
  }

  let ws;
  try {
    ws = new WebSocket(`${base}${path}`);
  } catch {
    handlers.onError?.('Could not open online connection. Check the server URL.');
    return null;
  }

  let pingTimer = null;
  const send = (obj) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  };

  ws.addEventListener('open', () => {
    handlers.onOpen?.(send);
    pingTimer = setInterval(() => send({ type: 'ping', ts: Date.now() }), 8000);
  });

  ws.addEventListener('message', (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.type === 'pong' && typeof msg.ts === 'number') {
      handlers.onPing?.(Math.max(1, Date.now() - msg.ts));
      return;
    }
    handlers.onMessage?.(msg);
  });

  ws.addEventListener('close', () => {
    clearInterval(pingTimer);
    handlers.onClose?.();
  });

  ws.addEventListener('error', () => {
    handlers.onError?.('Connection to online server failed. Try CPU or Local mode.');
  });

  return {
    send,
    close: () => {
      clearInterval(pingTimer);
      try { ws.close(); } catch { /* ignore */ }
    },
    isOpen: () => ws.readyState === WebSocket.OPEN,
  };
}

export function createNetClient() {
  let lobbyConn = null;
  let pendingQueue = null;
  let roomConn = null;
  let roomMeta = null;

  function connectLobby({ name, mode, onPresence, onLeaderboard, onQueueStatus, onMatchFound, onRoomCreated, onError, onOpen, onClose, onPing }) {
    disconnectLobby();
    lobbyConn = makeSocket('/ws/lobby', {
      onOpen: (send) => {
        send({ type: 'hello', name, mode });
        if (pendingQueue) {
          send({ type: 'queue', name: pendingQueue.name, mode: pendingQueue.mode });
          pendingQueue = null;
        }
        onOpen?.();
      },
      onPing,
      onError,
      onClose,
      onMessage: (msg) => {
        if (msg.type === 'presence') onPresence?.(msg);
        if (msg.type === 'leaderboard') onLeaderboard?.(msg.top || []);
        if (msg.type === 'queueStatus') onQueueStatus?.(msg);
        if (msg.type === 'matchFound') onMatchFound?.(msg);
        if (msg.type === 'roomCreated') onRoomCreated?.(msg);
      },
    });
    return Boolean(lobbyConn);
  }

  async function fetchLeaderboard() {
    const base = getWsUrl();
    if (!base) return { ok: false, top: [], reason: 'no-url' };
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tid = ctrl ? setTimeout(() => ctrl.abort(), 6000) : 0;
    try {
      const res = await fetch(`${base}/leaderboard`, {
        cache: 'no-store',
        signal: ctrl ? ctrl.signal : undefined,
      });
      if (!res.ok) return { ok: false, top: [], reason: `http-${res.status}` };
      const data = await res.json();
      return { ok: true, top: Array.isArray(data.top) ? data.top : [] };
    } catch {
      return { ok: false, top: [], reason: 'network' };
    } finally {
      if (tid) clearTimeout(tid);
    }
  }

  function disconnectLobby() {
    if (lobbyConn) {
      lobbyConn.close();
      lobbyConn = null;
    }
  }

  function queueRandom(name, mode) {
    if (lobbyConn?.send({ type: 'queue', name, mode })) {
      pendingQueue = null;
      return true;
    }
    // Buffer queue intent if socket is still CONNECTING so it is never silently dropped
    pendingQueue = { name, mode };
    return Boolean(lobbyConn);
  }

  function cancelQueue() {
    pendingQueue = null;
    lobbyConn?.send({ type: 'cancelQueue' });
  }

  function requestCreateRoom(mode) {
    return Boolean(lobbyConn?.send({ type: 'createRoom', mode }));
  }

  function getSavedToken(roomId) {
    try { return sessionStorage.getItem(`flux-tok-${roomId}`) || ''; } catch { return ''; }
  }

  function saveToken(roomId, token) {
    try { sessionStorage.setItem(`flux-tok-${roomId}`, token); } catch { /* ignore */ }
  }

  function joinRoom({ roomId, mode, name, role, onJoined, onRoomReady, onAck, onOpponentMove, onResync, onMoveRejected, onRematchStart, onRematchWaiting, onOpponentState, onError, onPing, onClose }) {
    leaveRoom(false);
    const cleanCode = String(roomId || '').trim().toUpperCase();
    const token = getSavedToken(cleanCode);
    roomMeta = { roomId: cleanCode, mode, name, role };

    roomConn = makeSocket(`/ws/room/${cleanCode}?mode=${encodeURIComponent(mode)}`, {
      onOpen: (send) => {
        send({ type: token ? 'rejoin' : 'join', token, mode, name, role });
      },
      onPing,
      onError,
      onClose,
      onMessage: (msg) => {
        if (msg.type === 'joined') {
          if (msg.token) saveToken(cleanCode, msg.token);
          onJoined?.(msg);
        } else if (msg.type === 'roomReady') {
          onRoomReady?.(msg);
        } else if (msg.type === 'ack') {
          onAck?.(msg);
        } else if (msg.type === 'opponentMove') {
          onOpponentMove?.(msg);
        } else if (msg.type === 'resync') {
          onResync?.(msg);
        } else if (msg.type === 'moveRejected') {
          onMoveRejected?.(msg);
        } else if (msg.type === 'rematchStart') {
          onRematchStart?.(msg);
        } else if (msg.type === 'rematchWaiting') {
          onRematchWaiting?.(msg);
        } else if (
          msg.type === 'opponentDisconnected' ||
          msg.type === 'opponentReconnected' ||
          msg.type === 'opponentLeft'
        ) {
          onOpponentState?.(msg.type);
        } else if (msg.type === 'error') {
          onError?.(msg.message);
        }
      },
    });
    return Boolean(roomConn);
  }

  function sendMove(seq, board, cell) {
    return Boolean(roomConn?.send({ type: 'move', seq, board, cell }));
  }

  function requestResync() {
    roomConn?.send({ type: 'resync' });
  }

  function voteRematch() {
    roomConn?.send({ type: 'rematch' });
  }

  function leaveRoom(notify = true) {
    if (roomConn) {
      if (notify) roomConn.send({ type: 'leave' });
      roomConn.close();
      roomConn = null;
    }
    roomMeta = null;
  }

  // Phone screen-lock resilience: trigger clean resync when tab returns
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && roomConn?.isOpen() && roomMeta) {
        roomConn.send({ type: 'resync' });
      }
    });
  }

  return {
    connectLobby,
    disconnectLobby,
    fetchLeaderboard,
    queueRandom,
    cancelQueue,
    requestCreateRoom,
    joinRoom,
    sendMove,
    requestResync,
    voteRematch,
    leaveRoom,
    isInRoom: () => Boolean(roomConn),
  };
}

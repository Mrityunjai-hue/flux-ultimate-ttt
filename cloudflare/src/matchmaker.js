/**
 * FLUX — Pure matchmaking, online presence & room state logic.
 * Shared by Cloudflare Durable Objects AND unit tests (zero I/O, zero DOM).
 */

import { createGame, legalMoves, applyMove } from '../../src/engine/rules.js';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Deterministic lightweight checksum so clients detect any drift immediately. */
export function stateHash(state) {
  let h = 2166136261 >>> 0;
  const sig = `${state.current}|${state.forced ?? '-'}|${state.moves}|${state.winner ?? '-'}|${state.overtime ? 1 : 0}|` +
    state.boards.map((b) => `${b.owner ?? '_'}:${b.cells.map((c) => c ?? '.').join('')}`).join('/');
  for (let i = 0; i < sig.length; i++) {
    h ^= sig.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}

export function generateRoomCode(rand = Math.random) {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += ROOM_ALPHABET[Math.floor(rand() * ROOM_ALPHABET.length)];
  }
  return code;
}

export function sanitizeName(raw, fallback = 'Builder') {
  const cleaned = String(raw ?? '').replace(/[^a-zA-Z0-9 _.-]/g, '').trim().slice(0, 18);
  return cleaned || fallback;
}

/**
 * Pure lobby state manager:
 *  - Tracks online users ({ id, name, mode, status })
 *  - Randomly pairs queued players 2-by-2 per mode
 *  - Flags leftover/solo queued users with notEnoughPlayers: true
 */
export function createLobbyState() {
  const users = new Map(); // id -> { id, name, mode, status, joinedAt }

  function upsertUser(id, name, mode = 'classic') {
    const validMode = mode === 'quick' ? 'quick' : 'classic';
    const existing = users.get(id);
    if (existing) {
      existing.name = sanitizeName(name, existing.name);
      existing.mode = validMode;
      return existing;
    }
    const user = {
      id,
      name: sanitizeName(name, `Builder-${String(id).slice(-3)}`),
      mode: validMode,
      status: 'idle',
      joinedAt: Date.now(),
    };
    users.set(id, user);
    return user;
  }

  function removeUser(id) {
    users.delete(id);
  }

  function enqueue(id, mode) {
    const u = users.get(id);
    if (!u) return null;
    u.mode = mode === 'quick' ? 'quick' : 'classic';
    u.status = 'queued';
    return u;
  }

  function dequeue(id) {
    const u = users.get(id);
    if (u && u.status === 'queued') u.status = 'idle';
  }

  /**
   * Run Fisher-Yates random pairing for a given mode.
   * Returns { matches: [{ roomId, mode, players: [{id,name,role}, {id,name,role}] }], waiting: [id...] }
   */
  function pairQueued(mode, rand = Math.random, codeFn = generateRoomCode) {
    const targetMode = mode === 'quick' ? 'quick' : 'classic';
    const queued = Array.from(users.values()).filter(
      (u) => u.status === 'queued' && u.mode === targetMode,
    );

    // Shuffle fairly so matching is truly random
    for (let i = queued.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [queued[i], queued[j]] = [queued[j], queued[i]];
    }

    const matches = [];
    while (queued.length >= 2) {
      const a = queued.shift();
      const b = queued.shift();
      a.status = 'playing';
      b.status = 'playing';
      const firstIsX = rand() < 0.5;
      matches.push({
        roomId: codeFn(rand),
        mode: targetMode,
        players: [
          { id: a.id, name: a.name, role: firstIsX ? 'X' : 'O' },
          { id: b.id, name: b.name, role: firstIsX ? 'O' : 'X' },
        ],
      });
    }

    const waiting = queued.map((u) => u.id);
    return { matches, waiting, notEnoughPlayers: waiting.length > 0 };
  }

  function snapshot() {
    return Array.from(users.values()).map((u) => ({
      id: u.id,
      name: u.name,
      mode: u.mode,
      status: u.status,
    }));
  }

  return { users, upsertUser, removeUser, enqueue, dequeue, pairQueued, snapshot };
}

/**
 * Pure authoritative room manager for both Random Matchmaking & Friend PvP rooms.
 */
export function createRoomState(roomId, mode = 'classic') {
  const validMode = mode === 'quick' ? 'quick' : 'classic';
  const room = {
    roomId,
    mode: validMode,
    players: [], // max 2: { token, name, role: 'X'|'O', connected: bool }
    game: createGame(validMode),
    seq: 0,
    started: false,
    rematchVotes: new Set(),
  };

  function join(token, name, preferredRole = null) {
    const existing = room.players.find((p) => p.token === token);
    if (existing) {
      existing.connected = true;
      existing.name = sanitizeName(name, existing.name);
      return { ok: true, player: existing, rejoined: true };
    }
    if (room.players.length >= 2) {
      return { ok: false, error: 'Room is full' };
    }
    const taken = new Set(room.players.map((p) => p.role));
    const role = preferredRole && !taken.has(preferredRole)
      ? preferredRole
      : !taken.has('X')
        ? 'X'
        : 'O';
    const player = { token, name: sanitizeName(name, role === 'X' ? 'Player X' : 'Player O'), role, connected: true };
    room.players.push(player);
    if (room.players.length === 2) room.started = true;
    return { ok: true, player, rejoined: false };
  }

  function disconnect(token) {
    const p = room.players.find((x) => x.token === token);
    if (p) p.connected = false;
  }

  function submitMove(token, clientSeq, board, cell) {
    if (!room.started) return { ok: false, error: 'Waiting for opponent' };
    const player = room.players.find((p) => p.token === token);
    if (!player) return { ok: false, error: 'Not a player in this room' };
    if (room.game.winner !== null) return { ok: false, error: 'Match already ended' };
    if (room.game.current !== player.role) return { ok: false, error: 'Not your turn' };
    if (clientSeq !== room.seq + 1) {
      return { ok: false, error: 'Out-of-sync sequence', resync: true };
    }
    const legal = legalMoves(room.game).some((m) => m.board === board && m.cell === cell);
    if (!legal) return { ok: false, error: 'Illegal move', resync: true };

    const { state, events } = applyMove(room.game, { board, cell });
    room.game = state;
    room.seq += 1;
    room.rematchVotes.clear();
    return { ok: true, seq: room.seq, board, cell, player: player.role, events, hash: stateHash(state) };
  }

  function voteRematch(token) {
    const player = room.players.find((p) => p.token === token);
    if (!player || room.players.length < 2) return { ready: false };
    room.rematchVotes.add(token);
    if (room.rematchVotes.size >= 2) {
      // Swap X and O fairly on rematch
      room.players.forEach((p) => { p.role = p.role === 'X' ? 'O' : 'X'; });
      room.game = createGame(room.mode);
      room.seq = 0;
      room.rematchVotes.clear();
      return { ready: true, hash: stateHash(room.game) };
    }
    return { ready: false, waitingFor: 1 };
  }

  function syncPayload() {
    return {
      roomId: room.roomId,
      mode: room.mode,
      started: room.started,
      seq: room.seq,
      hash: stateHash(room.game),
      players: room.players.map((p) => ({ name: p.name, role: p.role, connected: p.connected })),
      state: {
        boards: room.game.boards,
        current: room.game.current,
        forced: room.game.forced,
        moves: room.game.moves,
        mode: room.game.mode,
        winner: room.game.winner,
        overtime: room.game.overtime,
        history: [],
        moveLog: room.game.moveLog,
      },
    };
  }

  return { room, join, disconnect, submitMove, voteRematch, syncPayload };
}

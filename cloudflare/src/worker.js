/**
 * FLUX — Cloudflare Worker + SQLite Durable Objects (Free Plan).
 * Uses WebSocket Hibernation API: never pauses, zero cold starts, 100k req/day free.
 *
 * Routes:
 *   GET /health                -> { ok: true }
 *   WS  /ws/lobby              -> global LobbyDO (live online list + random matchmaking)
 *   WS  /ws/room/:code?mode=.. -> per-match RoomDO (authoritative PvP & friend rooms)
 */

import { DurableObject } from 'cloudflare:workers';
import { createLobbyState, createRoomState, generateRoomCode } from './matchmaker.js';
import { computeMatchRatings, makeDefaultEntry } from './leaderboard.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(request.url);

    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'flux-multiplayer' }, { headers: CORS });
    }

    if (url.pathname === '/leaderboard') {
      const id = env.LOBBY.idFromName('global');
      return env.LOBBY.get(id).fetch(request);
    }

    if (url.pathname === '/ws/lobby') {
      const id = env.LOBBY.idFromName('global');
      return env.LOBBY.get(id).fetch(request);
    }

    const roomMatch = url.pathname.match(/^\/ws\/room\/([A-Z0-9]{4,8})$/i);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      const id = env.ROOM.idFromName(code);
      return env.ROOM.get(id).fetch(request);
    }

    return new Response('FLUX multiplayer worker', { status: 200, headers: CORS });
  },
};

export class LobbyDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.lobby = createLobbyState();
    this._initDb();
    // Rebuild lobby presence from live hibernated sockets if woken up
    for (const ws of this.ctx.getWebSockets()) {
      const meta = ws.deserializeAttachment();
      if (meta?.id) {
        const u = this.lobby.upsertUser(meta.id, meta.name, meta.mode);
        if (meta.status) u.status = meta.status;
      }
    }
  }

  _initDb() {
    try {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS leaderboard (
          name TEXT PRIMARY KEY,
          rating INTEGER NOT NULL,
          wins INTEGER NOT NULL,
          losses INTEGER NOT NULL,
          streak INTEGER NOT NULL,
          best_streak INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
    } catch {
      // ignore if SQL unavailable in a local mock
    }
  }

  _getEntry(name) {
    try {
      const rows = this.ctx.storage.sql
        .exec('SELECT name, rating, wins, losses, streak, best_streak FROM leaderboard WHERE name = ?', name)
        .toArray();
      if (rows.length) {
        const r = rows[0];
        return { name: r.name, rating: r.rating, wins: r.wins, losses: r.losses, streak: r.streak, bestStreak: r.best_streak };
      }
    } catch { /* fallback below */ }
    return makeDefaultEntry(name);
  }

  _saveEntry(entry) {
    try {
      this.ctx.storage.sql.exec(
        `INSERT INTO leaderboard (name, rating, wins, losses, streak, best_streak, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET
           rating=excluded.rating, wins=excluded.wins, losses=excluded.losses,
           streak=excluded.streak, best_streak=excluded.best_streak, updated_at=excluded.updated_at`,
        entry.name, entry.rating, entry.wins, entry.losses, entry.streak, entry.bestStreak, Date.now(),
      );
    } catch { /* ignore storage errors */ }
  }

  _topLeaderboard(limit = 10) {
    try {
      return this.ctx.storage.sql
        .exec('SELECT name, rating, wins, losses, streak, best_streak FROM leaderboard ORDER BY rating DESC, wins DESC, best_streak DESC LIMIT ?', limit)
        .toArray()
        .map((r) => ({ name: r.name, rating: r.rating, wins: r.wins, losses: r.losses, streak: r.streak, bestStreak: r.best_streak }));
    } catch {
      return [];
    }
  }

  _broadcastLeaderboard() {
    const payload = JSON.stringify({ type: 'leaderboard', top: this._topLeaderboard(10) });
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(payload); } catch { /* closed */ }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/leaderboard') {
      return Response.json({ top: this._topLeaderboard(10) }, { headers: CORS });
    }
    if (url.pathname === '/report' && request.method === 'POST') {
      try {
        const body = await request.json();
        const winnerName = String(body.winnerName || '').trim().slice(0, 18);
        const loserName = String(body.loserName || '').trim().slice(0, 18);
        if (winnerName && loserName && winnerName !== loserName) {
          const updated = computeMatchRatings(this._getEntry(winnerName), this._getEntry(loserName));
          this._saveEntry(updated.winner);
          this._saveEntry(updated.loser);
          this._broadcastLeaderboard();
        }
        return Response.json({ ok: true, top: this._topLeaderboard(10) }, { headers: CORS });
      } catch {
        return Response.json({ ok: false }, { status: 400, headers: CORS });
      }
    }
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const id = crypto.randomUUID();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, name: `Builder-${id.slice(0, 3).toUpperCase()}`, mode: 'classic', status: 'idle' });
    return new Response(null, { status: 101, webSocket: client });
  }

  _send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch { /* socket closed */ }
  }

  _socketById(targetId) {
    return this.ctx.getWebSockets().find((s) => s.deserializeAttachment()?.id === targetId);
  }

  _broadcastPresence() {
    const users = this.lobby.snapshot();
    const payload = JSON.stringify({ type: 'presence', count: users.length, users });
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(payload); } catch { /* closed */ }
    }
  }

  _saveStatus(id) {
    const ws = this._socketById(id);
    const u = this.lobby.users.get(id);
    if (ws && u) ws.serializeAttachment({ id: u.id, name: u.name, mode: u.mode, status: u.status });
  }

  /** Rebuild/prune in-memory lobby strictly from live attached WebSockets. */
  _syncFromSockets() {
    const liveIds = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      const meta = ws.deserializeAttachment();
      if (!meta?.id) continue;
      liveIds.add(meta.id);
      const u = this.lobby.upsertUser(meta.id, meta.name, meta.mode);
      if (meta.status && u.status !== meta.status) {
        u.status = meta.status;
      }
    }
    for (const id of Array.from(this.lobby.users.keys())) {
      if (!liveIds.has(id)) this.lobby.removeUser(id);
    }
  }

  async webSocketMessage(ws, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const meta = ws.deserializeAttachment();
    if (!meta?.id) return;

    if (msg.type === 'ping') {
      this._send(ws, { type: 'pong', ts: msg.ts });
      return;
    }

    if (msg.type === 'hello') {
      this._syncFromSockets();
      const u = this.lobby.upsertUser(meta.id, msg.name, msg.mode);
      this._saveStatus(u.id);
      this._send(ws, { type: 'welcome', id: u.id, name: u.name });
      this._send(ws, { type: 'leaderboard', top: this._topLeaderboard(10) });
      this._broadcastPresence();
      return;
    }

    if (msg.type === 'queue') {
      this._syncFromSockets();
      const mode = msg.mode === 'quick' ? 'quick' : 'classic';
      const user = this.lobby.upsertUser(meta.id, msg.name || meta.name, mode);
      this.lobby.enqueue(user.id, mode);
      this._saveStatus(user.id);

      const { matches, waiting } = this.lobby.pairQueued(mode);
      for (const m of matches) {
        const [p1, p2] = m.players;
        const s1 = this._socketById(p1.id);
        const s2 = this._socketById(p2.id);
        this._saveStatus(p1.id);
        this._saveStatus(p2.id);
        if (s1) this._send(s1, { type: 'matchFound', roomId: m.roomId, mode: m.mode, role: p1.role, opponent: p2.name });
        if (s2) this._send(s2, { type: 'matchFound', roomId: m.roomId, mode: m.mode, role: p2.role, opponent: p1.name });
      }
      const otherMode = mode === 'quick' ? 'classic' : 'quick';
      const waitingOtherMode = Array.from(this.lobby.users.values()).filter(
        (u) => u.status === 'queued' && u.mode === otherMode,
      ).length;
      const idleOthers = Array.from(this.lobby.users.values()).filter(
        (u) => u.status === 'idle' && u.id !== user.id,
      ).length;
      for (const waitId of waiting) {
        const sw = this._socketById(waitId);
        if (sw) {
          const msgText = waitingOtherMode > 0
            ? `1+ player is waiting in ${otherMode.toUpperCase()} mode — switch mode to match instantly!`
            : idleOthers > 0
              ? `Waiting — ${idleOthers} player${idleOthers > 1 ? 's' : ''} online (not searching yet).`
              : 'Not enough players online — waiting for a challenger…';
          this._send(sw, {
            type: 'queueStatus',
            status: 'waiting',
            notEnoughPlayers: true,
            waitingOtherMode,
            idleOthers,
            message: msgText,
          });
        }
      }
      this._broadcastPresence();
      return;
    }

    if (msg.type === 'cancelQueue') {
      this.lobby.dequeue(meta.id);
      this._saveStatus(meta.id);
      this._broadcastPresence();
      return;
    }

    if (msg.type === 'createRoom') {
      const mode = msg.mode === 'quick' ? 'quick' : 'classic';
      this._send(ws, { type: 'roomCreated', roomId: generateRoomCode(), mode });
    }
  }

  async webSocketClose(ws) {
    const meta = ws.deserializeAttachment();
    if (meta?.id) this.lobby.removeUser(meta.id);
    this._broadcastPresence();
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}

export class RoomDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.manager = null;
    this.reportedMatch = false;
  }

  async _reportMatchWinner(winnerRole) {
    if (this.reportedMatch || !this.manager || !winnerRole) return;
    const w = this.manager.room.players.find((p) => p.role === winnerRole);
    const l = this.manager.room.players.find((p) => p.role !== winnerRole);
    if (!w || !l) return;
    this.reportedMatch = true;
    try {
      const lobbyId = this.env.LOBBY.idFromName('global');
      await this.env.LOBBY.get(lobbyId).fetch(new Request('https://internal/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ winnerName: w.name, loserName: l.name }),
      }));
    } catch { /* non-fatal — match result still valid */ }
  }

  _ensureRoom(code, mode) {
    if (!this.manager) {
      this.manager = createRoomState(code, mode);
    }
    return this.manager;
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const url = new URL(request.url);
    const code = url.pathname.split('/').pop().toUpperCase();
    const mode = url.searchParams.get('mode') === 'quick' ? 'quick' : 'classic';
    this._ensureRoom(code, mode);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ code, token: null });
    return new Response(null, { status: 101, webSocket: client });
  }

  _send(ws, obj) {
    try { ws.send(JSON.stringify(obj)); } catch { /* closed */ }
  }

  _broadcast(obj, excludeWs = null) {
    const data = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === excludeWs) continue;
      try { ws.send(data); } catch { /* closed */ }
    }
  }

  async webSocketMessage(ws, raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    const meta = ws.deserializeAttachment() || {};
    const mgr = this._ensureRoom(meta.code || 'ROOM1', msg.mode);

    if (msg.type === 'ping') {
      this._send(ws, { type: 'pong', ts: msg.ts });
      return;
    }

    if (msg.type === 'join' || msg.type === 'rejoin') {
      const token = String(msg.token || crypto.randomUUID());
      const res = mgr.join(token, msg.name, msg.role || null);
      if (!res.ok) {
        this._send(ws, { type: 'error', message: res.error });
        return;
      }
      ws.serializeAttachment({ code: mgr.room.roomId, token });
      this._send(ws, {
        type: 'joined',
        token,
        role: res.player.role,
        rejoined: res.rejoined,
        ...mgr.syncPayload(),
      });
      if (mgr.room.started) {
        if (res.rejoined) {
          this._broadcast({ type: 'opponentReconnected', name: res.player.name }, ws);
        } else {
          this._broadcast({ type: 'roomReady', ...mgr.syncPayload() });
        }
      }
      return;
    }

    if (msg.type === 'resync') {
      this._send(ws, { type: 'resync', ...mgr.syncPayload() });
      return;
    }

    if (msg.type === 'move') {
      const res = mgr.submitMove(meta.token, Number(msg.seq), Number(msg.board), Number(msg.cell));
      if (!res.ok) {
        this._send(ws, { type: 'moveRejected', error: res.error, resync: Boolean(res.resync) });
        if (res.resync) this._send(ws, { type: 'resync', ...mgr.syncPayload() });
        return;
      }
      this._send(ws, { type: 'ack', seq: res.seq, hash: res.hash });
      this._broadcast({
        type: 'opponentMove',
        seq: res.seq,
        board: res.board,
        cell: res.cell,
        player: res.player,
        hash: res.hash,
      }, ws);
      if (mgr.room.game.winner) {
        await this._reportMatchWinner(mgr.room.game.winner);
      }
      return;
    }

    if (msg.type === 'rematch') {
      const res = mgr.voteRematch(meta.token);
      if (res.ready) {
        this.reportedMatch = false;
        this._broadcast({ type: 'rematchStart', ...mgr.syncPayload() });
      } else {
        this._broadcast({ type: 'rematchWaiting' }, ws);
      }
      return;
    }

    if (msg.type === 'leave') {
      const leaver = mgr.room.players.find((p) => p.token === meta.token);
      const stayer = mgr.room.players.find((p) => p.token !== meta.token);
      mgr.disconnect(meta.token);
      this._broadcast({ type: 'opponentLeft' }, ws);
      if (mgr.room.started && mgr.room.game.moves > 0 && mgr.room.game.winner === null && leaver && stayer) {
        await this._reportMatchWinner(stayer.role);
      }
    }
  }

  async webSocketClose(ws) {
    const meta = ws.deserializeAttachment();
    if (this.manager && meta?.token) {
      this.manager.disconnect(meta.token);
      this._broadcast({ type: 'opponentDisconnected' }, ws);
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}

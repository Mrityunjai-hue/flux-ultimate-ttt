/**
 * Unit tests for FLUX online matchmaking & authoritative room sync logic.
 * Run with:  node --test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createLobbyState,
  createRoomState,
  stateHash,
  generateRoomCode,
} from '../cloudflare/src/matchmaker.js';

test('matchmaker: 1 player queued flags notEnoughPlayers', () => {
  const lobby = createLobbyState();
  lobby.upsertUser('u1', 'Alice', 'classic');
  lobby.enqueue('u1', 'classic');

  const res = lobby.pairQueued('classic');
  assert.equal(res.matches.length, 0);
  assert.deepEqual(res.waiting, ['u1']);
  assert.equal(res.notEnoughPlayers, true);
});

test('matchmaker: 2 players queued pair randomly with X and O', () => {
  const lobby = createLobbyState();
  lobby.upsertUser('u1', 'Alice', 'quick');
  lobby.upsertUser('u2', 'Bob', 'quick');
  lobby.enqueue('u1', 'quick');
  lobby.enqueue('u2', 'quick');

  const res = lobby.pairQueued('quick', () => 0.25);
  assert.equal(res.matches.length, 1);
  assert.equal(res.waiting.length, 0);
  assert.equal(res.notEnoughPlayers, false);
  const roles = res.matches[0].players.map((p) => p.role).sort();
  assert.deepEqual(roles, ['O', 'X']);
});

test('matchmaker: 3 players queued pairs 2 and leaves 1 with notEnoughPlayers', () => {
  const lobby = createLobbyState();
  lobby.upsertUser('u1', 'Alice', 'classic');
  lobby.upsertUser('u2', 'Bob', 'classic');
  lobby.upsertUser('u3', 'Cara', 'classic');
  lobby.enqueue('u1', 'classic');
  lobby.enqueue('u2', 'classic');
  lobby.enqueue('u3', 'classic');

  const res = lobby.pairQueued('classic');
  assert.equal(res.matches.length, 1);
  assert.equal(res.waiting.length, 1);
  assert.equal(res.notEnoughPlayers, true);
});

test('matchmaker: classic and quick queues stay separated', () => {
  const lobby = createLobbyState();
  lobby.upsertUser('u1', 'Alice', 'classic');
  lobby.upsertUser('u2', 'Bob', 'quick');
  lobby.enqueue('u1', 'classic');
  lobby.enqueue('u2', 'quick');

  assert.equal(lobby.pairQueued('classic').notEnoughPlayers, true);
  assert.equal(lobby.pairQueued('quick').notEnoughPlayers, true);
});

test('room: create, join, reject 3rd player, authoritative move sync & rematch swap', () => {
  const mgr = createRoomState(generateRoomCode(), 'classic');
  const p1 = mgr.join('tok1', 'Alice', 'X');
  const p2 = mgr.join('tok2', 'Bob', 'O');
  const p3 = mgr.join('tok3', 'Eve');

  assert.equal(p1.ok, true);
  assert.equal(p2.ok, true);
  assert.equal(p3.ok, false);
  assert.equal(mgr.room.started, true);

  // Wrong turn rejected
  const wrongTurn = mgr.submitMove('tok2', 1, 4, 4);
  assert.equal(wrongTurn.ok, false);

  // Valid X move accepted with matching hash
  const m1 = mgr.submitMove('tok1', 1, 4, 4);
  assert.equal(m1.ok, true);
  assert.equal(m1.seq, 1);
  assert.equal(m1.hash, stateHash(mgr.room.game));

  // Duplicate seq rejected with resync flag
  const dup = mgr.submitMove('tok2', 1, 4, 0);
  assert.equal(dup.ok, false);
  assert.equal(dup.resync, true);

  // Valid O move accepted
  const m2 = mgr.submitMove('tok2', 2, 4, 0);
  assert.equal(m2.ok, true);
  assert.equal(m2.seq, 2);

  // Rejoin restores connection without creating a 3rd slot
  mgr.disconnect('tok1');
  const rejoin = mgr.join('tok1', 'Alice');
  assert.equal(rejoin.ok, true);
  assert.equal(rejoin.rejoined, true);
  assert.equal(mgr.room.players.length, 2);

  // Rematch requires both votes and swaps roles
  assert.equal(mgr.voteRematch('tok1').ready, false);
  const rematch = mgr.voteRematch('tok2');
  assert.equal(rematch.ready, true);
  assert.equal(mgr.room.seq, 0);
  assert.equal(mgr.room.players.find((p) => p.token === 'tok1').role, 'O');
  assert.equal(mgr.room.players.find((p) => p.token === 'tok2').role, 'X');
});

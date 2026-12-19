/**
 * FLUX — Web Worker CPU AI (type: 'module').
 * Alpha-beta search with move ordering, iterative deepening (Hard),
 * and shared Hint search. Never touches DOM.
 */

import { legalMoves, applyMove, previewMove } from '../engine/rules.js';
import { evaluate, orderMoves } from '../engine/ai-eval.js';

const INF = 1e9;
const WIN_SCORE = 100000;

function stripHistory(state) {
  return {
    boards: state.boards,
    current: state.current,
    forced: state.forced,
    moves: state.moves,
    mode: state.mode,
    winner: state.winner,
    overtime: state.overtime,
    history: [],
    moveLog: [],
  };
}

function alphaBeta(state, depth, alpha, beta, rootPlayer, ply, deadline) {
  if (Date.now() >= deadline) {
    return { score: evaluate(state, rootPlayer), timedOut: true };
  }
  if (state.winner !== null) {
    const score = state.winner === rootPlayer ? WIN_SCORE - ply : -WIN_SCORE + ply;
    return { score, timedOut: false };
  }
  const moves = legalMoves(state);
  if (depth === 0 || moves.length === 0) {
    return { score: evaluate(state, rootPlayer), timedOut: false };
  }

  const ordered = orderMoves(state, moves);
  // Keep search responsive when free choice exposes up to 50+ moves
  const cap = ordered.length > 24 && depth >= 3 ? 20 : ordered.length;
  const maximizing = state.current === rootPlayer;
  let bestScore = maximizing ? -INF : INF;

  for (let i = 0; i < cap; i++) {
    const { state: next } = applyMove(state, ordered[i]);
    const res = alphaBeta(next, depth - 1, alpha, beta, rootPlayer, ply + 1, deadline);
    if (res.timedOut) return res;
    if (maximizing) {
      if (res.score > bestScore) bestScore = res.score;
      if (bestScore > alpha) alpha = bestScore;
    } else {
      if (res.score < bestScore) bestScore = res.score;
      if (bestScore < beta) beta = bestScore;
    }
    if (beta <= alpha) break;
  }

  return { score: bestScore, timedOut: false };
}

function searchRoot(state, maxDepth, timeBoxMs) {
  const rootPlayer = state.current;
  const moves = orderMoves(state, legalMoves(state));
  if (moves.length === 0) return { move: null, score: 0, depth: 0 };
  if (moves.length === 1) return { move: moves[0], score: 0, depth: 1 };

  const deadline = Date.now() + timeBoxMs;
  let bestMove = moves[0];
  let bestScore = -INF;
  let secondMove = moves[1];
  let completedDepth = 0;

  for (let d = 1; d <= maxDepth; d++) {
    let iterBest = null;
    let iterSecond = null;
    let iterScore = -INF;
    let alpha = -INF;
    let timedOut = false;

    for (const move of moves) {
      if (Date.now() >= deadline) {
        timedOut = true;
        break;
      }
      const { state: next } = applyMove(state, move);
      const res = alphaBeta(next, d - 1, alpha, INF, rootPlayer, 1, deadline);
      if (res.timedOut) {
        timedOut = true;
        break;
      }
      if (res.score > iterScore) {
        iterSecond = iterBest;
        iterScore = res.score;
        iterBest = move;
      } else if (!iterSecond) {
        iterSecond = move;
      }
      if (res.score > alpha) alpha = res.score;
    }

    if (timedOut) break;
    if (iterBest) {
      bestMove = iterBest;
      secondMove = iterSecond || iterBest;
      bestScore = iterScore;
      completedDepth = d;
    }
  }

  return { move: bestMove, secondMove, score: bestScore, depth: completedDepth };
}

function pickEasy(state) {
  const moves = legalMoves(state);
  if (moves.length === 0) return null;
  const ordered = orderMoves(state, moves);
  // 30% chance to make a deliberate mistake (skip win/block)
  if (Math.random() < 0.3) {
    return moves[Math.floor(Math.random() * moves.length)];
  }
  const top = ordered[0];
  if (previewMove(state, top).claims) return top;
  // Take block if top was a block (orderMoves puts wins at 1000, blocks at 500)
  const opponent = state.current === 'X' ? 'O' : 'X';
  const oppState = { ...state, current: opponent };
  const oppWins = moves.filter((m) => previewMove(oppState, m).claims);
  if (oppWins.length > 0) return oppWins[0];
  return moves[Math.floor(Math.random() * moves.length)];
}

self.onmessage = (e) => {
  const { type, reqId, state, difficulty } = e.data || {};
  if (!state) return;
  const clean = stripHistory(state);

  if (type === 'hint') {
    const res = searchRoot(clean, 3, 450);
    self.postMessage({ type: 'hint', reqId, move: res.move, score: res.score });
    return;
  }

  if (type === 'search') {
    let move = null;
    let score = 0;

    if (difficulty === 'cpu-easy') {
      move = pickEasy(clean);
    } else if (difficulty === 'cpu-medium') {
      const res = searchRoot(clean, 2, 400);
      score = res.score;
      move = Math.random() < 0.15 && res.secondMove ? res.secondMove : res.move;
    } else {
      // Hard: iterative deepening up to depth 4, 600ms time-box
      const res = searchRoot(clean, 4, 600);
      score = res.score;
      move = res.move;
    }

    self.postMessage({ type: 'move', reqId, move, score });
  }
};

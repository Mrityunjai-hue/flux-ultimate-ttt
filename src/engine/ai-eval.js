/**
 * FLUX — Ultimate Tic Tac Toe with vanishing-marks rule
 * AI evaluation: pure functions, zero DOM / browser API access.
 *
 * Exports:
 *   evaluate    — heuristic position score for alpha-beta
 *   orderMoves  — sort legal moves best-first for move ordering (Task 2.2)
 *
 * Requirements addressed: 9.2, 9.3
 */

import { WIN_LINES, previewMove } from './rules.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const SCORE_CLAIMED_BOARD   =  100;  // per board owned by subject player
const SCORE_TWO_IN_A_ROW    =   10;  // per threat on an unclaimed board
const SCORE_MACRO_POTENTIAL =    5;  // per macro line with no opponent claim
const SCORE_SEND_CONTEST    =    2;  // sending opponent to contested board
const SCORE_VANISH_PENALTY  =    3;  // per mark one-away from vanishing

// ─── Internal helpers ─────────────────────────────────────────────────────────

/**
 * Count two-in-a-row threats for `player` on a single board's `cells` array.
 * A threat is a WIN_LINE where the player holds exactly 2 cells and the third
 * is empty (not held by either player).
 *
 * @param {(null|'X'|'O')[]} cells
 * @param {'X'|'O'} player
 * @returns {number}
 */
function countThreats(cells, player) {
  let threats = 0;
  for (const [a, b, c] of WIN_LINES) {
    const vals = [cells[a], cells[b], cells[c]];
    const mine  = vals.filter(v => v === player).length;
    const empty = vals.filter(v => v === null).length;
    if (mine === 2 && empty === 1) threats++;
  }
  return threats;
}

/**
 * Returns true if `player` can win on the next move on this board (has a
 * two-in-a-row with an empty completing cell that is currently playable).
 * Used for quick opponent-threat detection in orderMoves.
 *
 * @param {import('./rules.js').BoardState} board
 * @param {'X'|'O'} player
 * @returns {boolean}
 */
function boardHasWinningThreat(board, player) {
  if (board.owner !== null) return false;
  for (const [a, b, c] of WIN_LINES) {
    const vals = [board.cells[a], board.cells[b], board.cells[c]];
    const mine  = vals.filter(v => v === player).length;
    const empty = vals.filter(v => v === null).length;
    if (mine === 2 && empty === 1) return true;
  }
  return false;
}

/**
 * Count how many macro WIN_LINEs are "alive" for `player`:
 * a line where none of the three boards is owned by the opponent.
 *
 * @param {import('./rules.js').GameState} state
 * @param {'X'|'O'} player
 * @param {'X'|'O'} opponent
 * @returns {number}
 */
function countMacroLines(state, player, opponent) {
  let count = 0;
  for (const [a, b, c] of WIN_LINES) {
    const blocked = [a, b, c].some(i => state.boards[i].owner === opponent);
    if (!blocked) count++;
  }
  return count;
}

/**
 * Heuristic "contest level" of a board — higher means more marks, more
 * contested, so sending the opponent there restricts them more.
 * Returns a value in [0, 1] where 1 means fully played.
 *
 * @param {import('./rules.js').BoardState} board
 * @returns {number}
 */
function boardContestLevel(board) {
  if (board.owner !== null) return 0; // claimed boards are irrelevant as targets
  const occupied = board.cells.filter(c => c !== null).length;
  return occupied / 9;
}

// ─── evaluate ─────────────────────────────────────────────────────────────────

/**
 * Returns a heuristic score for `state` from `player`'s perspective.
 *
 * Five components (Requirement 9.3):
 *   +100 / -100  per board claimed by player / opponent
 *   +10  / -10   per two-in-a-row threat on an unclaimed board
 *   +5   / -5    per macro-line with no opponent claim
 *   +2   / -2    send-destination value (opponent sent to contested vs free)
 *   -3           per mark one vanish away (oldest in a full 3-mark queue)
 *
 * @param {import('./rules.js').GameState} state
 * @param {'X'|'O'} player
 * @returns {number}
 */
export function evaluate(state, player) {
  const opponent = player === 'X' ? 'O' : 'X';
  let score = 0;

  // ── Component 1: claimed-board score ─────────────────────────────────────
  for (const board of state.boards) {
    if (board.owner === player)   score += SCORE_CLAIMED_BOARD;
    if (board.owner === opponent) score -= SCORE_CLAIMED_BOARD;
  }

  // ── Component 2: two-in-a-row threats ────────────────────────────────────
  for (const board of state.boards) {
    if (board.owner !== null) continue; // frozen boards contribute nothing
    score += countThreats(board.cells, player)   * SCORE_TWO_IN_A_ROW;
    score -= countThreats(board.cells, opponent) * SCORE_TWO_IN_A_ROW;
  }

  // ── Component 3: macro-line potential ────────────────────────────────────
  score += countMacroLines(state, player, opponent)   * SCORE_MACRO_POTENTIAL;
  score -= countMacroLines(state, opponent, player)   * SCORE_MACRO_POTENTIAL;

  // ── Component 4: send-destination value ──────────────────────────────────
  // The move that just occurred forced the opponent to `state.forced`.
  // If forced is non-null, judge its contest level.
  if (state.forced !== null) {
    const level = boardContestLevel(state.boards[state.forced]);
    // High contest level → opponent is restricted → good for us (+2).
    // Low contest level  → opponent has freedom    → bad for us  (-2).
    score += level > 0.3
      ? SCORE_SEND_CONTEST
      : -SCORE_SEND_CONTEST;
  }

  // ── Component 5: vanish-timing penalty ───────────────────────────────────
  // Each of the subject player's marks that is first-in-queue on a full board
  // (queue.length === 3) is one new placement away from vanishing.
  for (const board of state.boards) {
    if (board.owner !== null) continue;
    if (board.order[player].length === 3) score -= SCORE_VANISH_PENALTY;
  }

  return score;
}

// ─── orderMoves ───────────────────────────────────────────────────────────────

/**
 * Returns a new array of `moves` sorted best-first for the current player,
 * using a lightweight priority scorer designed for alpha-beta move ordering.
 *
 * Priority tiers (descending score):
 *   1000 — winning move: `previewMove` reports `claims: true` for this board
 *    500 — blocking move: the opponent has a winning threat on the target board
 *            AND this move's cell is the completing cell of that threat
 *      0 — all other moves (no mutation of original array)
 *
 * @param {import('./rules.js').GameState} state
 * @param {{board: number, cell: number}[]} moves
 * @returns {{board: number, cell: number}[]}
 *
 * Requirements: 9.2
 */
export function orderMoves(state, moves) {
  const opponent = state.current === 'X' ? 'O' : 'X';

  /**
   * Assign a quick ordering score to a single move.
   * @param {{board: number, cell: number}} move
   * @returns {number}
   */
  function scoreMoveForOrdering(move) {
    // ── Tier 1: immediate win (claims this board) ─────────────────────────
    const preview = previewMove(state, move);
    if (preview.claims) return 1000;

    // ── Tier 2: block opponent's winning threat ───────────────────────────
    // The opponent threatens to win if they have a 2-in-a-row on this board
    // and the move's cell is the completing (empty) cell of that threat line.
    const board = state.boards[move.board];
    if (boardHasWinningThreat(board, opponent)) {
      // Check whether this specific cell is a completing cell for the opponent.
      for (const [a, b, c] of WIN_LINES) {
        const vals = [board.cells[a], board.cells[b], board.cells[c]];
        const theirCount = vals.filter(v => v === opponent).length;
        const emptyCount = vals.filter(v => v === null).length;
        if (theirCount === 2 && emptyCount === 1) {
          // Find which index in [a, b, c] is the empty completing cell.
          const completingIdx = [a, b, c][vals.indexOf(null)];
          if (completingIdx === move.cell) return 500;
        }
      }
    }

    // ── Tier 3: all other moves ───────────────────────────────────────────
    return 0;
  }

  // Build scored pairs, sort descending, return move array only.
  return moves
    .map(move => ({ move, score: scoreMoveForOrdering(move) }))
    .sort((a, b) => b.score - a.score)
    .map(({ move }) => move);
}

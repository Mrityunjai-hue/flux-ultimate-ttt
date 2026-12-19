/**
 * FLUX — Ultimate Tic Tac Toe with vanishing-marks rule
 * Pure-function engine: zero DOM / browser API access.
 *
 * Exports:
 *   WIN_LINES       — the eight winning triplets (mini-board and macro grid)
 *   createGame      — Task 1.1
 *   legalMoves      — Task 1.2
 *   previewMove     — Task 1.3
 *   applyMove       — Task 1.4
 *   undo            — Task 1.5
 *   getOldestMarks  — Task 1.6
 *
 * Requirements addressed in this file:
 *   1.1, 1.6, 1.8, 1.15, 1.16, 1.17, 1.21
 */

// ─── Constants ────────────────────────────────────────────────────────────────

/**
 * All eight winning triplets, shared by both mini-board claim detection
 * and macro win detection.
 */
export const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

// ─── createGame ───────────────────────────────────────────────────────────────

/**
 * Returns a valid initial GameState for the given mode.
 *
 * @param {'classic'|'quick'} mode
 * @returns {GameState}
 * @throws {Error} for any mode value other than 'classic' or 'quick'
 */
export function createGame(mode) {
  if (mode !== 'classic' && mode !== 'quick') {
    throw new Error(`unknown mode: ${mode}`);
  }

  return {
    boards: Array.from({ length: 9 }, () => ({
      cells: [null, null, null, null, null, null, null, null, null],
      order: { X: [], O: [] },
      owner: null,
    })),
    current: 'X',
    forced: null,
    moves: 0,
    mode,
    winner: null,
    overtime: false,
    history: [],
    moveLog: [],
  };
}

// ─── previewMove ──────────────────────────────────────────────────────────────

/**
 * Returns a preview of what would happen if the current player placed a mark
 * at the given move, WITHOUT mutating state.
 *
 * @param {GameState} state
 * @param {{board: number, cell: number}} move
 * @returns {{ vanishes: {board:number, cell:number}|null, nextForced: number|null, claims: boolean }}
 *
 * Requirements: 1.17
 */
export function previewMove(state, move) {
  const board = state.boards[move.board];
  const player = state.current;
  const queue = board.order[player];

  // ── vanishes ───────────────────────────────────────────────────────────────
  // Placing this mark would give the player 4 marks on this board (queue
  // already holds 3), so the oldest mark (queue[0]) would be removed.
  const vanishes = queue.length >= 3
    ? { board: move.board, cell: queue[0] }
    : null;

  // ── claims ─────────────────────────────────────────────────────────────────
  // Simulate the cells array after placement + vanish, then check WIN_LINES.
  const cells = board.cells.slice(); // shallow copy is sufficient (cells are primitives)
  cells[move.cell] = player;
  if (vanishes !== null) {
    cells[vanishes.cell] = null;
  }
  const claims = board.owner === null && WIN_LINES.some(
    ([a, b, c]) => cells[a] === player && cells[b] === player && cells[c] === player,
  );

  // ── nextForced ─────────────────────────────────────────────────────────────
  // Claiming the board you send to (move.cell === move.board) also yields free choice.
  const nextForced =
    state.boards[move.cell].owner !== null || (claims && move.cell === move.board)
      ? null
      : move.cell;

  return { vanishes, nextForced, claims };
}

// ─── cloneState (internal helper) ────────────────────────────────────────────

/**
 * Returns a deep clone of `state`.
 * - `boards`: each board's `cells` array and `order.X`/`order.O` arrays are
 *   copied so mutations in the new state never affect the original.
 * - Scalar fields (`current`, `forced`, `moves`, `mode`, `winner`, `overtime`)
 *   are copied by value.
 * - `history` and `moveLog` are shallow-copied (their entries are either
 *   already-frozen snapshots or primitive objects that do not need deep copy).
 *
 * @param {GameState} state
 * @returns {GameState}
 */
function cloneState(state) {
  return {
    boards: state.boards.map((b) => ({
      cells: b.cells.slice(),
      order: { X: b.order.X.slice(), O: b.order.O.slice() },
      owner: b.owner,
    })),
    current: state.current,
    forced: state.forced,
    moves: state.moves,
    mode: state.mode,
    winner: state.winner,
    overtime: state.overtime,
    history: state.history.slice(),
    moveLog: state.moveLog.slice(),
  };
}

/**
 * Returns a history snapshot from `state`: a full deep clone of boards and
 * scalars, but WITHOUT `history` or `moveLog` fields.
 *
 * @param {GameState} state
 * @returns {HistorySnapshot}
 */
function snapshotState(state) {
  return {
    boards: state.boards.map((b) => ({
      cells: b.cells.slice(),
      order: { X: b.order.X.slice(), O: b.order.O.slice() },
      owner: b.owner,
    })),
    current: state.current,
    forced: state.forced,
    moves: state.moves,
    mode: state.mode,
    winner: state.winner,
    overtime: state.overtime,
  };
}

// ─── applyMove ────────────────────────────────────────────────────────────────

/**
 * Applies a legal move and returns the new state plus the ordered event array.
 *
 * Resolution order (Requirement 1.14):
 *   place → [vanish] → [claim] → send → [macroWin | stall | overtime]
 *
 * The original `state` is never mutated.
 *
 * @param {GameState} state
 * @param {{board: number, cell: number}} move
 * @returns {{ state: GameState, events: Event[] }}
 */
export function applyMove(state, move) {
  const events = [];

  // ── 1. Snapshot ─────────────────────────────────────────────────────────────
  // Push a snapshot of the current state (no history/moveLog) onto the history
  // stack, then start working on a fresh clone.
  const snapshot = snapshotState(state);
  const newState = cloneState(state);
  newState.history.push(snapshot);
  newState.moveLog.push({ board: move.board, cell: move.cell });

  const player = newState.current; // capture before flip
  const board = newState.boards[move.board];

  // ── 2. Place ─────────────────────────────────────────────────────────────────
  board.cells[move.cell] = player;
  board.order[player].push(move.cell);
  events.push({ type: 'place', board: move.board, cell: move.cell, player });

  // ── 3. Vanish ────────────────────────────────────────────────────────────────
  if (board.order[player].length > 3) {
    const oldestCell = board.order[player].shift();
    board.cells[oldestCell] = null;
    events.push({ type: 'vanish', board: move.board, cell: oldestCell, player });
  }

  // ── 4. Claim ─────────────────────────────────────────────────────────────────
  let claimWinLine = null;
  if (board.owner === null) {
    for (const [a, b, c] of WIN_LINES) {
      if (
        board.cells[a] === player &&
        board.cells[b] === player &&
        board.cells[c] === player
      ) {
        board.owner = player;
        claimWinLine = [a, b, c];
        events.push({ type: 'claim', board: move.board, player, winLine: [a, b, c] });
        break;
      }
    }
  }

  // ── 5. Send ──────────────────────────────────────────────────────────────────
  const nextForced = newState.boards[move.cell].owner !== null ? null : move.cell;
  newState.forced = nextForced;
  events.push({
    type: 'send',
    fromBoard: move.board,
    fromCell: move.cell,
    toBoard: move.cell,
    freeChoice: nextForced === null,
  });

  // ── 6. Terminal check ────────────────────────────────────────────────────────
  newState.moves += 1;

  // Track whether overtime was already active *before* this move resolved.
  const wasOvertime = state.overtime;

  // Helper: count how many boards the given player currently owns.
  const countOwned = (p) => newState.boards.filter((b) => b.owner === p).length;

  let terminalEmitted = false;

  // 6a. Macro win — Classic mode: a WIN_LINE on the macro grid all owned by player.
  if (!terminalEmitted && newState.mode === 'classic') {
    for (const [b0, b1, b2] of WIN_LINES) {
      if (
        newState.boards[b0].owner === player &&
        newState.boards[b1].owner === player &&
        newState.boards[b2].owner === player
      ) {
        newState.winner = player;
        events.push({ type: 'macroWin', player, winLine: [b0, b1, b2] });
        terminalEmitted = true;
        break;
      }
    }
  }

  // 6b. Macro win — Quick mode: player has claimed ≥ 3 boards.
  if (!terminalEmitted && newState.mode === 'quick') {
    if (countOwned(player) >= 3) {
      // Find the first WIN_LINE (or any 3-board combo) for display.
      let winLine = null;
      for (const [b0, b1, b2] of WIN_LINES) {
        if (
          newState.boards[b0].owner === player &&
          newState.boards[b1].owner === player &&
          newState.boards[b2].owner === player
        ) {
          winLine = [b0, b1, b2];
          break;
        }
      }
      if (winLine === null) {
        // No WIN_LINE alignment yet — collect the three owned board indices.
        const owned = newState.boards
          .map((bd, i) => (bd.owner === player ? i : null))
          .filter((i) => i !== null);
        winLine = [owned[0], owned[1], owned[2]];
      }
      newState.winner = player;
      events.push({ type: 'macroWin', player, winLine });
      terminalEmitted = true;
    }
  }

  // 6c. All boards claimed (no macro winner yet).
  if (!terminalEmitted) {
    const allClaimed = newState.boards.every((b) => b.owner !== null);
    if (allClaimed) {
      const xCount = countOwned('X');
      const oCount = countOwned('O');
      const stallWinner = xCount > oCount ? 'X' : xCount < oCount ? 'O' : null;
      newState.winner = stallWinner;
      events.push({ type: 'stall', winner: stallWinner });
      terminalEmitted = true;
    }
  }

  // 6d. Overtime win: game was already in overtime AND a claim was just made.
  if (!terminalEmitted && wasOvertime && claimWinLine !== null) {
    newState.winner = player;
    events.push({ type: 'stall', winner: player });
    terminalEmitted = true;
  }

  // 6e. Stall cap: 60 moves reached with no macro winner (enter overtime once).
  if (!terminalEmitted && !wasOvertime && newState.moves >= 60) {
    const xCount = countOwned('X');
    const oCount = countOwned('O');
    if (xCount !== oCount) {
      const stallWinner = xCount > oCount ? 'X' : 'O';
      newState.winner = stallWinner;
      events.push({ type: 'stall', winner: stallWinner });
      terminalEmitted = true;
    } else {
      // Tie at stall cap → overtime.
      newState.overtime = true;
      events.push({ type: 'overtime' });
      terminalEmitted = true;
    }
  }

  // ── 7. Flip current player ───────────────────────────────────────────────────
  if (newState.winner === null) {
    newState.current = player === 'X' ? 'O' : 'X';
  }

  return { state: newState, events };
}

// ─── undo ─────────────────────────────────────────────────────────────────────

/**
 * Restores the game state to `plies` moves ago by popping entries from
 * `state.history`.  `moveLog` is never altered — it is a permanent record
 * used for replay.
 *
 * If `plies` exceeds `state.history.length`, the earliest available snapshot
 * is used (i.e. the function goes back as far as the history allows).
 *
 * This is a pure function: `state` is not mutated.
 *
 * @param {GameState} state
 * @param {number} [plies=1]
 * @returns {GameState}
 *
 * Requirements: 1.19
 */
export function undo(state, plies = 1) {
  const clampedPlies = Math.min(plies, state.history.length);

  // Nothing to undo — return a fresh clone to preserve the pure-function contract.
  if (clampedPlies === 0) {
    return cloneState(state);
  }

  const targetIndex = state.history.length - clampedPlies;
  const snapshot = state.history[targetIndex];

  return {
    boards: snapshot.boards.map((b) => ({
      cells: b.cells.slice(),
      order: { X: b.order.X.slice(), O: b.order.O.slice() },
      owner: b.owner,
    })),
    current: snapshot.current,
    forced: snapshot.forced,
    moves: snapshot.moves,
    mode: snapshot.mode,
    winner: snapshot.winner,
    overtime: snapshot.overtime,
    history: state.history.slice(0, targetIndex),
    moveLog: state.moveLog.slice(), // kept intact; never pruned
  };
}

// ─── getOldestMarks ───────────────────────────────────────────────────────────

/**
 * Returns a length-9 array of next-to-vanish cell indices (or null) per board
 * for the given player. Used by the UI to highlight vanish-warn marks in pink.
 *
 * For each board b:
 *   - null  if the board is claimed (frozen)
 *   - null  if the player has fewer than 3 marks on that board (nothing at risk)
 *   - order[player][0]  if the player has exactly 3 marks (the oldest mark would
 *     be removed if they placed a 4th mark here)
 *
 * @param {GameState} state
 * @param {'X'|'O'} player
 * @returns {(null|number)[]}  length 9, one entry per board
 *
 * Requirements: 1.20
 */
export function getOldestMarks(state, player) {
  return state.boards.map((board) => {
    if (board.owner !== null) return null;
    const queue = board.order[player];
    if (queue.length < 3) return null;
    return queue[0];
  });
}

// ─── legalMoves ───────────────────────────────────────────────────────────────

export function legalMoves(state) {
  if (state.winner !== null) return [];
  const moves = [];

  if (state.forced !== null) {
    // Forced board — must not be claimed (defensive guard).
    const board = state.boards[state.forced];
    if (board.owner === null) {
      for (let cell = 0; cell < 9; cell++) {
        if (board.cells[cell] === null) {
          moves.push({ board: state.forced, cell });
        }
      }
    }
  } else {
    // Free choice — all unclaimed boards are eligible.
    for (let b = 0; b < 9; b++) {
      const board = state.boards[b];
      if (board.owner !== null) continue; // claimed boards are frozen
      for (let cell = 0; cell < 9; cell++) {
        if (board.cells[cell] === null) {
          moves.push({ board: b, cell });
        }
      }
    }
  }

  return moves;
}

/**
 * Engine unit tests — Requirement 2
 * Run with:  node --test
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createGame,
  legalMoves,
  previewMove,
  applyMove,
  undo,
  getOldestMarks,
  WIN_LINES,
} from '../src/engine/rules.js';
import { evaluate, orderMoves } from '../src/engine/ai-eval.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Force-plays a sequence of {board, cell} moves from an initial state,
 * ignoring the forced constraint (used only for setup convenience in tests
 * that need a known board configuration).
 */
function playSequence(state, moves) {
  let s = state;
  for (const m of moves) {
    ({ state: s } = applyMove(s, m));
  }
  return s;
}

// ─── getOldestMarks — Requirement 1.20 ───────────────────────────────────────

test('getOldestMarks returns length-9 array', () => {
  const state = createGame('classic');
  const result = getOldestMarks(state, 'X');
  assert.equal(result.length, 9);
});

test('getOldestMarks returns all null on a fresh game', () => {
  const state = createGame('classic');
  const result = getOldestMarks(state, 'X');
  assert.deepEqual(result, [null, null, null, null, null, null, null, null, null]);
});

test('getOldestMarks returns null for boards with fewer than 3 marks', () => {
  // X plays twice on board 0 — not yet at risk
  let state = createGame('classic');
  // X → board 0, cell 0  (forced becomes board 0, so O goes to board 0 too)
  // We only care about X's count, so drive two X plays on board 0.
  // applyMove enforces forced; build a path where X lands on board 0 twice.
  // Turn 1: X plays board 0, cell 0 → O forced to board 0
  ({ state } = applyMove(state, { board: 0, cell: 0 }));
  // Turn 2: O plays board 0, cell 1 → X forced to board 1
  ({ state } = applyMove(state, { board: 0, cell: 1 }));
  // Turn 3: X plays board 1, cell 0 → O forced to board 0
  ({ state } = applyMove(state, { board: 1, cell: 0 }));
  // Turn 4: O plays board 0, cell 2 → X forced to board 2
  ({ state } = applyMove(state, { board: 0, cell: 2 }));
  // Turn 5: X plays board 2, cell 0 → O forced to board 0
  ({ state } = applyMove(state, { board: 2, cell: 0 }));

  // X has marks on boards 0 (cell 0), 1 (cell 0), 2 (cell 0) — 1 mark each.
  // No board has 3 X marks yet.
  const result = getOldestMarks(state, 'X');
  assert.equal(result.length, 9);
  result.forEach((v) => assert.equal(v, null));
});

test('getOldestMarks returns oldest cell index when player has exactly 3 marks on a board', () => {
  // Build a state where X has exactly 3 marks on board 4.
  // We need X to visit board 4 three times. Each X play on board 4 at cell c
  // sends O to board c. We pick cells that send O somewhere safe and eventually
  // bring X back to board 4.
  //
  // Sequence (X always plays on board 4, O plays on whatever board X sent them):
  //  1. X: board 4, cell 5 → O forced to board 5
  //  2. O: board 5, cell 4 → X forced to board 4
  //  3. X: board 4, cell 3 → O forced to board 3
  //  4. O: board 3, cell 4 → X forced to board 4
  //  5. X: board 4, cell 7 → O forced to board 7
  //
  // After move 5 X has played cells [5, 3, 7] on board 4 (order queue = [5,3,7]).
  // Oldest = 5.

  let state = createGame('classic');
  ({ state } = applyMove(state, { board: 4, cell: 5 })); // X
  ({ state } = applyMove(state, { board: 5, cell: 4 })); // O
  ({ state } = applyMove(state, { board: 4, cell: 3 })); // X
  ({ state } = applyMove(state, { board: 3, cell: 4 })); // O
  ({ state } = applyMove(state, { board: 4, cell: 7 })); // X — 3rd mark on board 4

  const result = getOldestMarks(state, 'X');
  assert.equal(result.length, 9);
  // Board 4: X has 3 marks, oldest is cell 5
  assert.equal(result[4], 5);
  // All other boards: X has ≤ 1 mark → null
  [0, 1, 2, 3, 5, 6, 7, 8].forEach((b) => assert.equal(result[b], null));
});

test('getOldestMarks returns null for a claimed board (even if player had 3 marks there)', () => {
  // Claim board 0 for X, then check getOldestMarks returns null for board 0.
  // X wins board 0 with cells 0, 1, 2 (top row). We need to route X to board 0
  // three times and choose cells that form a win.
  //
  //  1. X: board 0, cell 0 → O forced board 0
  //  2. O: board 0, cell 3 → X forced board 3
  //  3. X: board 3, cell 1 → O forced board 1
  //  4. O: board 1, cell 0 → X forced board 0
  //  5. X: board 0, cell 1 → O forced board 1
  //  6. O: board 1, cell 3 → X forced board 3
  //  7. X: board 3, cell 2 → O forced board 2
  //  8. O: board 2, cell 0 → X forced board 0
  //  9. X: board 0, cell 2 → WIN (cells 0,1,2)

  let state = createGame('classic');
  const moves = [
    { board: 0, cell: 0 }, // X
    { board: 0, cell: 3 }, // O
    { board: 3, cell: 1 }, // X
    { board: 1, cell: 0 }, // O
    { board: 0, cell: 1 }, // X
    { board: 1, cell: 3 }, // O
    { board: 3, cell: 2 }, // X
    { board: 2, cell: 0 }, // O
    { board: 0, cell: 2 }, // X — claims board 0
  ];
  for (const m of moves) {
    ({ state } = applyMove(state, m));
  }

  assert.equal(state.boards[0].owner, 'X', 'board 0 should be claimed by X');

  const result = getOldestMarks(state, 'X');
  assert.equal(result[0], null, 'claimed board should return null');
});

test('getOldestMarks does not mutate state', () => {
  let state = createGame('classic');
  ({ state } = applyMove(state, { board: 4, cell: 5 }));
  ({ state } = applyMove(state, { board: 5, cell: 4 }));
  ({ state } = applyMove(state, { board: 4, cell: 3 }));
  ({ state } = applyMove(state, { board: 3, cell: 4 }));
  ({ state } = applyMove(state, { board: 4, cell: 7 }));

  // Deep-copy current order queue for board 4
  const queueBefore = state.boards[4].order.X.slice();

  getOldestMarks(state, 'X');

  assert.deepEqual(state.boards[4].order.X, queueBefore, 'order queue must not be mutated');
});

// ─── undo — Requirement 1.19 / 2.12 ─────────────────────────────────────────

test('undo(state, 1) restores state one move back', () => {
  let state = createGame('classic');
  const before = state;
  ({ state } = applyMove(state, { board: 4, cell: 0 }));

  const restored = undo(state, 1);

  // current player, forced, and move count should match the pre-move state.
  assert.equal(restored.current, before.current);
  assert.equal(restored.forced, before.forced);
  assert.equal(restored.moves, before.moves);
  assert.deepEqual(restored.boards[4].cells, before.boards[4].cells);
});

test('undo(state, 2) restores state two plies back', () => {
  let state = createGame('classic');
  const after0 = state;
  ({ state } = applyMove(state, { board: 4, cell: 0 })); // move 1
  ({ state } = applyMove(state, { board: 0, cell: 4 })); // move 2

  const restored = undo(state, 2);

  assert.equal(restored.moves, after0.moves);
  assert.equal(restored.current, after0.current);
});

test('undo does not alter moveLog', () => {
  let state = createGame('classic');
  ({ state } = applyMove(state, { board: 4, cell: 0 }));
  ({ state } = applyMove(state, { board: 0, cell: 4 }));

  const logBefore = state.moveLog.slice();
  const restored = undo(state, 2);

  assert.deepEqual(restored.moveLog, logBefore);
});

test('undo with plies > history.length clamps to full history', () => {
  let state = createGame('classic');
  ({ state } = applyMove(state, { board: 4, cell: 0 })); // 1 move played

  // Ask to undo 10 plies but only 1 is in history.
  const restored = undo(state, 10);

  assert.equal(restored.moves, 0);
  assert.equal(restored.history.length, 0);
});

test('undo does not mutate the original state', () => {
  let state = createGame('classic');
  ({ state } = applyMove(state, { board: 4, cell: 0 }));

  const histLenBefore = state.history.length;
  undo(state, 1);

  assert.equal(state.history.length, histLenBefore, 'original history must not be modified');
});

test('undo on a state with no history returns a clone of the same state', () => {
  const state = createGame('classic');
  const result = undo(state, 1);

  assert.equal(result.moves, 0);
  assert.equal(result.history.length, 0);
  // Must be a different object (not the same reference).
  assert.notEqual(result, state);
});

// ─── Vanish unblocks a win — Requirement 2.6 ─────────────────────────────────

test('board can be claimed after vanishing rule removes a blocking mark', () => {
  // Validates: Requirement 2.6
  //
  // Setup on board 0:
  //   X marks at cells [1, 3, 6]  (order queue = [1, 3, 6], 3 marks)
  //   O mark  at cell  2          (blocks the top row [0,1,2])
  //
  // X plays board 0, cell 0 (4th X mark) →
  //   oldest X mark (cell 1) vanishes →
  //   remaining X marks: [3, 6, 0] →
  //   WIN_LINE [0, 3, 6] (left column) is now complete →
  //   board 0 must be claimed by X.
  //
  // We construct the pre-move state manually so we can place the exact
  // combination without fighting the forced-board routing constraint.

  const base = createGame('classic');

  // Deep-clone the base state and patch board 0 directly.
  const state = {
    ...base,
    boards: base.boards.map((b, i) => {
      if (i !== 0) return { cells: b.cells.slice(), order: { X: [], O: [] }, owner: null };
      return {
        cells: [
          null, 'X', null,   // row 0: cell 0 empty, cell 1 = X, cell 2 = O (not shown yet)
          'X',  null, null,  // row 1: cell 3 = X
          'X',  null, null,  // row 2: cell 6 = X
        ],
        order: { X: [1, 3, 6], O: [] },
        owner: null,
      };
    }),
    // X is current; no forced board (free choice so X can pick board 0).
    current: 'X',
    forced: null,
  };

  // Place O's blocking mark at cell 2 on board 0.
  state.boards[0].cells[2] = 'O';
  state.boards[0].order.O = [2];

  // Apply X's move: board 0, cell 0.
  const { state: newState, events } = applyMove(state, { board: 0, cell: 0 });

  // 1. The oldest X mark (cell 1) must have vanished.
  const vanishEvent = events.find((e) => e.type === 'vanish');
  assert.ok(vanishEvent, 'a vanish event should have been emitted');
  assert.equal(vanishEvent.board, 0);
  assert.equal(vanishEvent.cell, 1);
  assert.equal(vanishEvent.player, 'X');

  // 2. Board 0 must now be owned by X.
  assert.equal(newState.boards[0].owner, 'X', 'board 0 should be claimed by X');

  // 3. A claim event must have been emitted for board 0.
  const claimEvent = events.find((e) => e.type === 'claim');
  assert.ok(claimEvent, 'a claim event should have been emitted');
  assert.equal(claimEvent.board, 0);
  assert.equal(claimEvent.player, 'X');
  assert.deepEqual(claimEvent.winLine.sort((a, b) => a - b), [0, 3, 6],
    'win line should be the left column [0, 3, 6]');
});

// ─── Free choice when target board is claimed — Requirement 2.5 ──────────────

test('free choice: forced is null when the target board is already claimed', () => {
  // Construct a state with board 4 pre-claimed by X, then play a move whose
  // cell index is 4. The sending rule would normally force the opponent to
  // board 4, but because board 4 is claimed, forced must become null.
  const state = createGame('classic');

  // Deep-clone the boards array and mark board 4 as owned.
  const stateWithClaim = {
    ...state,
    boards: state.boards.map((b, i) => ({
      cells: b.cells.slice(),
      order: { X: b.order.X.slice(), O: b.order.O.slice() },
      owner: i === 4 ? 'X' : b.owner,
    })),
  };

  // Board 0 is unclaimed and free choice applies (forced is null in a fresh
  // game). Play X on board 0, cell 4 — cell index 4 targets board 4.
  // Because board 4 is claimed, the resulting forced should be null.
  const { state: newState, events } = applyMove(stateWithClaim, { board: 0, cell: 4 });

  assert.equal(
    newState.forced,
    null,
    'forced must be null when the destination board is already claimed',
  );

  // The send event should also reflect freeChoice: true.
  const sendEvent = events.find((e) => e.type === 'send');
  assert.ok(sendEvent, 'a send event must be emitted');
  assert.equal(sendEvent.freeChoice, true, 'send event freeChoice must be true');
});

test('free choice: forced is null in a real game sequence when target board gets claimed', () => {
  // Build a real game where board 4 becomes claimed, then verify the first
  // subsequent move with cell index 4 produces forced === null.
  //
  // Claim board 4 for X using cells 0, 1, 2 (top row of board 4).
  // Route:
  //   1. X: board 4, cell 0  → O forced board 0
  //   2. O: board 0, cell 4  → X forced board 4
  //   3. X: board 4, cell 1  → O forced board 1
  //   4. O: board 1, cell 4  → X forced board 4
  //   5. X: board 4, cell 2  → claims board 4 (top row 0,1,2); O forced board 2
  //
  // After move 5 board 4 is claimed. Now play a move with cell index 4 from
  // wherever the opponent is forced (board 2) to trigger the free-choice path.
  //   6. O: board 2, cell 4  → target is board 4 (claimed) → forced must be null

  let state = createGame('classic');
  ({ state } = applyMove(state, { board: 4, cell: 0 })); // 1. X
  ({ state } = applyMove(state, { board: 0, cell: 4 })); // 2. O
  ({ state } = applyMove(state, { board: 4, cell: 1 })); // 3. X
  ({ state } = applyMove(state, { board: 1, cell: 4 })); // 4. O
  ({ state } = applyMove(state, { board: 4, cell: 2 })); // 5. X — claims board 4

  assert.equal(state.boards[4].owner, 'X', 'board 4 must be claimed by X after move 5');
  assert.equal(state.forced, 2, 'O must be forced to board 2 after move 5');

  // 6. O plays board 2, cell 4 — targets claimed board 4.
  const { state: finalState, events } = applyMove(state, { board: 2, cell: 4 });

  assert.equal(
    finalState.forced,
    null,
    'forced must be null when destination board 4 is already claimed',
  );

  const sendEvent = events.find((e) => e.type === 'send');
  assert.ok(sendEvent, 'a send event must be emitted');
  assert.equal(sendEvent.freeChoice, true, 'send event freeChoice must be true');
});

// ─── Vanishing rule — Requirement 2.2 ────────────────────────────────────────

/**
 * Validates: Requirements 2.2
 *
 * Build up 3 X marks on board 0 by routing moves through the sending rule,
 * then place a 4th X mark on board 0. Verify that:
 *   - the oldest mark's cell is now null in cells
 *   - X's queue on board 0 has length ≤ 3
 *   - a 'vanish' event was emitted with the correct board and cell
 *
 * Routing plan (X always targets board 0, O bounces back each turn):
 *   Move 1: X → board 0, cell 4   (oldest so far: cell 4)
 *   Move 2: O → board 4, cell 0   (sends X back to board 0)
 *   Move 3: X → board 0, cell 5   (queue: [4, 5])
 *   Move 4: O → board 5, cell 0   (sends X back to board 0)
 *   Move 5: X → board 0, cell 7   (queue: [4, 5, 7] — 3 marks, oldest = cell 4)
 *   Move 6: O → board 7, cell 0   (sends X back to board 0)
 *   Move 7: X → board 0, cell 8   (4th mark — cell 4 must vanish)
 */
test('placing a 4th mark removes the oldest mark', () => {
  let state = createGame('classic');

  // Build up 3 X marks on board 0 by routing through the sending rule.
  ({ state } = applyMove(state, { board: 0, cell: 4 })); // X: board 0, cell 4 → O forced to board 4
  ({ state } = applyMove(state, { board: 4, cell: 0 })); // O: board 4, cell 0 → X forced to board 0
  ({ state } = applyMove(state, { board: 0, cell: 5 })); // X: board 0, cell 5 → O forced to board 5
  ({ state } = applyMove(state, { board: 5, cell: 0 })); // O: board 5, cell 0 → X forced to board 0
  ({ state } = applyMove(state, { board: 0, cell: 7 })); // X: board 0, cell 7 → O forced to board 7

  // Confirm X has exactly 3 marks on board 0 and cell 4 is the oldest.
  assert.equal(state.boards[0].order.X.length, 3, 'X should have 3 marks on board 0 before the 4th play');
  assert.equal(state.boards[0].order.X[0], 4, 'oldest X mark on board 0 should be cell 4');
  assert.equal(state.boards[0].cells[4], 'X', 'cell 4 on board 0 should be occupied before the 4th play');

  // Route O so X is sent back to board 0.
  ({ state } = applyMove(state, { board: 7, cell: 0 })); // O: board 7, cell 0 → X forced to board 0

  // Place X's 4th mark on board 0.
  const { state: finalState, events } = applyMove(state, { board: 0, cell: 8 }); // X: board 0, cell 8

  // 1. The oldest mark (cell 4) must now be null.
  assert.equal(
    finalState.boards[0].cells[4],
    null,
    'cell 4 on board 0 must be null after the oldest mark vanishes',
  );

  // 2. X's queue on board 0 must not exceed 3.
  assert.ok(
    finalState.boards[0].order.X.length <= 3,
    `X's queue on board 0 must have length ≤ 3; got ${finalState.boards[0].order.X.length}`,
  );

  // 3. A 'vanish' event must have been emitted with board:0 and cell:4.
  const vanishEvent = events.find((e) => e.type === 'vanish');
  assert.ok(vanishEvent !== undefined, "a 'vanish' event must be emitted");
  assert.equal(vanishEvent.board, 0, "vanish event must reference board 0");
  assert.equal(vanishEvent.cell, 4, "vanish event must reference cell 4 (the oldest mark)");
});

// ─── Vanishing rule is per-board — Requirement 2.3 ───────────────────────────

test('vanishing rule is scoped to the board where the 4th mark is placed; other boards are unaffected', () => {
  // Validates: Requirements 2.3
  //
  // Setup goal:
  //   X has 3 marks on board 0 at cells 0, 1, 3 (non-winning triplet) — oldest is cell 0.
  //   X has 2 marks on board 1 at cells 2, 5.
  //   X then places a 4th mark on board 0 to trigger the vanish of cell 0.
  //   Board 1 must remain exactly as it was.
  //
  // We construct the precondition state directly from createGame so the test
  // is concise and not sensitive to routing paths. applyMove is used for the
  // trigger move itself to exercise the real engine vanishing logic.
  //
  // Direct state construction is valid here because:
  //   (a) the forced rule is tested in its own dedicated tests, and
  //   (b) using applyMove to reach this exact configuration would require a
  //       long routing sequence that is itself error-prone and obscures the
  //       intent of this test.

  const state = createGame('classic');

  // Board 0: X holds cells 0, 1, 3 (oldest first in queue). No win line.
  state.boards[0].cells[0] = 'X';
  state.boards[0].cells[1] = 'X';
  state.boards[0].cells[3] = 'X';
  state.boards[0].order.X = [0, 1, 3];

  // Board 1: X holds cells 2, 5.
  state.boards[1].cells[2] = 'X';
  state.boards[1].cells[5] = 'X';
  state.boards[1].order.X = [2, 5];

  // Force X to play on board 0 next (simulates having been sent there).
  state.forced = 0;
  state.current = 'X';

  // Snapshot board 1's cells before the trigger move.
  const board1CellsBefore = state.boards[1].cells.slice();
  const board1OrderBefore = state.boards[1].order.X.slice();

  // ── Trigger the vanish: X plays a 4th mark on board 0 ──
  const { state: after, events } = applyMove(state, { board: 0, cell: 7 });

  // 1. A vanish event was emitted for board 0, cell 0 (the oldest mark).
  const vanishEvents = events.filter((e) => e.type === 'vanish');
  assert.equal(vanishEvents.length, 1, 'exactly one vanish event expected');
  assert.equal(vanishEvents[0].board, 0, 'vanish must be on board 0');
  assert.equal(vanishEvents[0].cell, 0, 'vanish must remove the oldest mark (cell 0)');

  // 2. Board 0: cell 0 is now empty (vanished).
  assert.equal(after.boards[0].cells[0], null, 'board 0 cell 0 should be cleared after vanish');

  // 3. Board 1: cells are completely unchanged.
  assert.deepEqual(
    after.boards[1].cells,
    board1CellsBefore,
    'board 1 cells must be unaffected by the vanish on board 0',
  );

  // 4. Board 1: order queue is completely unchanged.
  assert.deepEqual(
    after.boards[1].order.X,
    board1OrderBefore,
    'board 1 order queue for X must be unaffected by the vanish on board 0',
  );
});

// ─── Sending rule — Requirement 2.4 ──────────────────────────────────────────

test('forced equals cell index after first move (board 4, cell 2 → forced 2)', () => {
  // Validates: Requirements 2.4
  let state = createGame('classic');
  let result;
  ({ state: result } = applyMove(state, { board: 4, cell: 2 }));

  assert.equal(result.forced, 2);
});

test('forced follows the next move (board 2, cell 7 → forced 7)', () => {
  // Validates: Requirements 2.4
  let state = createGame('classic');
  ({ state } = applyMove(state, { board: 4, cell: 2 })); // X: cell 2 → forced=2
  ({ state } = applyMove(state, { board: 2, cell: 7 })); // O: cell 7 → forced=7

  assert.equal(state.forced, 7);
});

test('forced always equals the cell index played — multiple cell indices', () => {
  // Validates: Requirements 2.4
  // Each pair: [board to play on, cell to play in].
  // We start free (forced=null), so the first move may land on any board.
  // After that each move must be on the forced board; we pick cells that keep
  // the chain going to unclaimed boards to avoid triggering free-choice.
  const sequence = [
    { board: 4, cell: 0 }, // X → forced=0
    { board: 0, cell: 5 }, // O → forced=5
    { board: 5, cell: 3 }, // X → forced=3
    { board: 3, cell: 8 }, // O → forced=8
    { board: 8, cell: 1 }, // X → forced=1
    { board: 1, cell: 6 }, // O → forced=6
  ];

  let state = createGame('classic');
  for (const move of sequence) {
    ({ state } = applyMove(state, move));
    assert.equal(
      state.forced,
      move.cell,
      `after playing cell ${move.cell}, forced should be ${move.cell} but got ${state.forced}`,
    );
  }
});

test('forced is set to cell index even when that board is not yet claimed', () => {
  // Validates: Requirements 2.4
  // Playing cell 6 on a fresh game should force the opponent to board 6.
  let state = createGame('classic');
  ({ state } = applyMove(state, { board: 4, cell: 6 }));

  assert.equal(state.forced, 6);
  assert.equal(state.boards[6].owner, null, 'board 6 should not be claimed yet');
});

// ─── Overtime — Requirement 2.11 ─────────────────────────────────────────────

test('overtime activates when stall cap ends in a claimed-board tie', () => {
  // Validates: Requirement 2.11
  //
  // Construct a state at moves=59 with X owning boards 0 and 1, O owning
  // boards 2 and 3 (2 each — a tie). Then apply a 60th move that does NOT
  // claim another board. The engine must enter overtime rather than declare
  // a winner.
  //
  // We build the state directly (same pattern used in other tests above) so
  // the test stays concise without needing a 59-move routing sequence.

  const base = createGame('classic');

  const state = {
    ...base,
    boards: base.boards.map((b, i) => {
      // Boards 0, 1 → owned by X. Boards 2, 3 → owned by O.
      // All other boards: empty and unclaimed.
      if (i === 0 || i === 1) {
        return { cells: ['X','X','X','O',null,null,null,null,null], order: { X: [0,1,2], O: [3] }, owner: 'X' };
      }
      if (i === 2 || i === 3) {
        return { cells: ['O','O','O','X',null,null,null,null,null], order: { X: [3], O: [0,1,2] }, owner: 'O' };
      }
      return { cells: b.cells.slice(), order: { X: [], O: [] }, owner: null };
    }),
    current: 'X',
    forced: null,
    moves: 59,       // next move will be the 60th
    winner: null,
    overtime: false,
  };

  // The 60th move: X plays on board 4, cell 0 — no win line possible from a
  // single mark, so no claim occurs on this move.
  const { state: after, events } = applyMove(state, { board: 4, cell: 0 });

  // 1. Overtime flag must be set.
  assert.equal(after.overtime, true, 'overtime must be true after a tied stall cap');

  // 2. No winner yet — game continues in overtime.
  assert.equal(after.winner, null, 'winner must be null when overtime starts');

  // 3. An 'overtime' event must have been emitted.
  const overtimeEvent = events.find((e) => e.type === 'overtime');
  assert.ok(overtimeEvent, "an 'overtime' event must be emitted");
});

test('overtime sudden death: next board claim ends the game', () => {
  // Validates: Requirement 2.11
  //
  // Start from an overtime state (moves=60, overtime=true, X owns 2 boards,
  // O owns 2 boards). Drive the game until X claims board 4, and verify that
  // the engine immediately declares X as winner.
  //
  // We build the overtime state directly and then route moves so X can claim
  // board 4 by forming a winning line there.
  //
  // Board 4 setup: give X cells 0 and 3 already (two marks, no win yet).
  // O has cell 1 on board 4 (a non-threatening mark).
  // X is forced to board 4 and plays cell 6 → forms column [0,3,6] → claims board 4.

  const base = createGame('classic');

  const overtimeState = {
    ...base,
    boards: base.boards.map((b, i) => {
      if (i === 0 || i === 1) {
        return { cells: ['X','X','X','O',null,null,null,null,null], order: { X: [0,1,2], O: [3] }, owner: 'X' };
      }
      if (i === 2 || i === 3) {
        return { cells: ['O','O','O','X',null,null,null,null,null], order: { X: [3], O: [0,1,2] }, owner: 'O' };
      }
      if (i === 4) {
        // Board 4: X has cells 0 and 3; O has cell 1. Cell 6 is free for X to win.
        return {
          cells: ['X','O',null, 'X',null,null, null,null,null],
          order: { X: [0, 3], O: [1] },
          owner: null,
        };
      }
      return { cells: b.cells.slice(), order: { X: [], O: [] }, owner: null };
    }),
    current: 'X',
    forced: 4,       // X is forced to board 4
    moves: 60,
    winner: null,
    overtime: true,  // already in overtime
  };

  // X plays board 4, cell 6 → forms column [0, 3, 6] → claims board 4.
  const { state: after, events } = applyMove(overtimeState, { board: 4, cell: 6 });

  // 1. Board 4 must be claimed by X.
  assert.equal(after.boards[4].owner, 'X', 'board 4 must be claimed by X');

  // 2. Winner must be X immediately after the overtime claim.
  assert.equal(after.winner, 'X', 'winner must be X after claiming a board in overtime');

  // 3. A 'stall' event (used for overtime wins) must have been emitted with winner X.
  const stallEvent = events.find((e) => e.type === 'stall');
  assert.ok(stallEvent, "a 'stall' event must be emitted for the overtime win");
  assert.equal(stallEvent.winner, 'X', "stall event winner must be 'X'");
});

// ─── All-boards-claimed result — Requirement 2.9 ─────────────────────────────

test('all boards claimed: player with more boards wins (X claims 9th, wins 5–4)', () => {
  // Validates: Requirements 2.9
  //
  // Setup: 8 of 9 boards are pre-claimed in a drawn macro-grid configuration
  // — no classic win line is complete for either player. X owns boards 0,2,3,4
  // (4 boards) and O owns boards 1,5,6,8 (4 boards). Board 7 is the 9th,
  // set up for X to claim with one move.
  //
  // After X claims board 7: X owns 5 boards {0,2,3,4,7}, O owns 4 boards
  // {1,5,6,8}. Board 7 completes no classic macro win line for X (checked:
  // [6,7,8] requires O's board 6; [1,4,7] requires O's board 1), so the
  // engine falls through to the all-boards-claimed stall path.
  //
  // Expected: stall event with winner 'X'; state.winner === 'X'.

  const state = createGame('classic');

  // Pre-claim: X → {0,2,3,4}; O → {1,5,6,8}.
  for (const b of [0, 2, 3, 4]) state.boards[b].owner = 'X';
  for (const b of [1, 5, 6, 8]) state.boards[b].owner = 'O';

  // Set up board 7 so X can win it in one move: X has cells 0 and 1,
  // cell 2 is empty (top row [0,1,2] is the win line).
  state.boards[7].cells[0] = 'X';
  state.boards[7].cells[1] = 'X';
  state.boards[7].order.X = [0, 1];

  // X plays on board 7 (free choice; forced is null in a fresh state).
  state.current = 'X';
  state.forced = null;

  const { state: newState, events } = applyMove(state, { board: 7, cell: 2 });

  // Board 7 must now be owned by X.
  assert.equal(newState.boards[7].owner, 'X', 'X must claim board 7');

  // All 9 boards are now claimed.
  const allClaimed = newState.boards.every((b) => b.owner !== null);
  assert.ok(allClaimed, 'all 9 boards must be claimed');

  // X has 5 boards, O has 4.
  const xCount = newState.boards.filter((b) => b.owner === 'X').length;
  const oCount = newState.boards.filter((b) => b.owner === 'O').length;
  assert.equal(xCount, 5, 'X must own 5 boards');
  assert.equal(oCount, 4, 'O must own 4 boards');

  // The game winner must be X.
  assert.equal(newState.winner, 'X', 'winner must be X (more claimed boards)');

  // A stall event must have been emitted with winner: 'X'.
  const stallEvent = events.find((e) => e.type === 'stall');
  assert.ok(stallEvent, "a 'stall' event must be emitted");
  assert.equal(stallEvent.winner, 'X', "stall event winner must be 'X'");
});

test('all boards claimed: player with more boards wins (O claims 9th, wins 5–4)', () => {
  // Validates: Requirements 2.9
  //
  // Mirror of the previous test, with players swapped. O owns boards 0,2,3,4
  // (4 boards) and X owns boards 1,5,6,8 (4 boards). Board 7 is the 9th,
  // set up for O to claim with one move.
  //
  // After O claims board 7: O owns 5 boards {0,2,3,4,7}, X owns 4 boards
  // {1,5,6,8}. Board 7 completes no classic macro win line for O (checked:
  // [6,7,8] requires X's board 6; [1,4,7] requires X's board 1), so the
  // engine falls through to the all-boards-claimed stall path.
  //
  // Expected: stall event with winner 'O'; state.winner === 'O'.

  const state = createGame('classic');

  // Pre-claim: O → {0,2,3,4}; X → {1,5,6,8}.
  for (const b of [0, 2, 3, 4]) state.boards[b].owner = 'O';
  for (const b of [1, 5, 6, 8]) state.boards[b].owner = 'X';

  // Set up board 7 so O can win it in one move: O has cells 0 and 1,
  // cell 2 is empty (top row [0,1,2] is the win line).
  state.boards[7].cells[0] = 'O';
  state.boards[7].cells[1] = 'O';
  state.boards[7].order.O = [0, 1];

  // O plays on board 7 (free choice).
  state.current = 'O';
  state.forced = null;

  const { state: newState, events } = applyMove(state, { board: 7, cell: 2 });

  // Board 7 must now be owned by O.
  assert.equal(newState.boards[7].owner, 'O', 'O must claim board 7');

  // All 9 boards are now claimed.
  const allClaimed = newState.boards.every((b) => b.owner !== null);
  assert.ok(allClaimed, 'all 9 boards must be claimed');

  // O has 5 boards, X has 4.
  const xCount = newState.boards.filter((b) => b.owner === 'X').length;
  const oCount = newState.boards.filter((b) => b.owner === 'O').length;
  assert.equal(xCount, 4, 'X must own 4 boards');
  assert.equal(oCount, 5, 'O must own 5 boards');

  // The game winner must be O.
  assert.equal(newState.winner, 'O', 'winner must be O (more claimed boards)');

  // A stall event must have been emitted with winner: 'O'.
  const stallEvent = events.find((e) => e.type === 'stall');
  assert.ok(stallEvent, "a 'stall' event must be emitted");
  assert.equal(stallEvent.winner, 'O', "stall event winner must be 'O'");
});

// ─── Stall cap after 60 moves — Requirement 2.10 ─────────────────────────────

test('stall cap triggers after 60 moves: player with more boards wins', () => {
  // Validates: Requirements 2.10
  //
  // Construct a state at 59 moves where:
  //   - X owns boards 0 and 1 (2 boards)
  //   - O owns board 2        (1 board)
  //   - No macro winner yet
  //   - There is a legal move on an unclaimed board (board 3, cell 0 is empty)
  //
  // Applying one more move brings moves to 60 → stall cap fires.
  // X leads 2–1 so X must win, and a 'stall' event must be emitted.

  const base = createGame('classic');

  const state = {
    ...base,
    boards: base.boards.map((b, i) => {
      // Board 0: claimed by X
      if (i === 0) return { cells: ['X','X','X','O','O',null,null,null,null], order: { X: [0,1,2], O: [3,4] }, owner: 'X' };
      // Board 1: claimed by X
      if (i === 1) return { cells: ['X','X','X','O','O',null,null,null,null], order: { X: [0,1,2], O: [3,4] }, owner: 'X' };
      // Board 2: claimed by O
      if (i === 2) return { cells: ['O','O','O','X','X',null,null,null,null], order: { X: [3,4], O: [0,1,2] }, owner: 'O' };
      // Board 3: unclaimed, cell 0 is empty — the legal move target
      if (i === 3) return { cells: [null,'X','O','O','X',null,null,null,null], order: { X: [1,4], O: [2,3] }, owner: null };
      // Boards 4–8: unclaimed but all cells filled with alternating marks
      // (not needed for the stall cap logic; leave as empty unclaimed boards)
      return { cells: b.cells.slice(), order: { X: [], O: [] }, owner: null };
    }),
    current: 'X',
    forced: null,   // free choice — X can play board 3
    moves: 59,
    winner: null,
    overtime: false,
  };

  // The 60th move: X plays board 3, cell 0.
  const { state: finalState, events } = applyMove(state, { board: 3, cell: 0 });

  // 1. moves must now equal 60.
  assert.equal(finalState.moves, 60, 'move count must reach 60');

  // 2. Winner must be X (2 boards > 1 board).
  assert.equal(finalState.winner, 'X', 'X should win the stall cap with more claimed boards');

  // 3. A 'stall' event must have been emitted.
  const stallEvent = events.find((e) => e.type === 'stall');
  assert.ok(stallEvent, "a 'stall' event must be emitted when the stall cap triggers");
  assert.equal(stallEvent.winner, 'X', "stall event winner must be 'X'");
});

// ─── Classic-mode macro win patterns — Requirement 2.7 ────────────────────────

/**
 * Helper: build a state where:
 *   - `preOwnedBoards` are already owned by X (cells frozen, owner set)
 *   - `targetBoard` has X marks at `existingCells` and one empty `winCell`
 *     that, when played, completes a win line and claims the board
 *   - X is current player, forced is null (free choice)
 *
 * The win line used on the target board is cells [0, 1, 2] (top row), so
 * callers pass existingCells=[0,1] and winCell=2 (or any other three cells
 * that form a WIN_LINE).
 */
function buildPreClaimState(preOwnedBoards, targetBoard, existingCells, winCell) {
  const base = createGame('classic');
  const boards = base.boards.map((b, i) => {
    if (preOwnedBoards.includes(i)) {
      // Mark the board as claimed by X. Cells content doesn't matter for
      // macro-win evaluation; only owner is checked.
      return { cells: b.cells.slice(), order: { X: b.order.X.slice(), O: b.order.O.slice() }, owner: 'X' };
    }
    if (i === targetBoard) {
      const cells = b.cells.slice();
      existingCells.forEach((c) => { cells[c] = 'X'; });
      return { cells, order: { X: existingCells.slice(), O: [] }, owner: null };
    }
    return { cells: b.cells.slice(), order: { X: b.order.X.slice(), O: b.order.O.slice() }, owner: null };
  });
  return { ...base, boards, current: 'X', forced: null };
}

test('Classic mode: row win — X claims boards 0, 1, 2 (top row)', () => {
  // Validates: Requirement 2.7
  //
  // Pre-condition: X already owns boards 0 and 1.
  // X claims board 2 by completing the top row [0,1,2] on that mini-board.
  // Expected: state.winner === 'X' (macro WIN_LINE [0,1,2]).

  const state = buildPreClaimState([0, 1], 2, [0, 1], 2);

  const { state: newState, events } = applyMove(state, { board: 2, cell: 2 });

  assert.equal(newState.boards[2].owner, 'X', 'board 2 must be claimed by X');
  assert.equal(newState.winner, 'X', 'X must win via top-row macro line [0,1,2]');

  const macroWinEvent = events.find((e) => e.type === 'macroWin');
  assert.ok(macroWinEvent, 'a macroWin event must be emitted');
  assert.equal(macroWinEvent.player, 'X');
  assert.deepEqual(
    macroWinEvent.winLine.slice().sort((a, b) => a - b),
    [0, 1, 2],
    'win line must be the top row [0,1,2]',
  );
});

test('Classic mode: column win — X claims boards 0, 3, 6 (left column)', () => {
  // Validates: Requirement 2.7
  //
  // Pre-condition: X already owns boards 0 and 3.
  // X claims board 6 by completing the top row [0,1,2] on that mini-board.
  // Expected: state.winner === 'X' (macro WIN_LINE [0,3,6]).

  const state = buildPreClaimState([0, 3], 6, [0, 1], 2);

  const { state: newState, events } = applyMove(state, { board: 6, cell: 2 });

  assert.equal(newState.boards[6].owner, 'X', 'board 6 must be claimed by X');
  assert.equal(newState.winner, 'X', 'X must win via left-column macro line [0,3,6]');

  const macroWinEvent = events.find((e) => e.type === 'macroWin');
  assert.ok(macroWinEvent, 'a macroWin event must be emitted');
  assert.equal(macroWinEvent.player, 'X');
  assert.deepEqual(
    macroWinEvent.winLine.slice().sort((a, b) => a - b),
    [0, 3, 6],
    'win line must be the left column [0,3,6]',
  );
});

test('Classic mode: diagonal win — X claims boards 0, 4, 8 (main diagonal)', () => {
  // Validates: Requirement 2.7
  //
  // Pre-condition: X already owns boards 0 and 4.
  // X claims board 8 by completing the top row [0,1,2] on that mini-board.
  // Expected: state.winner === 'X' (macro WIN_LINE [0,4,8]).

  const state = buildPreClaimState([0, 4], 8, [0, 1], 2);

  const { state: newState, events } = applyMove(state, { board: 8, cell: 2 });

  assert.equal(newState.boards[8].owner, 'X', 'board 8 must be claimed by X');
  assert.equal(newState.winner, 'X', 'X must win via main-diagonal macro line [0,4,8]');

  const macroWinEvent = events.find((e) => e.type === 'macroWin');
  assert.ok(macroWinEvent, 'a macroWin event must be emitted');
  assert.equal(macroWinEvent.player, 'X');
  assert.deepEqual(
    macroWinEvent.winLine.slice().sort((a, b) => a - b),
    [0, 4, 8],
    'win line must be the main diagonal [0,4,8]',
  );
});

test('Classic mode: owning 3 non-aligned boards does NOT trigger a win', () => {
  // Validates: Requirement 2.7 (negative case)
  //
  // X owns boards 0, 1, 4 — no row/column/diagonal contains all three.
  // X claims a 4th board (board 5) which still forms no macro line for boards
  // {0,1,5} or {0,4,5} or {1,4,5}.
  // Expected: state.winner === null after the claim.
  //
  // Pre-condition: X already owns boards 0, 1, 4.
  // X claims board 5 by completing a win line on that mini-board.

  const state = buildPreClaimState([0, 1, 4], 5, [0, 1], 2);

  const { state: newState } = applyMove(state, { board: 5, cell: 2 });

  assert.equal(newState.boards[5].owner, 'X', 'board 5 must be claimed by X');
  // X now owns 0,1,4,5. The only macro WIN_LINE covered would be [0,1,2] but
  // board 2 is not owned. No other classic line is complete.
  assert.equal(
    newState.winner,
    null,
    'X owning non-aligned boards 0,1,4,5 must not trigger a Classic-mode win',
  );
});

// ─── Quick-mode macro win — Requirement 2.8 ──────────────────────────────────

test('Quick mode: owning 2 boards does not yet trigger a win', () => {
  // Validates: Requirements 2.8
  //
  // Pre-claim boards 0 and 2 for X, then apply a single move on an unclaimed
  // board (not board 5). The game must NOT be over — winner stays null.

  let state = createGame('quick');

  // Pre-set boards 0 and 2 as owned by X.
  state = {
    ...state,
    boards: state.boards.map((b, i) => ({
      cells: b.cells.slice(),
      order: { X: b.order.X.slice(), O: b.order.O.slice() },
      owner: i === 0 || i === 2 ? 'X' : b.owner,
    })),
    // No forced board — X has free choice.
    forced: null,
    current: 'X',
  };

  // X plays on board 4 (not board 5), claiming nothing.
  const { state: after } = applyMove(state, { board: 4, cell: 0 });

  assert.equal(after.winner, null, 'winner must be null when X owns only 2 boards in Quick mode');
});

// ─── undo restores state — Requirement 2.12 ──────────────────────────────────

test('undo(state, 1): restored state matches pre-move state', () => {
  // Validates: Requirements 2.12
  //
  // Apply one move from the initial state, then undo it.
  // The restored state must have the same current player, forced board,
  // move count, and board cells as the state captured before the move.

  const initial = createGame('classic');

  // Snapshot the fields we care about before the move is applied.
  const preCurrent = initial.current;
  const preForced  = initial.forced;
  const preMoves   = initial.moves;
  const preBoard4Cells = JSON.stringify(initial.boards[4].cells);

  // Apply a single move: X plays board 4, cell 0.
  const { state: afterOne } = applyMove(initial, { board: 4, cell: 0 });

  // Undo that one move.
  const restored = undo(afterOne, 1);

  assert.equal(restored.current, preCurrent,
    'current player must be restored to the pre-move value');
  assert.equal(restored.forced, preForced,
    'forced board must be restored to the pre-move value');
  assert.equal(restored.moves, preMoves,
    'move count must be restored to the pre-move value');
  assert.equal(JSON.stringify(restored.boards[4].cells), preBoard4Cells,
    'board 4 cells must be restored to the pre-move layout');
});

test('undo(state, 2): restored state matches initial; moveLog unchanged, history empty', () => {
  // Validates: Requirements 2.12
  //
  // Apply two moves from the initial state, then undo both.
  // The restored state must equal the initial state on all scalar fields and
  // board cells.  Additionally:
  //   - moveLog must still contain both recorded moves (permanent record).
  //   - history must have 0 entries (fully unwound).

  const initial = createGame('classic');

  // Move 1: X → board 4, cell 0  (forced becomes 0 for O)
  const { state: afterOne } = applyMove(initial, { board: 4, cell: 0 });
  // Move 2: O → board 0, cell 4  (forced becomes 4 for X)
  const { state: afterTwo } = applyMove(afterOne, { board: 0, cell: 4 });

  // The moveLog must have recorded both moves before undo.
  assert.equal(afterTwo.moveLog.length, 2, 'moveLog must hold 2 entries before undo');

  // Undo both moves in one call.
  const restored = undo(afterTwo, 2);

  // ── Scalar fields match initial ────────────────────────────────────────────
  assert.equal(restored.current, initial.current,
    'current player must be restored to initial');
  assert.equal(restored.forced, initial.forced,
    'forced must be restored to initial (null)');
  assert.equal(restored.moves, initial.moves,
    'move count must be restored to 0');

  // ── All board cells match initial ──────────────────────────────────────────
  for (let b = 0; b < 9; b++) {
    assert.equal(
      JSON.stringify(restored.boards[b].cells),
      JSON.stringify(initial.boards[b].cells),
      `board ${b} cells must match initial after two-ply undo`,
    );
  }

  // ── moveLog is unchanged — permanent record ────────────────────────────────
  assert.equal(restored.moveLog.length, 2,
    'moveLog must still have 2 entries after undo (never pruned)');
  assert.deepEqual(restored.moveLog[0], { board: 4, cell: 0 },
    'moveLog[0] must be the first recorded move');
  assert.deepEqual(restored.moveLog[1], { board: 0, cell: 4 },
    'moveLog[1] must be the second recorded move');

  // ── history is fully unwound ───────────────────────────────────────────────
  assert.equal(restored.history.length, 0,
    'history must have 0 entries after undoing all moves');
});

// ─── No mini-board can ever be fully filled — Requirement 2.13 ───────────────

test('no mini-board is ever fully filled: occupied cells ≤ 6 across 20+ X plays on board 0', () => {
  // Validates: Requirements 2.13
  //
  // The vanishing rule caps each player at 3 marks per board, so the theoretical
  // maximum occupancy of any mini-board is 3 (X) + 3 (O) = 6 cells.  A
  // fully-filled 9-cell board is impossible.
  //
  // Strategy: keep X returning to board 0 for 20+ moves while never allowing
  // board 0 to be claimed.  X cycles through exactly three cells — 3, 5, 7 —
  // which share no WIN_LINE, so X can never win board 0 regardless of how many
  // times those cells are played.  Each play causes the previous oldest mark to
  // vanish once the queue exceeds 3, keeping the board alive indefinitely.
  //
  // Routing: X plays board 0 at cell C → O is forced to board C.
  //   round 0: X cell 3 → O forced to board 3, O plays cell 0 → X forced to board 0
  //   round 1: X cell 5 → O forced to board 5, O plays cell 0 → X forced to board 0
  //   round 2: X cell 7 → O forced to board 7, O plays cell 0 → X forced to board 0
  //   round 3: repeat from cell 3 …
  //
  // After every X move on board 0 we assert:
  //   board0.cells.filter(c => c !== null).length <= 6

  // X cycles through cells 3 → 5 → 7 → 3 → … (no WIN_LINE spans all three)
  const xCycle = [3, 5, 7];

  let state = createGame('classic');

  let xMovesOnBoard0 = 0;

  for (let round = 0; round < 25; round++) {
    // ── X plays board 0 at the cycled cell ─────────────────────────────────
    const xCell = xCycle[round % xCycle.length];

    // Sanity: forced must allow board 0 (it always should by construction).
    assert.ok(
      state.forced === null || state.forced === 0,
      `Round ${round}: expected forced===null or forced===0, got ${state.forced}`,
    );
    assert.equal(state.current, 'X', `Round ${round}: expected X's turn`);

    ({ state } = applyMove(state, { board: 0, cell: xCell }));
    xMovesOnBoard0++;

    // ── Core invariant: board 0 must never have more than 6 occupied cells ─
    const occupied = state.boards[0].cells.filter((c) => c !== null).length;
    assert.ok(
      occupied <= 6,
      `After X move #${xMovesOnBoard0}: board 0 has ${occupied} occupied cells — must be ≤ 6`,
    );

    // ── O plays cell 0 on the forced board, routing X back to board 0 ──────
    // X just played board 0 cell xCell → O is forced to board xCell (3, 5, or 7).
    // O plays cell 0 on that board → X will be forced to board 0 next turn.
    assert.equal(state.forced, xCell, `O should be forced to board ${xCell}`);
    assert.equal(state.current, 'O', 'should be O\'s turn');

    ({ state } = applyMove(state, { board: xCell, cell: 0 }));

    // After O's move X must be forced back to board 0.
    assert.equal(state.forced, 0, `X should be forced back to board 0 after O plays cell 0`);
    assert.equal(state.current, 'X', 'should be X\'s turn');
  }

  assert.ok(
    xMovesOnBoard0 >= 20,
    `Expected at least 20 X moves on board 0 but only played ${xMovesOnBoard0}`,
  );
});

test('Quick mode: claiming a 3rd board triggers macroWin regardless of alignment', () => {
  // Validates: Requirements 2.8
  //
  // Boards 0, 2, 5 are deliberately non-aligned (they share no WIN_LINE row,
  // column, or diagonal). In Quick mode owning any 3 boards is sufficient.
  //
  // Setup:
  //   - boards[0].owner = 'X'   (pre-set)
  //   - boards[2].owner = 'X'   (pre-set)
  //   - board 5 has X marks at cells 0 and 1; O mark at cell 3 (no win yet)
  //   - X then plays board 5, cell 2  →  top row [0,1,2] claimed for X
  //   - That 3rd claim must set state.winner === 'X' and emit 'macroWin'

  let state = createGame('quick');

  // Pre-claim boards 0 and 2 for X, and seed board 5 with 2 X marks + 1 O mark.
  state = {
    ...state,
    boards: state.boards.map((b, i) => {
      if (i === 0 || i === 2) {
        return { cells: b.cells.slice(), order: { X: [], O: [] }, owner: 'X' };
      }
      if (i === 5) {
        return {
          cells: ['X', 'X', null, 'O', null, null, null, null, null],
          order: { X: [0, 1], O: [3] },
          owner: null,
        };
      }
      return { cells: b.cells.slice(), order: { X: [], O: [] }, owner: null };
    }),
    forced: null, // free choice
    current: 'X',
  };

  // X plays board 5, cell 2 — completes the top row and claims board 5.
  const { state: after, events } = applyMove(state, { board: 5, cell: 2 });

  // 1. Board 5 must be claimed by X.
  assert.equal(after.boards[5].owner, 'X', 'board 5 must be claimed by X');

  // 2. winner must be 'X' (3rd board claimed in Quick mode).
  assert.equal(after.winner, 'X', 'winner must be X after claiming a 3rd board in Quick mode');

  // 3. A 'macroWin' event must have been emitted.
  const macroWinEvent = events.find((e) => e.type === 'macroWin');
  assert.ok(macroWinEvent, "a 'macroWin' event must be emitted");
  assert.equal(macroWinEvent.player, 'X', 'macroWin event player must be X');
});

// ─── Event order, history invariants, frozen boards, overtime guard ──────────

test('event order is strictly place -> [vanish] -> [claim] -> send -> [terminal]', () => {
  const rank = { place: 0, vanish: 1, claim: 2, send: 3, macroWin: 4, stall: 4, overtime: 4 };
  let state = createGame('quick');
  // Seed board 0 so X's 4th move vanishes cell 1 (non-winning) and claims [0, 3, 6].
  state.boards[0] = {
    cells: ['X', 'O', null, 'X', 'X', null, null, null, null],
    order: { X: [4, 0, 3], O: [1] },
    owner: null,
  };
  state.boards[1].owner = 'X';
  state.boards[2].owner = 'X';
  state.forced = 0;

  const { events } = applyMove(state, { board: 0, cell: 6 });
  assert.deepEqual(
    events.map((e) => e.type),
    ['place', 'vanish', 'claim', 'send', 'macroWin'],
  );
  for (let i = 1; i < events.length; i++) {
    assert.ok(rank[events[i].type] > rank[events[i - 1].type]);
  }
});

test('history length equals moves and snapshots contain no nested history/moveLog', () => {
  let state = createGame('classic');
  for (let i = 0; i < 12; i++) {
    const moves = legalMoves(state);
    ({ state } = applyMove(state, moves[i % moves.length]));
    assert.equal(state.history.length, state.moves);
    assert.equal(state.moveLog.length, state.moves);
    const snap = state.history[state.history.length - 1];
    assert.equal('history' in snap, false);
    assert.equal('moveLog' in snap, false);
  }
});

test('claimed boards are frozen and excluded from legalMoves', () => {
  const state = createGame('classic');
  state.boards[4].owner = 'X';
  state.forced = null;
  const moves = legalMoves(state);
  assert.equal(moves.some((m) => m.board === 4), false);

  state.forced = 4;
  assert.deepEqual(legalMoves(state), []);
});

test('overtime does not re-emit overtime event on non-claiming moves', () => {
  const state = createGame('classic');
  state.moves = 60;
  state.overtime = true;
  state.boards[0].owner = 'X';
  state.boards[1].owner = 'O';
  state.forced = 2;

  const { state: after, events } = applyMove(state, { board: 2, cell: 0 });
  assert.equal(after.winner, null);
  assert.equal(after.overtime, true);
  assert.equal(events.some((e) => e.type === 'overtime'), false);
});

test('previewMove matches applyMove when claiming own board and sending to self', () => {
  const state = createGame('classic');
  state.boards[3] = {
    cells: ['X', 'X', null, null, null, null, null, null, null],
    order: { X: [0, 1], O: [] },
    owner: null,
  };
  state.forced = 3;
  // Move (board 3, cell 2) doesn't send to self; test (board 2, cell 2) instead.
  state.boards[2] = {
    cells: ['X', 'X', null, null, null, null, null, null, null],
    order: { X: [0, 1], O: [] },
    owner: null,
  };
  state.forced = 2;
  const preview = previewMove(state, { board: 2, cell: 2 });
  const { state: after } = applyMove(state, { board: 2, cell: 2 });
  assert.equal(preview.claims, true);
  assert.equal(preview.nextForced, after.forced);
  assert.equal(preview.nextForced, null);
});

test('property invariants hold over 100 seeded random games (classic & quick)', () => {
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const order = { place: 0, vanish: 1, claim: 2, send: 3, macroWin: 4, stall: 4, overtime: 4 };

  for (let g = 0; g < 100; g++) {
    let state = createGame(g % 2 === 0 ? 'classic' : 'quick');
    const prevOwners = Array(9).fill(null);
    while (state.winner === null) {
      const moves = legalMoves(state);
      assert.ok(moves.length > 0);
      const move = moves[Math.floor(rand() * moves.length)];
      const { state: next, events } = applyMove(state, move);
      state = next;

      // Event order invariant
      for (let i = 1; i < events.length; i++) {
        assert.ok(order[events[i].type] > order[events[i - 1].type]);
      }
      // Queue length <= 3 & occupied cells <= 6 & claim immutability
      for (let b = 0; b < 9; b++) {
        const bd = state.boards[b];
        assert.ok(bd.order.X.length <= 3);
        assert.ok(bd.order.O.length <= 3);
        assert.ok(bd.cells.filter((c) => c !== null).length <= 6);
        if (prevOwners[b] !== null) assert.equal(bd.owner, prevOwners[b]);
        prevOwners[b] = bd.owner;
      }
      // History length invariant
      assert.equal(state.history.length, state.moves);
      assert.equal(state.moveLog.length, state.moves);
    }
    assert.deepEqual(legalMoves(state), []);
  }
});

test('ai-eval evaluate increases when player claims an extra board and orderMoves puts wins first', () => {
  const base = createGame('classic');
  const better = createGame('classic');
  better.boards[4].owner = 'X';
  assert.ok(evaluate(better, 'X') > evaluate(base, 'X'));

  const s = createGame('classic');
  s.boards[0] = {
    cells: ['X', 'X', null, 'O', 'O', null, null, null, null],
    order: { X: [0, 1], O: [3, 4] },
    owner: null,
  };
  s.forced = 0;
  const ordered = orderMoves(s, legalMoves(s));
  assert.deepEqual(ordered[0], { board: 0, cell: 2 }); // win first
  assert.deepEqual(ordered[1], { board: 0, cell: 5 }); // block second
});

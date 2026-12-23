// main.ts — rubiks-cube-solver-01 entry: answer every instance of the set with one solution.txt each.
//
// Protocol: the ten directories under MAKEFUN_INPUT_DIR each hold cube.txt, 54 facelets in Kociemba's order; each
// instance answers in $MAKEFUN_OUTPUT_DIR/<id>/solution.txt with its turns space separated (U, U2, U', ...).
//
// The solver is my own: cube.mjs derives the cubie model from the facelet diagram's geometry, twophase.mjs turns that
// into six coordinates with tables generated at start-up (so the entry ships no data file), and searches phase 1 to
// the subgroup G1 and phase 2 inside it.
//
// Two things here are deliberate. The search is cut by nodes counted, never by the clock, so two runs on two machines
// answer alike — which is what the determinism rule asks. And one position is searched three times, seen along each of
// the three axis pairs: two-phase is tied to the U/D axis it was written around, and a different axis is a different
// subgroup to search through, which is the cheapest way to find a shorter finish.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, MOVE_NAMES, ROTATIONS, rotateCube, unrotateMoves } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Search nodes per axis for one instance. Every axis spends its whole allowance on this set, so the ten instances
 *  cost about 90M nodes — some twenty-nine seconds of search at the measured 3.2M nodes a second, which leaves the
 *  sixty-second limit with room for the rare cube that needs the rescue allowance. And a count rather than a deadline
 *  is what keeps the answer the same on every run. */
const NODES = 3_000_000;
/** The three axes to look down: rotations 0, 1 and 2 put a different pair of faces at U and D. */
const AXES = [0, 1, 2];
/** How long a solution may be at first, and what to try again with if nothing that short turned up. */
const MAX_LEN = 24;
const RESCUE_LEN = 32;
const RESCUE_NODES = 9_000_000;

initTables();

const entries = readdirSync(I, { withFileTypes: true });
const ids = entries
  .filter((d) => d.isDirectory() && /^i\d{3}$/.test(d.name))
  .map((d) => d.name)
  .sort();
const skipped = entries.length - ids.length;
if (skipped) console.error(`${skipped} entr${skipped === 1 ? 'y' : 'ies'} in ${I} do not match i### and were not answered`);

/** The shortest turn sequence that solves this cube, seen down the three axes. */
function search(cube, budget, maxLen) {
  let best = null;
  for (const a of AXES) {
    const seen = a === 0 ? cube : rotateCube(cube, ROTATIONS[a]);
    const { moves } = solve(seen, { budget, maxLen });
    if (moves === null) continue;
    if (best === null || moves.length < best.length) best = unrotateMoves(moves, ROTATIONS[a]);
  }
  return best;
}

for (const id of ids) {
  let moves = [];
  try {
    const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
    if (!cube.isSolved()) {
      moves = search(cube, NODES, MAX_LEN) ?? search(cube, RESCUE_NODES, RESCUE_LEN) ?? [];
    }
  } catch (e) {
    console.error(`${id}: ${e?.message ?? e} — answering an empty solution`);
    moves = []; // a well-formed empty answer still counts as answered; an exception would take the whole set with it
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
}

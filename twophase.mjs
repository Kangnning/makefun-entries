// twophase.mjs — my two-phase (Kociemba) solver.
//
// The cube is described by six coordinates. None of them carries a hand-written table: `buildCoord` walks a
// projection of the cubie model in cube.mjs out from the solved state, breadth first, and numbers what it meets
// 0, 1, 2, ... , so
//
//   * index 0 is always the goal, which anchors a pruning table's own BFS,
//   * how many values the walk finds is a check on the coordinate (495 slice sets, 40320 corner permutations, ...),
//   * the guard on the G1 coordinates is a check on the group theory: it fails if a phase-2 turn ever moves a slice
//     edge out of the slice.
//
// A table built this way is only sound if a turn's effect depends on the coordinate alone, not on the rest of the
// cube; test.mjs checks that by replaying random states through the model, and then by replaying whole solutions.
//
// Coordinates (values, and the turns its table holds):
//   flip   the 12 edge orientations                2048   18
//   twist  the 8 corner orientations               2187   18
//   slice  which four slots hold the slice edges    495   18
//   cp8    the corner permutation                 40320   18
//   u5     edges 0..5 among slots 0..7            20160   10 (phase 2 only)
//   sOrd   the order of the slice edges in 8..11    24    10 (phase 2 only)
//
// Phase 1 searches to G1 = {flip = 0, twist = 0, slice home}, the states the turns U, U2, U', D, D2, D', R2, F2, L2
// and B2 can finish from, pruned by BFS distances over (flip, slice), (twist, slice) and (flip, twist). Phase 2
// searches inside G1, pruned over (cp8, sOrd) and (u5, sOrd). A projection's distance never exceeds the real one, so
// both bounds hold. The driver deepens phase 1 and shortens phase 2 until its node budget is spent and answers with
// the shortest sequence it saw.

import { TURNS } from './cube.mjs';

const COLS = 18;
const N_SLICE = 495, N_FLIP = 2048, N_TWIST = 2187, N_CP8 = 40320, N_U5 = 20160, N_SORD = 24;
const identity = (n) => Uint8Array.from({ length: n }, (_, i) => i);
const zeros = (n) => new Uint8Array(n);

/** U U2 U' R2 F2 D D2 D' L2 B2 — the turns that stay in G1. */
export const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(COLS);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** The turns worth trying after one of face `last` (6 = none yet): never the same face twice running, and a pair of
 *  opposite faces only in the order U before D, R before L, F before B — those commute, so a shortest solution obeys it. */
function nextMoves(last, pool) {
  const out = [];
  for (const m of pool) {
    const face = (m / 3) | 0;
    if (last !== 6 && (face === last || face === last - 3)) continue;
    out.push(m);
  }
  return Int8Array.from(out);
}
const ALL18 = Array.from({ length: COLS }, (_, m) => m);
const NEXT1 = Array.from({ length: 7 }, (_, last) => nextMoves(last, ALL18));
const NEXT2 = Array.from({ length: 7 }, (_, last) => nextMoves(last, MOVES2));

// ---------------------------------------------------------------- the keys
//
// A key packs what a coordinate sees out of a state into an exact integer. `p` is the slot -> cubie permutation and
// `o` the slot -> orientation.

const keyFlip = (p, o) => {
  let k = 0;
  for (let i = 11; i >= 0; i--) k = 2 * k + o[i];
  return k;
};
const keyTwist = (p, o) => {
  let k = 0;
  for (let i = 7; i >= 0; i--) k = 3 * k + o[i];
  return k;
};
/** the four slots holding edges 8..11, ascending, as digits base 12 */
const keySlice = (p) => {
  let k = 0, n = 0;
  for (let s = 0; s < 12; s++) if (p[s] >= 8) { k += s * POW12[n]; n++; }
  return k;
};
const POW12 = [1, 12, 144, 1728];
const keyCp8 = (p) => {
  let k = 0;
  for (let i = 7; i >= 0; i--) k = 8 * k + p[i];
  return k;
};
/** edges 0..5 in the eight U/D slots, a slot holding 6 or 7 as the digit 0; read only on a G1 state. */
const keyU5 = (p) => {
  let k = 0;
  for (let i = 7; i >= 0; i--) k = 9 * k + (p[i] <= 5 ? p[i] + 1 : 0);
  return k;
};
/** the four slice edges in slots 8..11 by relative order; read only on a G1 state. */
const keySOrd = (p) => {
  let k = 0;
  for (let i = 3; i >= 0; i--) k = 4 * k + (p[8 + i] - 8);
  return k;
};

const inG1Edges = (p) => {
  for (let i = 8; i < 12; i++) if (p[i] < 8) return false;
  return true;
};

/**
 * Walk one coordinate's projection from the solved state. `kind` chooses corners or edges, `moves` the turns to step
 * by, `guard` what every state reached must satisfy. Returns { at: key -> index, table: index*18 + move -> index,
 * states: the representative permutations, for callers that want to relate two coordinates }.
 */
function buildCoord({ kind, size, key, moves, guard }) {
  const n = kind === 'c' ? 8 : 12;
  const mod = kind === 'c' ? 3 : 2;
  const MP = [], MO = [];
  for (let m = 0; m < COLS; m++) {
    const t = TURNS[m];
    MP.push(kind === 'c' ? t.cp : t.ep);
    MO.push(kind === 'c' ? t.co : t.eo);
  }
  const at = new Map();
  // half words: every coordinate index fits, and halving the tables' footprint is most of the search's speed
  const table = new Uint16Array(size * COLS).fill(65535);
  const ps = [identity(n)], os = [zeros(n)];
  at.set(key(ps[0], os[0]), 0);
  const p2 = new Uint8Array(n), o2 = new Uint8Array(n);
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], o = os[i];
    for (let x = 0; x < moves.length; x++) {
      const m = moves[x];
      const PM = MP[m], OM = MO[m];
      for (let t = 0; t < n; t++) {
        const from = PM[t];
        p2[t] = p[from];
        o2[t] = (o[from] + OM[t]) % mod;
      }
      if (guard !== undefined && !guard(p2)) throw new Error('a coordinate left its space while building');
      const k = key(p2, o2);
      let j = at.get(k);
      if (j === undefined) {
        j = ps.length;
        if (j >= size) throw new Error('coordinate overflow');
        at.set(k, j);
        ps.push(Uint8Array.from(p2));
        os.push(Uint8Array.from(o2));
      }
      table[i * COLS + m] = j;
    }
  }
  if (ps.length !== size) throw new Error(`coordinate reached ${ps.length} of ${size} values`);
  return { at, table, ps, os };
}

/** BFS over the product of two coordinates: the fewest turns that set both right in their own projections. */
function buildPrune(sizeA, tableA, sizeB, tableB, moves) {
  const n = sizeA * sizeB;
  const dist = new Uint8Array(n).fill(255);
  const queue = new Int32Array(n);
  let head = 0, tail = 1;
  dist[0] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = dist[i] + 1;
    const a = (i / sizeB) | 0;
    const ao = a * COLS, bo = (i - a * sizeB) * COLS;
    for (let x = 0; x < moves.length; x++) {
      const m = moves[x];
      const j = tableA[ao + m] * sizeB + tableB[bo + m];
      if (dist[j] === 255) {
        dist[j] = d;
        queue[tail++] = j;
      }
    }
  }
  return { dist, seen: tail, total: n };
}

const T = {};

/** Build every table once. `now` is a clock the caller may pass for reporting; the solver never reads one itself. */
export function initTables(now = null) {
  if (T.ready) return T.report;
  const marks = [];
  const step = (name) => { if (now !== null) marks.push([name, now()]); };
  step('start');
  T.flip = buildCoord({ kind: 'e', size: N_FLIP, key: keyFlip, moves: ALL18 });
  T.twist = buildCoord({ kind: 'c', size: N_TWIST, key: keyTwist, moves: ALL18 });
  T.slice = buildCoord({ kind: 'e', size: N_SLICE, key: keySlice, moves: ALL18 });
  step('phase-1 coords');
  T.cp8 = buildCoord({ kind: 'c', size: N_CP8, key: keyCp8, moves: ALL18 });
  const g1 = { kind: 'e', moves: MOVES2, guard: inG1Edges };
  T.u5 = buildCoord({ ...g1, size: N_U5, key: keyU5 });
  T.sOrd = buildCoord({ ...g1, size: N_SORD, key: keySOrd });
  step('phase-2 coords');
  T.pFlip = buildPrune(N_FLIP, T.flip.table, N_SLICE, T.slice.table, ALL18);
  step('prune flip+slice');
  T.pTwist = buildPrune(N_TWIST, T.twist.table, N_SLICE, T.slice.table, ALL18);
  step('prune twist+slice');
  T.pFlipTwist = buildPrune(N_TWIST, T.twist.table, N_FLIP, T.flip.table, ALL18);
  step('prune flip+twist');
  T.pCpSlice = buildPrune(N_CP8, T.cp8.table, N_SORD, T.sOrd.table, MOVES2);
  step('prune cp8+sOrd');
  T.pU5Slice = buildPrune(N_U5, T.u5.table, N_SORD, T.sOrd.table, MOVES2);
  step('prune u5+sOrd');
  // offsets, so the hot loop pays a look-up instead of a multiply
  T.offSOrdC = Uint32Array.from({ length: N_CP8 }, (_, i) => i * N_SORD);
  T.offSOrdU = Uint32Array.from({ length: N_U5 }, (_, i) => i * N_SORD);
  // The same offsets folded into the move tables themselves: a child's row in a pruning table is then one read.
  const bake = (table, size, times) => {
    const out = new Int32Array(size * COLS);
    for (let i = 0; i < size; i++) {
      for (let m = 0; m < COLS; m++) out[i * COLS + m] = table[i * COLS + m] * times;
    }
    return out;
  };
  T.flipToSliceRow = bake(T.flip.table, N_FLIP, N_SLICE);
  T.twistToSliceRow = bake(T.twist.table, N_TWIST, N_SLICE);
  T.twistToFlipRow = bake(T.twist.table, N_TWIST, N_FLIP);
  T.coverage = {
    flipSlice: [T.pFlip.seen, T.pFlip.total],
    twistSlice: [T.pTwist.seen, T.pTwist.total],
    flipTwist: [T.pFlipTwist.seen, T.pFlipTwist.total],
    cpSlice: [T.pCpSlice.seen, T.pCpSlice.total],
    u5Slice: [T.pU5Slice.seen, T.pU5Slice.total],
  };
  T.ready = true;
  T.report = { marks };
  return T.report;
}

/** Where a cube sits in the phase-1 coordinates and in cp8. */
export function coordsOf(cube) {
  return {
    flip: T.flip.at.get(keyFlip(cube.ep, cube.eo)),
    twist: T.twist.at.get(keyTwist(cube.cp, cube.co)),
    slice: T.slice.at.get(keySlice(cube.ep)),
    cp8: T.cp8.at.get(keyCp8(cube.cp)),
  };
}

/** The phase-2 coordinates of a G1 cube, from its edge permutation. */
export function phase2Coords(ep) {
  return { u5: T.u5.at.get(keyU5(ep)), sOrd: T.sOrd.at.get(keySOrd(ep)) };
}

// ---------------------------------------------------------------- the search

/** Node counts of the last solve, for the tests to report with. The solver keeps them in locals, not here. */
export const STATS = { p1: 0, p2: 0, leaves: 0 };

/**
 * Search one cube for the shortest solution within `maxLen`, spending at most `budget` nodes. Nodes, never the
 * clock: the answer of a run is a function of the position alone. { moves, nodes, completed } with moves null when
 * none was found inside the bound, and completed telling whether the bound was searched out rather than cut off.
 */
export function solve(cube, { budget = 3e6, maxLen = 24 } = {}) {
  if (!T.ready) initTables();
  const c0 = coordsOf(cube);
  const FLIP = T.flip.table, TW = T.twist.table, SL = T.slice.table, CP = T.cp8.table;
  const OPT = { useFlipTwist: true, cpInPhase1: true };
  const U5 = T.u5.table, SO = T.sOrd.table;
  const PF = T.pFlip.dist, PT = T.pTwist.dist, PFT = T.pFlipTwist.dist;
  const PC = T.pCpSlice.dist, PU = T.pU5Slice.dist;
  const FS = T.flipToSliceRow, TS = T.twistToSliceRow, TF = T.twistToFlipRow;
  const oC = T.offSOrdC, oU = T.offSOrdU;
  const atU5 = T.u5.at, atSO = T.sOrd.at;

  const path = new Int8Array(64);
  let best = null, bestLen = maxLen + 1, spent = 0, stop = false;
  let n1 = 0, n2 = 0, nLeaves = 0;

  const ep0 = Uint8Array.from(cube.ep), epA = new Uint8Array(12), epB = new Uint8Array(12);
  const cp0 = Uint8Array.from(cube.cp), cpA = new Uint8Array(8), cpB = new Uint8Array(8);
  const EP = TURNS.map((t) => t.ep);
  const EPC = TURNS.map((t) => t.cp);

  function phase2(depth, togo, cp8, u5, so, last) {
    if (++spent > budget) { stop = true; return false; }
    n2++;
    if (togo === 0) return cp8 === 0 && u5 === 0 && so === 0;
    const next = NEXT2[last];
    const co = cp8 * COLS, uo = u5 * COLS, oo = so * COLS;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const ncp = CP[co + m], nu5 = U5[uo + m], nso = SO[oo + m];
      const a = PC[oC[ncp] + nso], b = PU[oU[nu5] + nso];
      if ((a > b ? a : b) > togo - 1) continue;
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, ncp, nu5, nso, (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  /** Phase 1 reached G1 after `depth` turns: read the phase-2 coordinates off the path's end and finish there. */
  function fromLeaf(depth, cp8) {
    STATS.leaves++;
    epA.set(ep0);
    cpA.set(cp0);
    for (let i = 0; i < depth; i++) {
      const PE = EP[path[i]], PCn = EPC[path[i]];
      for (let k = 0; k < 12; k++) epB[k] = epA[PE[k]];
      epA.set(epB);
      if (!OPT.cpInPhase1) {
        for (let k = 0; k < 8; k++) cpB[k] = cpA[PCn[k]];
        cpA.set(cpB);
      }
    }
    if (!OPT.cpInPhase1) cp8 = atCp.get(keyCp8(cpA));
    const u5 = atU5.get(keyU5(epA));
    const so = atSO.get(keySOrd(epA));
    if (u5 === undefined || so === undefined || cp8 === undefined) return;
    const last = depth === 0 ? 6 : (path[depth - 1] / 3) | 0;
    const a = PC[oC[cp8] + so], b = PU[oU[u5] + so];
    const lb = a > b ? a : b;
    for (let d = lb; depth + d < bestLen; d++) {
      if (phase2(depth, d, cp8, u5, so, last)) {
        best = Array.from(path.subarray(0, depth + d));
        bestLen = depth + d;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, cp8, last) {
    if (togo === 0) {
      if (depth !== 0 && IN_MOVES2[path[depth - 1]]) return; // that turn belongs to phase 2
      fromLeaf(depth, cp8);
      return;
    }
    if (++spent > budget) { stop = true; return; }
    STATS.p1++;
    const next = NEXT1[last];
    const fo = flip * COLS, to = twist * COLS, so = slice * COLS, co = cp8 * COLS;
    const rest = togo - 1;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const ns = SL[so + m];
      const nf = FLIP[fo + m];
      const a = PF[FS[fo + m] + ns];
      if (a > rest) continue;
      const nt = TW[to + m];
      const b = PT[TS[to + m] + ns];
      if (b > rest || (b > a ? b : a) > rest) continue;
      if (OPT.useFlipTwist && PFT[TF[to + m] + nf] > rest) continue;
      path[depth] = m;
      phase1(depth + 1, rest, nf, nt, ns, OPT.cpInPhase1 ? CP[co + m] : 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  if (c0.flip === undefined || c0.twist === undefined || c0.slice === undefined) {
    throw new Error('the position is not one a cube can be in');
  }
  const at0 = (flip, twist, slice) => {
    const a = PF[flip * N_SLICE + slice], b = PT[twist * N_SLICE + slice], c = PFT[twist * N_FLIP + flip];
    return a > b ? (a > c ? a : c) : (b > c ? b : c);
  };
  const lb0 = at0(c0.flip, c0.twist, c0.slice);
  for (let d = lb0; d < bestLen && !stop; d++) {
    phase1(0, d, c0.flip, c0.twist, c0.slice, c0.cp8, 6);
  }
  return { moves: best, nodes: spent, completed: !stop };
}

/** The coordinates of a state reached by `moves` from `cube`, for the tests. */
export function coordsAfter(cube, moves) {
  const c = cube.clone().apply(moves);
  return { cube: c, ...coordsOf(c), ...phase2Coords(c.ep) };
}

/**
 * Does each coordinate's table turn over the way the model does, on this state? Throws when a table and the cubie
 * model disagree, which is how an ill-defined coordinate shows up.
 */
export function checkTables(cube) {
  const one = (name, key, kind) => {
    const C = T[name];
    const i0 = C.at.get(kind === 'e' ? key(cube.ep, cube.eo) : key(cube.cp, cube.co));
    if (i0 === undefined) throw new Error(`${name}: no index for a state`);
    for (let m = 0; m < COLS; m++) {
      const c = cube.clone().turn(m);
      const j1 = C.table[i0 * COLS + m];
      const j2 = C.at.get(kind === 'e' ? key(c.ep, c.eo) : key(c.cp, c.co));
      if (j2 === undefined && MOVES2.indexOf(m) < 0) continue; // a phase-2 coordinate may leave its space
      if (j1 !== j2) throw new Error(`${name} disagrees with the model on turn ${m}: ${j1} vs ${j2}`);
    }
  };
  one('flip', keyFlip, 'e');
  one('twist', keyTwist, 'c');
  one('slice', keySlice, 'e');
  one('cp8', keyCp8, 'c');
  if (inG1Edges(cube.ep)) {
    const u5 = T.u5.at.get(keyU5(cube.ep));
    const so = T.sOrd.at.get(keySOrd(cube.ep));
    if (u5 === undefined || so === undefined) throw new Error('a G1 state has no phase-2 index');
    for (const m of MOVES2) {
      const c = cube.clone().turn(m);
      if (T.u5.table[u5 * COLS + m] !== T.u5.at.get(keyU5(c.ep))) throw new Error(`u5 disagrees on turn ${m}`);
      if (T.sOrd.table[so * COLS + m] !== T.sOrd.at.get(keySOrd(c.ep))) throw new Error(`sOrd disagrees on turn ${m}`);
    }
  }
  return true;
}

export const SIZES = { N_FLIP, N_TWIST, N_SLICE, N_CP8, N_U5, N_SORD };

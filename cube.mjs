// cube.mjs — my cubie model of the 3x3x3, written from the competition's facelet diagram.
//
// Nothing here is a hand-typed permutation table. Each of the 54 facelets is given a 3D position, every face turn is
// a -90° rotation about that face's outward normal, and the cubie moves the solver runs on are read back out of those
// rotations. So one geometric model fixes the facelet string, the corner/edge slots, and the orientations, and it can
// be checked against itself (assertModel below).
//
// Facelet string: 54 letters, faces in the order U R F D L B, nine each, read row by row as the face is seen from
// outside with U up, F below U's picture and F above D's. Solved = UUUUUUUUURRR...BBB.

// ---------------------------------------------------------------- the lattice

const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vscale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vkey = (p) => p.join(',');

export const FACES = 'URFDLB';

// Outward normal n, and the two in-face directions of the picture: u points along a row (column 1 -> 3), v points
// down a column (row 1 -> 3). Read off the net: the middle band is L F R B seen from outside, U is drawn above F with
// its third row against F's first, D below F with its first row against F's third.
const FRAME = {
  U: [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
  R: [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
  F: [[0, 0, 1], [1, 0, 0], [0, -1, 0]],
  D: [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
  L: [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
  B: [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
};

/** The 3D position of facelet `k` (0..53): its sticker's centre. The normal is scaled by 2 so that the six faces'
 *  lattices stay apart (a corner's three stickers share a vertex), while in-plane offsets stay in -1..1. */
function faceletPos(k) {
  const face = FACES[(k / 9) | 0];
  const [n, u, v] = FRAME[face];
  const col = (k % 3) - 1;
  const row = (((k % 9) / 3) | 0) - 1;
  return vadd(vadd(vscale(n, 2), vscale(u, col)), vscale(v, row));
}

const POS_OF = []; // facelet index -> position
const IDX_OF = new Map(); // position -> facelet index
for (let k = 0; k < 54; k++) {
  POS_OF.push(faceletPos(k));
  IDX_OF.set(vkey(POS_OF[k]), k);
}

/** The facelet of face `f` on the cubie pointing in direction `dir` (a corner's (±1,±1,±1) or an edge's unit pair). */
function faceletAt(f, dir) {
  const [n, u, v] = FRAME[f];
  const p = vadd(vscale(n, 2), vadd(vscale(u, vdot(dir, u)), vscale(v, vdot(dir, v))));
  const k = IDX_OF.get(vkey(p));
  return k === undefined ? -1 : k;
}

const NORMAL = {};
for (let i = 0; i < 6; i++) NORMAL[FACES[i]] = FRAME[FACES[i]][0];

// ---------------------------------------------------------------- the cubies

// A corner's name lists its three colours with the U or D colour first; an edge's with the U or D colour first when it
// has one. Those names *are* the orientation convention: the twist of a corner is the place its U/D colour sits in the
// name's cycle, the flip of an edge whether its first colour is in the first facelet of its slot.
const CORNERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** cubiePos('URF') = (1,1,1) */
function cubiePos(name) {
  let p = [0, 0, 0];
  for (const ch of name) p = vadd(p, NORMAL[ch]);
  return p;
}

/** CORNER_FACELET[i][j]: the facelet of slot i holding the colour CORNERS[i][j] when the cubie is home and twisted 0. */
export const CORNER_FACELET = CORNERS.map((c) => {
  const p = cubiePos(c);
  return [...c].map((ch) => faceletAt(ch, p));
});
export const EDGE_FACELET = EDGES.map((e) => {
  const p = cubiePos(e);
  return [...e].map((ch) => faceletAt(ch, p));
});

/** The solved facelet string, and the sticker each facelet carries there. */
const SOLVED_FACE = POS_OF.map((p) => {
  let best = -1, bd = -1;
  for (let i = 0; i < 6; i++) {
    const d = vdot(p, NORMAL[FACES[i]]);
    if (d > bd) { bd = d; best = i; }
  }
  return FACES[best];
});
export const SOLVED = SOLVED_FACE.join('');

// ---------------------------------------------------------------- the 18 turns

/** The facelet permutation of a clockwise quarter turn of face `f`: perm[k] is where facelet k goes. */
function turnPerm(f) {
  const a = NORMAL[f];
  const perm = new Int8Array(54);
  for (let k = 0; k < 54; k++) {
    const p = POS_OF[k];
    const d = vdot(p, a);
    if (d <= 0) { perm[k] = k; continue; }                        // behind the turned layer, or on the far side
    const q = vadd(vscale(a, d), vscale(vcross(a, p), -1));       // -90° about a: clockwise seen from outside
    const j = IDX_OF.get(vkey(q));
    if (j === undefined) throw new Error('turn leaves the lattice');
    perm[k] = j;
  }
  return perm;
}

const applyPerm = (s, perm) => {
  const out = new Array(54);
  for (let k = 0; k < 54; k++) out[perm[k]] = s[k];
  return out;
};

/** Read a facelet string as cubies, or null when no cube shows it. */
export function faceletsToCubie(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null; // centres are fixed and name the faces
  const cp = new Array(8), co = new Array(8), seenC = new Set();
  for (let i = 0; i < 8; i++) {
    const [a, b, c] = CORNER_FACELET[i];
    const letters = [s[a], s[b], s[c]];
    // twist: how far round the cycle the face's U or D sticker sits
    let t = letters.indexOf('U');
    if (t < 0) t = letters.indexOf('D');
    if (t < 0) return null;
    const rot = letters[t] + letters[(t + 1) % 3] + letters[(t + 2) % 3];
    const j = CORNERS.indexOf(rot);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = t;
  }
  const ep = new Int8Array(12), eo = new Int8Array(12), seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const [a, b] = EDGE_FACELET[i];
    const letters = [s[a], s[b]];
    let j = EDGES.indexOf(letters[0] + letters[1]);
    let o = 0;
    if (j < 0) { j = EDGES.indexOf(letters[1] + letters[0]); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += co[i];
  let flipSum = 0;
  for (let i = 0; i < 12; i++) flipSum += eo[i];
  if (sum % 3 !== 0 || flipSum % 2 !== 0) return null;
  return { cp: Array.from(cp), co: Array.from(co), ep: Array.from(ep), eo: Array.from(eo) };
}

/** Write cubies back as a facelet string. */
export function cubieToFacelets(c) {
  const out = SOLVED_FACE.slice();
  for (let i = 0; i < 8; i++) {
    const col = CORNERS[c.cp[i]];
    for (let j = 0; j < 3; j++) out[CORNER_FACELET[i][(j + c.co[i]) % 3]] = col[j];
  }
  for (let i = 0; i < 12; i++) {
    const col = EDGES[c.ep[i]];
    for (let j = 0; j < 2; j++) out[EDGE_FACELET[i][(j + c.eo[i]) % 2]] = col[j];
  }
  return out.join('');
}

/** The 18 turns (face*3 + power, power 0 a quarter, 1 a half, 2 the other quarter) as cubie maps. */
function buildTurns() {
  const quarter = [];
  for (let i = 0; i < 6; i++) quarter.push(faceletsToCubie(applyPerm(SOLVED, turnPerm(FACES[i])).join('')));
  const out = [];
  for (let i = 0; i < 6; i++) {
    let cur = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [...Array(12).keys()], eo: new Array(12).fill(0) };
    for (let p = 0; p < 3; p++) {
      cur = compose(cur, quarter[i]);
      out.push(cur);
    }
  }
  return out;
}

/** this * m, restricted to the cubies m moves (both are turns of one face, so the pieces agree). */
function compose(a, m) {
  const cp = new Array(8), co = new Array(8);
  for (let to = 0; to < 8; to++) {
    const from = m.cp[to];
    cp[to] = a.cp[from];
    co[to] = (a.co[from] + m.co[to]) % 3;
  }
  const ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 12; to++) {
    const from = m.ep[to];
    ep[to] = a.ep[from];
    eo[to] = (a.eo[from] + m.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

export const TURNS = buildTurns();

// ---------------------------------------------------------------- a cube you can turn

export class Cube {
  constructor(c) {
    this.cp = c ? c.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = c ? c.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = c ? c.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = c ? c.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  static solved() { return new Cube(); }

  static fromFacelets(s) {
    const c = faceletsToCubie(s);
    if (c === null) return null;
    const cube = new Cube(c);
    return cube.toFacelets() === s ? cube : null; // catches the states no turning shows
  }

  clone() { return new Cube(this); }

  /** Turn number m (face*3 + power). */
  turn(m) {
    const t = TURNS[m];
    const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    for (let to = 0; to < 8; to++) {
      const from = t.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + t.co[to]) % 3;
    }
    for (let to = 0; to < 12; to++) {
      const from = t.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + t.eo[to]) % 2;
    }
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
    return this;
  }

  apply(moves) { for (const m of moves) this.turn(m); return this; }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  toFacelets() { return cubieToFacelets(this); }
}

// ---------------------------------------------------------------- names

/** 'U', 'U2', "U'", ... indexed by turn number. */
export const MOVE_NAMES = [...FACES].flatMap((f) => [f, f + '2', f + "'"]);

/** A move string as turn numbers, or null when a token is no move. */
export function parseMoves(text) {
  const out = [];
  for (const tok of String(text).split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// ---------------------------------------------------------------- whole-cube rotations
//
// A rotation is the same cube seen from another direction. On facelets it is a permutation of the 54 places composed
// with a renaming of the six colours, and it changes no solution's length: a sequence that solves the turned cube
// solves the original once every letter is renamed back. Two-phase search is tied to the U/D axis it was built around,
// so looking at one position from a few directions is the cheapest way to try a few different subgroups.

const QUARTER = [
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
];

const matApply = (M, p) => [
  M[0][0] * p[0] + M[0][1] * p[1] + M[0][2] * p[2],
  M[1][0] * p[0] + M[1][1] * p[1] + M[1][2] * p[2],
  M[2][0] * p[0] + M[2][1] * p[1] + M[2][2] * p[2],
];
const matMul = (A, B) => A.map((row) => row.map((_, j) => B.reduce((s, Br, k) => s + row[k] * Br[j], 0)));
const matKey = (M) => M.map((r) => r.join(',')).join(';');

/** All 24 rotations, each as { pos: facelet place -> facelet place, map: face -> face }. */
export const ROTATIONS = (() => {
  const out = [];
  const seen = new Set();
  const queue = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
  seen.add(matKey(queue[0]));
  for (let h = 0; h < queue.length; h++) {
    const M = queue[h];
    const pos = new Int8Array(54);
    for (let k = 0; k < 54; k++) {
      const j = IDX_OF.get(vkey(matApply(M, POS_OF[k])));
      if (j === undefined) throw new Error('a rotation left the facelet lattice');
      pos[k] = j;
    }
    const map = new Int8Array(6);
    for (let i = 0; i < 6; i++) {
      const q = vkey(matApply(M, NORMAL[FACES[i]]));
      map[i] = [0, 1, 2, 3, 4, 5].findIndex((g) => vkey(NORMAL[FACES[g]]) === q);
    }
    out.push({ pos, map });
    for (const G of QUARTER) {
      const N = matMul(G, M);
      const k = matKey(N);
      if (!seen.has(k)) { seen.add(k); queue.push(N); }
    }
  }
  return out;
})();

/** The same cube seen under rotation `rot`, as a cube of its own. */
export function rotateCube(cube, rot) {
  const s = cube.toFacelets();
  const out = new Array(54);
  for (let k = 0; k < 54; k++) out[rot.pos[k]] = FACES[rot.map[FACES.indexOf(s[k])]];
  return Cube.fromFacelets(out.join(''));
}

/** Turns that solved the cube seen under `rot`, as turns of the cube seen straight on. */
export function unrotateMoves(moves, rot) {
  const inv = new Int8Array(6);
  for (let i = 0; i < 6; i++) inv[rot.map[i]] = i;
  return moves.map((m) => inv[(m / 3) | 0] * 3 + (m % 3));
}

/** Self-checks that cost microseconds and catch a broken frame table. */
export function assertModel() {
  for (let f = 0; f < 6; f++) {
    const q = TURNS[f * 3];
    // a quarter turn four times home, and its inverse is the third power
    let c = new Cube();
    for (let k = 0; k < 4; k++) c.turn(f * 3);
    if (!c.isSolved()) throw new Error(`face ${FACES[f]}: four turns are not the identity`);
    const id = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [...Array(12).keys()], eo: new Array(12).fill(0) };
    if (cubieToFacelets(compose(q, TURNS[f * 3 + 2])) !== SOLVED) throw new Error(`face ${FACES[f]}: powers 1 and 3 are not inverses`);
    void id;
    // orientation is conserved by each turn, and the two parities agree
    let s = 0, fl = 0;
    for (let i = 0; i < 8; i++) s += q.co[i];
    for (let i = 0; i < 12; i++) fl += q.eo[i];
    if (s % 3 !== 0 || fl % 2 !== 0) throw new Error(`face ${FACES[f]}: orientation not conserved`);
    if (permParity(q.cp) !== permParity(q.ep)) throw new Error(`face ${FACES[f]}: parities disagree`);
  }
  if (SOLVED !== 'UUUUUUUUU' + 'RRRRRRRRR' + 'FFFFFFFFF' + 'DDDDDDDDD' + 'LLLLLLLLL' + 'BBBBBBBBB') {
    throw new Error('the facelet layout disagrees with the stated solved string');
  }
  return true;
}

export function permParity(p) {
  let s = 0;
  for (let i = 1; i < p.length; i++) for (let j = 0; j < i; j++) if (p[j] > p[i]) s++;
  return s % 2;
}

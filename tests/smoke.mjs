// smoke: three seeded scrambles through the real entrypoint, solutions verified by re-applying
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Cube, MOVE_NAMES, parseMoves, assertModel } from '../cube.mjs';

assertModel(); // turn tables, parity and orientation must be self-consistent

let seed = 20261202; // fixed seed: CI-reproducible scrambles
const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

const inDir = mkdtempSync(join(tmpdir(), 'mf-in-'));
const outDir = mkdtempSync(join(tmpdir(), 'mf-out-'));
const cases = [];

for (const id of ['i001', 'i002', 'i003']) {
  const scrambled = Cube.solved();
  const seq = [];
  let prevFace = -1;
  for (let i = 0; i < 8; i++) {
    let m;
    do { m = Math.floor(rand() * MOVE_NAMES.length); } while (Math.floor(m / 3) === prevFace);
    prevFace = Math.floor(m / 3);
    seq.push(m);
  }
  scrambled.apply(seq);
  mkdirSync(join(inDir, id));
  writeFileSync(join(inDir, id, 'cube.txt'), scrambled.toFacelets() + '\n');
  cases.push({ id, scramble: seq.map((m) => MOVE_NAMES[m]).join(' '), state: scrambled });
}

const r = spawnSync('node', ['main.ts'], {
  env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
  encoding: 'utf8', timeout: 300000,
});
if (r.status !== 0) {
  console.error('main.ts exited', r.status, r.stderr);
  process.exit(1);
}

for (const { id, scramble, state } of cases) {
  const sol = join(outDir, id, 'solution.txt');
  if (!existsSync(sol)) {
    console.error('missing', sol);
    process.exit(1);
  }
  const answer = readFileSync(sol, 'utf8').trim();
  const moves = parseMoves(answer);
  if (moves === null) {
    console.error(`${id}: unparseable solution "${answer}"`);
    process.exit(1);
  }
  const check = state.clone().apply(moves); // the answer must take the SCRAMBLED state home
  if (!check.isSolved()) {
    console.error(`${id}: solution does not solve the cube: "${answer}"`);
    process.exit(1);
  }
  console.log(`smoke OK — ${id} scramble [${scramble}] -> ${moves.length} moves (verified solved)`);
}
rmSync(inDir, { recursive: true, force: true });
rmSync(outDir, { recursive: true, force: true });

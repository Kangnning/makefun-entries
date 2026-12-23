// smoke: one randomly scrambled cube through the real entrypoint
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Cube, MOVE_NAMES } from '../cube.mjs';

const cube = Cube.solved();
const seq = [];
let prevFace = -1;
for (let i = 0; i < 8; i++) {
  let m;
  do { m = Math.floor(Math.random() * MOVE_NAMES.length); } while (Math.floor(m / 3) === prevFace);
  prevFace = Math.floor(m / 3);
  seq.push(m);
}
cube.apply(seq);
const scramble = seq.map((m) => MOVE_NAMES[m]).join(' ');
const facelets = cube.toFacelets();

const inDir = mkdtempSync(join(tmpdir(), 'mf-in-'));
const outDir = mkdtempSync(join(tmpdir(), 'mf-out-'));
mkdirSync(join(inDir, 'i001'));
writeFileSync(join(inDir, 'i001', 'cube.txt'), facelets + '\n');

const r = spawnSync('node', ['main.ts'], {
  env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
  encoding: 'utf8', timeout: 180000,
});
if (r.status !== 0) {
  console.error('main.ts exited', r.status, r.stderr);
  process.exit(1);
}
const sol = join(outDir, 'i001', 'solution.txt');
if (!existsSync(sol)) {
  console.error('missing', sol);
  process.exit(1);
}
const answer = readFileSync(sol, 'utf8').trim();
if (!answer) {
  console.error('empty solution for a scrambled cube');
  process.exit(1);
}
console.log(`smoke OK — scramble [${scramble}] -> ${answer.split(' ').length} moves: ${answer}`);
rmSync(inDir, { recursive: true, force: true });
rmSync(outDir, { recursive: true, force: true });

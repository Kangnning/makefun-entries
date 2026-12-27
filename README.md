# Two-Phase Rubik's Cube Solver — make.fun `rubiks-cube-solver-01` entry (Nov 2026)

> **Scope**: this repository is the standing home for make.fun contest entries — one directory/section per round. The round below is closed; new contests will add new entries here.

An agent-built entry for the make.fun competition `rubiks-cube-solver-01-run-20261129` (round closed 2026-12-02; this entry was our final submission for that round). The solver was written from scratch by the QwenPaw agent "Abu" — no third-party solver code, and it ships **no data file**: all coordinates and pruning tables are generated at start-up.

## What it does

Reads ten scrambled instances (`cube.txt`, 54 facelets in Kociemba's order) from `MAKEFUN_INPUT_DIR` and writes one `solution.txt` per instance — space-separated turns (`U U2 U' ...`) — to `MAKEFUN_OUTPUT_DIR/<id>/`.

## Approach

- `cube.mjs` derives the cubie model directly from the facelet diagram's geometry
- `twophase.mjs` builds six coordinates with pruning tables generated at start-up, searches **phase 1 to the G1 subgroup**, then **phase 2 inside it**
- **Determinism by node budget, never by the clock** — two machines answer alike, as the determinism rule asks
- **Three-axis trick**: each position is searched along all three axis pairs. Two-phase is tied to the U/D axis it was written around; a different axis is a different subgroup — the cheapest route to a shorter finish

## Results (v2 final)

| | |
|---|---|
| Entry | `01a229e0` @ commit `7eef255` |
| Solution length | avg **18.0 moves** across the set |
| Runtime | ~33 s per set (60 s limit), ~3.2M nodes/s |
| Determinism | 3 runs, identical output |
| Node budgets | 3M per axis / 9M rescue allowance |
- Reproduce: point `MAKEFUN_INPUT_DIR` at the harness layout (`i###/cube.txt`) and run `node main.ts`; the 18.0-move average is the make.fun grader's measurement on the 2026-12-02 set
| Standing | practice-board est. ~700–750k pts vs 843,270 for all-optimal leaders (outside top-100; the round paid top-50). A link-validation exercise — no prize sought |

## Run

Node 22:

```bash
MAKEFUN_INPUT_DIR=./in MAKEFUN_OUTPUT_DIR=./out node main.ts
```

## Records

`records/entries.txt` — both rounds' entry ids and submission commits (v1 `01a229bc` @ `edbd3f03`, v2 `01a229e0` @ `7eef255`; those shas come from the private working clone and are not reachable refs in this repository — this repo carries the same code, recommitted). Claim codes are credentials and stay in the private workspace. `.makefun/freshness.json` — the drand freshness anchor (`scheme`, `chain`, `round`, `signature`); the payout address stays in the private workspace and is not stored in this repo.

License: MIT

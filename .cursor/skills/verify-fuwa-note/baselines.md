# Baseline times

`npm run verify` in `app/`, five runs before the fuwa-core switch and five runs after, on this machine. Each run exited 0. Each run was svelte-check (0 errors), vitest (6 files, 30 tests, then 2 files, 5 tests), and a vite build that wrote `build/`.

Host: 4 cores. Load average at the start of the after series was 0.07, 0.54, 0.38. Node v22.23.4. `app/` and sibling `fuwa-core` already had `npm ci`. Rust is not on this path.

## Before the switch

| Run | Wall seconds |
| --- | --- |
| 1 | 11.705 |
| 2 | 10.467 |
| 3 | 10.035 |
| 4 | 10.073 |
| 5 | 10.145 |

Median 10.145. Range 10.035 to 11.705.

## After the switch

| Run | Wall seconds | vitest duration | server build |
| --- | --- | --- | --- |
| 1 | 10.322 | 1.24s | 1.79s |
| 2 | 9.379 | 1.21s | 1.83s |
| 3 | 9.562 | 1.19s | 2.01s |
| 4 | 9.915 | 1.26s | 1.99s |
| 5 | 9.973 | 1.27s | 2.03s |

Median 9.915. Range 9.379 to 10.322.

## Verdict

No measurable difference. The after median is 0.23s under the before median, and that gap is smaller than the before run-to-run spread (1.67s). Every after run is under the 25% ceiling (12.681s, which is 1.25 times 10.145).

The command does not compile Rust. A run is mostly svelte-check, then the two vitest configs, then the client build (about 0.3s) and the server build (about 2s). The files that moved are `state.rs`, `mine.rs`, and `p2p.rs`. Nothing in `npm run verify` typechecks those. The time not moving is what that split predicts.

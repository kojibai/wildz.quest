# Wildz reopening, input and gathering at 60 Hz

Startup gaps above 50 ms fell from three to zero, with five estimated missed intervals remaining. Across 30 repeated offline reopens per build, misses rose from seven to thirteen. Keyboard p95, stone and hay credit times, and one unexplained bonding stall remain open.

The reference is the production build of `f06e8ad1`. The candidate adds an entry-only paint retry to the controls, gathering, scene and trail race updates from `79eeb646` and `c6ea6539`. The [preceding pass](2026-12-30-crest-startup.md) exposed a sequential reopen regression when the new scheduling rule was applied to every continuation. Pairs ran on the same Mac and the same browser with separate local profiles. All timings are milliseconds. The display rate is checked from actual callbacks in every measured run.

## Startup

[Launch observations](2026-12-30-finish-runs.csv) span the first measured animation callback through one second after controls appear. World and first movement are medians since navigation. First input is event delivery to a changed minimap crop followed by a WebGL draw submission. The stall count uses elapsed callback gaps strictly above 50 ms with unrounded samples. The estimates of missed intervals use successive browser animation timestamps rounded to the nearest 16.67 ms period. These measures do not establish physical screen presentation or finger-to-photon latency.

| Scenario | Pairs | World | First movement | First input | Worst input | Worst gap | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| new | 4 | 651 → 659 | 715.5 → 716 | 9 → 9.5 | 9 → 10 | 55.46 → 39.965 | 1 → 0 | 3 → 3 |
| cold | 4 | 722 → 742 | 788 → 806.5 | 10 → 10 | 11 → 11 | 40.825 → 40.875 | 0 → 0 | 0 → 1 |
| offline | 4 | 509 → 483.5 | 556.5 → 526 | 8 → 7 | 9 → 8 | 43.385 → 41.255 | 0 → 0 | 2 → 0 |
| no-head | 2 | 2102 → 2045 | 2156.5 → 2100 | 10 → 9.5 | 10 → 10 | 59.59 → 43.545 | 2 → 0 | 10 → 1 |
| all | 14 | 679.5 → 661.5 | 734 → 720 | 9 → 9.5 | 11 → 11 | 59.59 → 43.545 | 3 → 0 | 15 → 5 |

The three launch misses and two sequential offline misses from the [prior comparison](2026-12-30-flow-startup.md) are historical observations. The reference figures here come from a new run of that build.

## Reopening offline

[Sequential offline reopens](2026-12-30-finish-reopens.csv) required each new page to restore the last page’s moved position, retain the 1,000-card account, have a controlling worker and move again.

| Reopens per build | World | Movement | Touch | Worst callback | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 541.5 → 587 | 589 → 652.5 | 7 → 8 | 42 → 49 | 0 → 0 | 2 → 7 |

[Reverse-order reopens](2026-12-30-finish-reverse.csv) ran a second full sequence with the candidate first. The validation checks and movement pattern were unchanged. A third [interleaved comparison](2026-12-30-finish-interleaved.csv) kept a separate disposable profile for each build and ran one launch at a time, reversing the order for each successive pair. This reduces sensitivity to load changes across longer runs.

| Order | Reopens per build | World | Movement | Touch | Worst callback | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Candidate first | 10 | 511.5 → 583 | 542 → 641.5 | 8 → 8 | 42 → 43 | 0 → 0 | 5 → 4 |
| Both block orders | 20 | 525.5 → 584.5 | 565 → 642.5 | 7 → 8 | 42 → 49 | 0 → 0 | 7 → 11 |
| Interleaved | 10 | 516.5 → 510 | 557.5 → 550 | 7 → 7 | 40 → 44 | 0 → 0 | 0 → 2 |
| All reopens | 30 | 522.5 → 534.5 | 561 → 590 | 7 → 8 | 42 → 49 | 0 → 0 | 7 → 13 |

## Repeated inputs

[Individual press timings](2026-12-30-finish-inputs.csv) include the first input and all direction reversals. The motion probe records whole milliseconds. Differences below one millisecond in group means should be treated as provisional.

| Device | Presses per build | Position | Draw median | Draw mean | Draw p95 | Draw max |
| --- | --- | --- | --- | --- | --- | --- |
| keyboard | 52 | 2 → 2 | 5 → 5 | 4.92 → 5.33 | 8 → 10 | 10 → 12 |
| mobile | 26 | 2 → 2 | 5 → 4 | 4.96 → 4.81 | 8 → 7 | 10 → 9 |
| desktop | 26 | 2 → 2 | 4 → 4 | 4.62 → 4.5 | 9 → 9 | 10 → 9 |

## Gathering and recovery

[Field action timings](2026-12-30-finish-field.csv) use port 3272 for baseline and 3271 for candidate. The full tap timer begins before automation checks that the target is stable. The additional press timer begins on actual pointer delivery. Both end when the satchel reflects the new item. The motion test runs through the action and recovery, then verifies credit and bond after reopening.

| Action | Per build | Press to credit | Full tap | Movement input | Worst draw gap | Draw gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| timber | 3 | 48 → 32 | 99 → 78 | 9 → 8 | 59 → 36 | 1 → 0 | 2 → 1 |
| stone | 3 | 32 → 48 | 79 → 98 | 7 → 8 | 26 → 27 | 0 → 0 | 0 → 0 |
| hay | 3 | 22 → 31 | 80 → 87 | 7 → 7 | 34 → 31 | 0 → 0 | 0 → 0 |
| all gathers | 9 | 32 → 32 | 82 → 87 | 7 → 8 | 59 → 36 | 1 → 0 | 2 → 1 |
| bond | 9 | — | — | 5 → 5 | 40 → 152 | 0 → 1 | 0 → 8 |

## What the measurements show

Across the 14 launches of each version, all five estimated misses on the candidate were before controls appeared. Three new-account misses and one missing-head miss occurred around WebGL context setup. The remaining cold-restore miss preceded identity readiness. The reference’s two missing-head launches account for ten of its fifteen misses. In the other twelve launches alone the comparison is five to four. The four independent offline launches and the repeated same-account offline sequence are different workloads.

First keyboard inputs took a median 8.5 → 9.5 ms across four paired sessions. Position updates took 4 ms on both. The remaining 48 presses per build had a 5 ms median on both. For collection, movement and credit are measured independently. A fast satchel update can still coincide with a delayed frame. No credit is displayed until accepted locally.

One candidate bond following hay collection had a 152 ms draw gap and two long tasks. The preceding hay action had zero missed intervals. The original probe recorded task counts without call stacks, so it cannot identify which work caused the gap. This sample remains in the table.

## Fidelity and method

Production Next.js builds ran on the same Mac in Chrome 159.0.8154.113, each using disposable profiles with Energy Saver disabled only in the profile. The frame clock was checked before, during and after testing. Host load varied during the run. Startup pairs alternated order and the field pairs used both orders. These small samples measure the local workload. They cannot establish performance on every device.

The launch buffers matched at 487 × 1055 and desktop input runs used 1366 × 768. No resolution, geometry, rig, stride, terrain, collision, shadow or movement-speed settings were lowered. The action-pad test exercised continuous gestures with steering, release, stance and guided-hand cancellation. Trunk, canopy and petal texture checks matched all 65,536 bytes in each upload. The screen-reader heading and paragraph remained in Chrome's accessibility tree after moving out of the viewport.

The probes use `scripts/benchmark-first-movement.cjs` with `--fixed-hold --compare` and the additional `--repeat-offline` and `--no-head --cellular` cases, `scripts/benchmark-motion-browser.cjs` with and without `--keyboard`, `scripts/benchmark-field-actions.cjs` with `--compare`, `--repeat-timber` and `--repeat-stone-hay`, `scripts/benchmark-action-pad.cjs` and `scripts/benchmark-plant-textures.cjs`. The offline order check reverses only the two-build execution order. The local test used the signed test receipt where applicable, blocked unavailable external services and exercised the normal installed worker on offline reopens.

## Bond follow-up

The [additional diagnostic](2026-12-30-finish-diagnostic.csv) repeated hay pickup and bonding twice per build with long animation frame observation enabled. Both builds restored the new hay and bond after each run. None of the eight actions reproduced the outlier. Candidate bond draw gaps peaked at 18 ms and 20 ms. The original 152 ms stall remains unexplained.

## Local qualification

The local release checks passed with 5,956 tests passed, three skipped and no failures. The build emitted circular chunk dependency warnings. Live API, checkout and webhook checks require an environment that was unavailable here. The independent browser race checked a finish, a retry and a personal-best chase. See the [mechanics review](../wildz-game-mechanics.md). The figures in this report are local observations. They do not establish a zero-stall release, CI success or production deployment.

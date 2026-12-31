# Wildz movement, restore and collision checks at 60 Hz

Reference `292b3238` contains the [cave and dream changes](2026-12-30-caves-and-dreams.md). The candidate keeps the same movement rates, rig, shader settings, draw distance and scene content. It starts module preparation at the existing opening paint and begins plant texture generation before scene registration. It separates immutable world generation from HUD mount. Short preparation tasks can yield to the browser without always waiting another display interval. The source database, SDK owner restore, held inventory, history and settlement are unchanged.

## Collision replays

Run `node scripts/benchmark-site-clearance.mjs .test-build` on each compiled tree. Add `--check` to fail on any unexpected result. Cases use the same physical placements even when the reference lacks collision bodies. The post, rail, resident and counter cases cover three public buildings. The grid cases approach thin walls across 17 positive, zero and negative cell boundaries.

| Probe | Cases | Failures before | Failures after |
| --- | ---: | ---: | ---: |
| Counter | 6 | 3 | 0 |
| Staff station | 6 | 3 | 0 |
| Porch post | 12 | 12 | 0 |
| Terrace rail | 3 | 3 | 0 |
| Shoulder across a map cell boundary | 17 | 17 | 0 |
| Step across a thin wall | 17 | 17 | 0 |
| Open doorway | 3 | 0 | 0 |
| Passing above the wall | 17 | 0 | 0 |
| Total | 81 | 55 | 0 |

The additional `check-cave-clearance.mjs` replay covers 39,600 body positions across 110 exits. Three different-sized companions follow an explorer beside a wall with a pause and resume. The trainer tests check stationary contact, vertical clearance, changed world origin, rematches and interior exclusion. The fauna and plant tests compare each narrow view with a filtered wider survey to check that skipping unreachable corner tiles preserves visible detail.

Bodies use conservative collision shapes. This evidence does not cover every decorative mesh, wing, weapon, pose, moving peer or player-built combination.

## Browser timing method

For each comparison, run production builds on 127.0.0.1 ports 3272 and 3271 for reference and candidate respectively. Use separate disposable profiles in Chrome 159.0.8154.113 on macOS with GPU acceleration and Energy Saver disabled in the test profile. Use a 390 × 844 touch viewport at device scale 2. The keyboard probe uses 1366 × 768. Browser automation blocks external reads and uses the existing test receipt. The restore test uses the actual service worker. The keyboard test blocks service workers to isolate input handling.

Run `node scripts/benchmark-first-movement.cjs passFinal 4 --compare --fixed-hold` followed separately by `node scripts/benchmark-first-movement.cjs passSequential 1 --repeat-offline --fixed-hold`. Each paired sequence alternates which build goes first. Every sequential reopen must restore the preceding position, keep the 1,000-card inventory and move again. The keyboard probe uses `node scripts/benchmark-motion-browser.cjs 2 --keyboard`. The two-finger movement and camera probe uses `node scripts/benchmark-first-movement.cjs passTravel 1 --travel`.

[Launch data](2026-12-30-clearance-runs.csv) spans the first measured animation callback to one second after controls appear. The browser animation timestamp estimates missed intervals by rounding to the nearest 60 Hz period and subtracting one, floored at zero. Wall time between callbacks measures actual delays separately. Gaps over 50 ms use unrounded observations. First input measures pointer delivery to the draw submission following a minimap position change. None of these clocks measures physical display presentation. Durations are in milliseconds.

## First iteration

The first candidate (`Pairs`) reduced total estimated misses from 13 to 3 across 12 paired launches and maximum callback gap from 67.835 to 41.49. Median cold movement regressed from 785.5 to 808 and median offline movement from 526 to 552. A separate sequence (`Reopen`) caught a 66.21 ms fresh-launch gap overlapping the first touch. The input itself took 8 ms to reach a changed draw. No long task was recorded in that interval. That result prompted another pass on renderer and campaign scheduling. The second comparison uses a fresh reference run.

## Final comparison

The first block (`Final`) had 20 estimated misses on the reference and 8 on the update. One fresh launch on the reference accounted for 14 misses and a 103.135 ms callback gap. Counting all four cold pairs, median controls took 737.5 → 729 ms while first movement took 780.5 → 784 ms. To check sensitivity to launch order, the second block (`Reverse`) uses the same command with `passReverse` and `--reverse`, starting with the update in a new Chrome process. Both blocks count in the combined results, including outliers.

| Launches per build | Median controls | Median first movement | Median first input | Worst callback | Over 50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- |
| Fresh × 8 | 661.5 → 669.5 | 724 → 726 | 9 → 9 | 103.135 → 54.975 | 4 → 1 | 22 → 9 |
| Cold × 8 | 744 → 741.5 | 809 → 798 | 10 → 9.5 | 42.435 → 44.715 | 0 → 0 | 6 → 5 |
| Offline × 8 | 511 → 518.5 | 561 → 557.5 | 7 → 8 | 43.24 → 42.255 | 0 → 0 | 0 → 3 |
| All 24 | 661.5 → 669.5 | 724 → 726 | 9 → 9 | 103.135 → 54.975 | 4 → 1 | 28 → 17 |

There were 23 → 13 misses before controls and 5 → 4 during the first second of play. The reverse block alone had 8 → 9 misses. The first launch of each Chrome process accounted for a disproportionate share of the delays. With eight samples per scenario and results that vary by launch order, the small median changes do not establish repeatable gains. The previous 10 misses came from 12 launches. Its 70.18 ms delay was in a separate launch, so the table compares against a new run of the same revision.

The separate `Sequential` run retained position and all 1,000 cards through ten consecutive offline reopens. Median controls, movement and input took 560, 613 and 7.5 ms. Four intervals were missed before controls and zero in the first second of gameplay. The longest offline callback gap was 44.47 ms. The accompanying fresh and cold launches missed two and three intervals respectively. The fresh launch had a 45.625 ms gap.

For 26 desktop key presses per build, the median stayed at 5 ms and p95 stayed at 8 ms. The maximum was 9 → 8 ms.

## Movement and camera

The candidate-only two-finger test (`passTravel`) registered 726, 365 and 364 world draws across fresh, cold and offline sessions. The fresh session missed two intervals. The gap from 749.695 to 802.580 ms overlapped the first touch at 752 ms. A changed draw was submitted at 760 ms, within that same callback interval. No long task was reported. The cold and offline runs missed zero intervals, with longest gaps of 23.66 and 18.03 ms.

A second test ran `passRoam 1 --travel --compare --reverse` with the update first. The two fingers controlled the camera and movement through 360 changes of direction and reach. The runs measure actual draw timing through release, using the first draw per callback interval, and estimate missed intervals independently from animation timestamps. The number of frames depends on how long the browser takes to deliver the gestures.

| Session | World draws | Estimated misses | Longest draw gap |
| --- | --- | --- | --- |
| Fresh | 730 → 726 | 1 → 2 | 28.905 → 51.620 |
| Cold | 727 → 727 | 0 → 1 | 26.895 → 42.280 |
| Offline | 741 → 748 | 0 → 2 | 22.885 → 49.420 |

This test regressed. The offline session registered a 56 ms main-thread task at 6,869 ms. A long task and the gap between measured draws need not span exactly the same interval. One sequence per build does not isolate the responsible task. First process order also affects these measurements.

## Gathering and bonding

Run `node scripts/benchmark-field-actions.cjs --compare --trace-field` against the same two previews with the existing gather fixtures. All six reopens retained the material and the one-point bond increment. Each action used a 16.665 ms median tick.

| Material | Press to credit | Worst gathering draw gap | Worst bonding draw gap |
| --- | --- | --- | --- |
| Timber | 29 → 28 | 23 → 26 | 18 → 20 |
| Stone | 43 → 45 | 23 → 29 | 20 → 18 |
| Hay | 23 → 53 | 34 → 37 | 18 → 69 |

The last bond in the hay fixture missed two intervals and included a 70.56 ms long frame with 54.98 ms attributed to a browser event listener. The hay gather itself reported 36.435 ms of world worker time and 5.02 ms of persistence. None of the other action windows missed an interval. A single result per action and build cannot isolate the cause of these regressions.

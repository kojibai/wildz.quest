# Wildz cave traffic, dream flight and frame timing

Local qualification for the game code through `15babc1b`. The reference is the [previous hall build](2026-12-30-hall-startup.md), `2add04cc`. The intervening commit `b19b7ab5` changed only the earlier report.

## Cave traffic

The explorer moves parallel to an exposed cave face while three different-sized followers aim through the rock. The replay includes an 800 ms interruption. Each run checks 720 poses, then times 7,200 steps after six warm-up passes. A step moves all three bodies. The timing excludes the overlap assertions and rendering. Run `node scripts/benchmark-cave-traffic.mjs .test-build` after compiling each revision. The intermediate version indexed individual facets. The final version groups them into continuous faces while retaining the detail in the drawn wall.

| Wall checks | Nearby sections | Rock overlaps | Explorer overlaps | Median step (ms) | p95 step (ms) |
| --- | --- | --- | --- | --- | --- |
| Hall build | 0 | 271 | 393 | 0.0013 | 0.0032 |
| Individual facets | 14 | 0 | 0 | 0.0042 | 0.0094 |
| Continuous faces | 3 | 0 | 0 | 0.0039 | 0.0081 |

Each timing is the median of five batches, reversing the build order on alternate batches. No companion went missing or overlapped another companion in any batch. The extra checks cost CPU time. Grouping faces recovered some of that cost.

Run `node scripts/check-cave-clearance.mjs .test-build` for the wider test. It exercised 110 exits in 109 distinct spaces across 49 neighborhoods, with three followers over 120 steps at each exit and one pause per crossing path. All 39,600 requested positions were returned with floor support. The test found no wall, explorer or companion overlaps. This checks body volumes at sampled positions. It does not cover all limb poses, interiors, NPCs or props.

Keyboard movement in a local browser fixture entered and left a dry cave without pressing a portal button. The view from inside uses simplified sampled terrain, water, vegetation and sky. It does not simulate actors or buildings outside the opening. Manual traversal remains available.

## Flight

One 5.7 second Chrome sample per revision on the development flight fixture. The probe waited 1.95 seconds after the canvas mounted. Both samples had 343 intervals, a median of 16.665 ms, a 95th percentile and maximum of 16.67 ms and zero estimated misses. The number of WebGL buffer updates matching the 3,600-float star position array fell from 344 to zero. The shader advances the same 1,200 stars. Array size is a proxy for the upload. The measurement excludes cold start and chapter transitions. Use `node scripts/benchmark-dream-flight.cjs 3193` against the local fixture, with Playwright available.

A separate browser exercise went from Echo Orchard through the tide challenge into flight using the same canvas. A simulation completed all six chapters, verified their tap sequences, checked duplicate submissions and restored all six history entries. Chapter state carries across one sleep. No new persistent progression or reward path was added.

## Local production checks

Chrome 159.0.8154.113 on macOS used disposable profiles, GPU acceleration and a 390 × 844 touch viewport at device scale 2. Keyboard trials used 1366 × 768. External reads were unavailable. The launch probe exercised the service worker. The field and keyboard probes isolated foreground work with service workers blocked. The candidate came from a separate production build containing only the game changes. The comparison uses the prior hall preview on port 3272 and the candidate on 3271.

The window runs from the first captured animation callback until one second after controls appear. Estimated misses count rounded 60 Hz intervals skipped between animation timestamps. Long gaps use unrounded elapsed time between callbacks strictly above 50 ms. Input ends at a WebGL draw submission following a position change. These timings cannot measure actual display presentation. All durations below are milliseconds.

### Alternating comparison

[Individual runs](2026-12-30-cave-runs.csv) include four pairs of new, cold and offline launches with alternating build order, plus the separate restore test below. Use `node scripts/benchmark-first-movement.cjs cavePairs 4 --compare --fixed-hold`. Times are medians except for worst callback. Each cell reads hall → caves and dreams.

| Scenario | Controls | First movement | First input | Worst callback | Gaps over 50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- |
| New | 683 → 664 | 738.5 → 731.5 | 9 → 9 | 55.895 → 41.48 | 1 → 0 | 6 → 4 |
| Cold | 779.5 → 809 | 848 → 868 | 10 → 10.5 | 41.855 → 43.28 | 0 → 0 | 5 → 5 |
| Offline | 525.5 → 512 | 569 → 560 | 7.5 → 7.5 | 42.095 → 39.845 | 0 → 0 | 1 → 1 |
| All 12 | 683 → 664 | 738.5 → 731.5 | 9 → 9 | 55.895 → 43.28 | 1 → 0 | 12 → 10 |

Nine candidate misses occurred before controls appeared and one during the first playable second. The cold restore got slower. Four pairs are too few to establish the direction of small differences, and the separate run below shows larger variation. A missed animation timestamp and a long callback gap can occur on different frames.

### Repeated offline restores

A separate candidate-only run used `node scripts/benchmark-first-movement.cjs caveFinal 1 --fixed-hold --repeat-offline`. All ten consecutive offline reopens restored the preceding position with the controlling service worker, kept the 1,000-card inventory and moved again. Median controls, first movement and input took 509, 542 and 9 ms. Four intervals were missed before controls appeared and none in the first playable second. The worst offline callback gap was 48.805 ms.

This run also caught a slow fresh launch. Controls appeared after 1,110 ms and first movement took 1,278 ms. It missed 12 intervals before controls and five during play, with five callback gaps over 50 ms and a maximum of 70.18 ms. The first recorded long task began 291 ms after navigation, before the first identity progress callback. The other began at 672 ms, before the canvas. This trace does not identify a single root cause. The cold restore had one miss before controls and a maximum gap of 39.71 ms.

### Controls and collection

Compared with the earlier hall observations, 26 keyboard presses matched the previous 4 ms median, 8 ms p95 and 9 ms maximum. The mean changed from 4.62 to 4.77 ms. A separate field probe measured one gather per material and three bonds, then reopened each fixture and confirmed the bond increment and material credit. The previous observations and the latest ones were collected at different times. Single samples cannot establish a stable gain or regression.

| Action | Press to credit, earlier → latest | Latest movement input | Latest worst draw gap |
| --- | --- | --- | --- |
| Timber | 45 → 40 | 6 | 28 |
| Stone | 29 → 53 | 13 | 27 |
| Hay | 23 → 23 | 7 | 36 |
| Bond | — | 5 median | 23 |

The six action windows had zero estimated missed intervals and no draw gap over 50 ms. They do not exclude stalls elsewhere. The stone trace recorded 23.48 ms of world worker time and 1.23 ms for persistence. The observed press-to-credit delay includes the asynchronous response and the UI update.

# Wildz startup, continuous input and gathering

Local Chrome 159.0.8154.113 production comparison against `120847b7` on the same machine. A mobile viewport of 390 × 844 at device scale 2 uses actual WebGL and touch input. Each round alternates which build goes first. Two four-round batches use a new browser process per batch. The second batch checks whether the offline difference in the first four pairs persists. Both batches count in full. The [launch data](2026-12-30-pacing-runs.csv) includes the individual measurements. External product reads are unavailable. Cold restore uses a 1,000-card account imported through the browser, with service workers and HTTP cache cleared. Offline reopen checks the same inventory, service worker and last position. The cellular simulation uses 55 ms latency, 2 MB/s down, 1 MB/s up, no receipt and no response from the public Kai endpoint.

## Findings

The paired launch sample has **84 → 38 estimated misses** through the first playable second. The earlier 74 came from a different sample. Opening misses fell from 72 to 25. The interval across the controls appearing rose from 4 to 10. The first playable second fell from 8 to 3, all three in cold restore. Across the same 26 launch pairs, intervals over 50 ms fell from 4 to 0. All eight updated offline reopens recorded zero estimated misses. There are still short hitches.

Median offline time to controls improved 2.5 ms and time from touch to redraw improved 1 ms. Navigation to first movement took 3 ms longer. Cellular touch rose 1 ms. Keyboard median was unchanged and its worst sample rose 1 ms. The 12-second simultaneous travel and camera tests recorded no missed callbacks on the update. Worst draw gaps improved in the new game but increased on cold and offline restore. These are short local samples with run-to-run variation.

Both builds drew to a 487 × 1055 world buffer. The change preserves travel speed, camera input, terrain, foliage and locomotion. The resource overlay geometry was deliberately removed. Raw draw counts can vary with the world and weather. The continuous two-thumb input, release and cancellation check passed. With the shader driver completion signal withheld artificially, the fallback rendered a world in 2,615 ms, exposed controls at 2,641 ms and redrew 9 ms after input.

## Startup

Times are in milliseconds. Controls, first movement from navigation and touch to redraw are medians. The last four columns show the worst frame interval and count over 50 ms during opening and during the first playable second. Each cell compares the reference with the update.

| Case | Pairs | Controls | First movement | Touch | Worst opening | Opening >50 | Worst playable | Playable >50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| New local game | 8 | 650.5 → 637 | 724.5 → 703 | 10 → 9.5 | 55 → 44 | 1 → 0 | 54 → 31 | 2 → 0 |
| Restored cold | 8 | 745.5 → 707 | 803.5 → 777.5 | 10.5 → 10.5 | 47 → 41 | 0 → 0 | 39 → 37 | 0 → 0 |
| Restored offline | 8 | 512 → 509.5 | 561 → 564 | 8 → 7 | 55 → 39 | 1 → 0 | 32 → 29 | 0 → 0 |
| Simulated cellular | 2 | 2008.5 → 1976.5 | 2057.5 → 2027 | 9 → 10 | 43 → 40 | 0 → 0 | 36 → 30 | 0 → 0 |

## Gameplay

Map opening and closing uses animation frame intervals because the world may stop rendering while covered. The table shows the largest per-run 95th percentile, the worst single interval and counts across all runs. Times are in milliseconds.

| Activity | Pairs | p95 | Worst | >50 | >100 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walk, sprint and turn | 3 | 18 → 17 | 59 → 29 | 1 → 0 | 0 → 0 |
| Return and repeat | 3 | 17 → 17 | 18 → 18 | 0 → 0 | 0 → 0 |
| Open and close map | 3 | 18 → 18 | 20 → 20 | 0 → 0 | 0 → 0 |

Keyboard runs used a 1366 × 768 desktop viewport, 13 alternating arrow keys per run, two runs per build and an independent profile per run. The frame sample begins after the first playable second.

| Input | Pairs | Median key to redraw | Worst key to redraw | Worst frame | Frames >50 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Focused D-pad | 2 | 5 → 5 | 8 → 9 | 24 → 24 | 0 → 0 |

## Browser refresh intervals

The table uses the timestamps supplied by requestAnimationFrame. It estimates missed callbacks from gaps rounded to the nearest multiple of 16.67 ms, assuming 60 Hz. This also counts individual misses below 50 ms. It cannot measure how many distinct frames the panel displayed. A compositor animation may continue through a main-thread gap. The first opening sample starts at the first callback. Each activity is bounded separately so the deliberate suspension is excluded.

| Activity | Pairs | Sampled intervals | Intervals with misses | Estimated missed callbacks |
| --- | ---: | ---: | ---: | ---: |
| new launch | 8 | 263 → 253 | 24 → 12 | 25 → 12 |
| new play | 8 | 473 → 480 | 2 → 0 | 4 → 0 |
| cold launch | 8 | 286 → 300 | 29 → 10 | 31 → 10 |
| cold play | 8 | 477 → 474 | 2 → 3 | 2 → 3 |
| offline launch | 8 | 222 → 226 | 10 → 0 | 12 → 0 |
| offline play | 8 | 477 → 480 | 1 → 0 | 1 → 0 |
| no-head launch | 2 | 203 → 203 | 4 → 3 | 4 → 3 |
| no-head play | 2 | 117 → 118 | 1 → 0 | 1 → 0 |
| open | 3 | 732 → 722 | 1 → 0 | 2 → 0 |
| resume | 3 | 705 → 702 | 0 → 0 | 0 → 0 |
| map | 3 | 153 → 152 | 0 → 0 | 0 → 0 |
| keyboard | 2 | 433 → 433 | 0 → 0 | 0 → 0 |

Counting the interval across the controls reveal separately gives 4 → 10 additional estimated misses across all launches. The opening and first-second rows include only intervals entirely within each window.

## What changed

Startup yields at existing inventory batch boundaries after a shorter work interval. Verification, order, local ownership checks and the Kai source stay intact. Shader preparation yields after creating the context. The renderer can upload small ready textures while shaders link. It still requires a complete first draw. The minimap shares its image buffer across metre boundaries.

Resource rings, capacity dots and their six color materials are gone. Taps use the same invisible cylinders. The same reach, work, eligibility and regrowth rules apply. Depletion changes foliage, stone and hay. One common transform now positions the nearby resource targets during travel. A single changed harvest instance only rewrites that slot when the surrounding layout is unchanged. A test compares the resulting matrices and colors against a full rebuild of 1,000 slots, including two pending changes before the next upload. Switching targets still restores the previous pose. A cut keeps conservative culling bounds, and a growing slot can expand them. Starting or finishing the same work skips the shadow update when the planted body is unchanged. A changed body at the same coordinates recomposes only its bounded shadow footprint, preserving overlap with neighboring roots. The renderer still uploads the shared red-channel texture when its pixels change. The 1,000-tree test compares every pixel to a fresh build through cutting, removal, regrowth and restoration, and checks every pixel outside the footprint against the original.

Closed wallet panels skip package totals. A successful wallet source projection reads counts from the latest play state. Comparing the exact same history list needs no pulse scan. A coalesced Travel entry uses one shallow array copy and retains the previous snapshot for pending saves. The regression test holds 10,000 activities. Earlier device records, history, locks and authority still go through their existing readers.

## Continuous gestures

The right pad accepts additional strokes on the same pointer. Neutral rearms the same direction. Turning about 70 degrees into a different sector can start another stroke after 90 ms. The up-to-side kick still has a 440 ms window. A slow guided reach relaxes on release. Cancelling clears the sequence. Held ranged weapons retain the previous aim, fire and release behavior.

Each stroke combines recent direction and rotation with the current left stick. Travel, stroke speed and time between strokes shape the strength and turn. Reported pressure contributes when the pointer provides a meaningful value. Standard touch input works without force sensing. The body uses a short damped follow-through and the wrist goes through the existing two-bone solver. The combined motion fades out after a pause. The sequence does not create extra hits, increase reach, skip landing or authorize an extra jump. Hand recovery still applies. The model blends motions, so there is no one-to-one catalogue of distinct attacks.

The math test checks 102,400 four-step paths. It covers eight right directions at nine fixed left positions, then every sequence of paired cardinal directions. It checks finite poses and bounded inputs, mirrored use of the steering stick, sequence order, expiry and recovery. It does not visually qualify each path. Physical phone input and panel presentation remain unmeasured.

Untargeted, unarmed swings can produce a local trainer reaction. The wrist or boot must reach the trainer during the strike. A nearby trainer can turn and jab back. The effect is a pose with no transfer, player damage, persistent score or network event. The component check used simulated contact points and tested retreat, ducking, a blocked path and interruption. A live session with other players has not been tested.

## Other browser checks

The gathering test uses one restored account per material and build. Each sample includes the tap, walking for 960 ms and a further 2.3 seconds of recovery. The second action is bonding with the companion. Reload verifies one unit of the material and a one-point bond increase. The timings show milliseconds before → after. Credit is the first observed Satchel label update. Draw intervals use world submissions through the end of the sample, including the interval that spans credit.

| Action | Credit | Worst draw gap | Worst after credit | Gaps >50 ms | Estimated misses | Input to redraw | Draw samples |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Timber | 94 → 85 | 24 → 28 | 24 → 28 | 0 → 0 | 0 → 0 | 7 → 7 | 204 → 204 |
| Bond after timber | — | 18 → 22 | — | 0 → 0 | 0 → 0 | 4 → 5 | 205 → 205 |
| Stone | 93 → 89 | 32 → 34 | 32 → 34 | 0 → 0 | 0 → 0 | 7 → 10 | 204 → 204 |
| Bond after stone | — | 19 → 19 | — | 0 → 0 | 0 → 0 | 5 → 4 | 206 → 205 |
| Hay | 95 → 83 | 21 → 22 | 21 → 22 | 0 → 0 | 0 → 0 | 8 → 8 | 205 → 204 |
| Bond after hay | — | 18 → 18 | — | 0 → 0 | 0 → 0 | 5 → 4 | 205 → 205 |

Two additional paired timber trials alternated the build order with new profiles. Including the first pair, the results were as follows. Reference timber credit took a median 94 ms. Worst draw gaps were 24, 29, 31 ms. Estimated misses totaled 0 and gaps over 50 ms totaled 0. Updated timber credit took a median 88 ms. Worst draw gaps were 28, 33, 22 ms. Estimated misses totaled 0 and gaps over 50 ms totaled 0.

[Field samples](2026-12-30-field-actions.csv) include shader links, long tasks and callbacks. Port 3272 is the reference and 3271 is the updated build.

[Continuous travel](2026-12-30-pacing-travel.csv) measures camera changes, actual draws and minimap movement together.

Reference offline wallet and history recorded a 30.8 ms worst interval, 0 over 50 ms, 0 estimated misses and a 39.0 ms return to world drawing. Updated offline wallet and history recorded a 27.8 ms worst interval, 0 over 50 ms, 0 estimated misses and a 40.3 ms return to world drawing.

## Profile prices

A restored owner gallery prepares exact held values in its measured row window. Public profiles keep the server’s matched values. Where a public index has no complete price delivery, three readers can warm the next twelve cards ahead of mounting. Missing proofs, mismatched revisions and unavailable reads cannot supply a fabricated price.

Reference recorded 212 missing first-render prices among 216 mounted cards and 52 missing prices among 70 seen on screen. The worst scroll interval was 33 ms with 0 over 50 ms. Updated recorded 0 missing first-render prices among 216 mounted cards and 0 missing prices among 70 seen on screen. The worst scroll interval was 33 ms with 0 over 50 ms. This stress test jumps across 15 positions in the 1,000-card owner sheet with external APIs unavailable. Public visitor delivery is covered separately by rendered HTML and component tests.

A separate synthetic public profile with 94 carried cards produced 94 prices with no blanks in its first HTML and zero additional card reads. The reference-only visitor component test uses missing external reads and checks that the next batch begins before mounting without fabricating values. Missing proofs or a delayed public response can still cause missing prices on those profiles.

## Limits

These are local production previews with synthetic profiles. The tests measure browser callbacks and WebGL submissions. They cannot establish the actual panel presentation time, behavior under every OS or device load, every inventory size, or a guarantee of zero stalls. The deliberate page freeze in the resume test is outside the measured intervals. Live services, CI and deployment are outside this run.

## Reproduction

Use separate production builds on ports 3272 (reference) and 3271 (candidate) and a local installation of Playwright with Chrome.

```sh
node scripts/benchmark-first-movement.cjs fieldPace 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs repeatField 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs netField 2 --no-head --cellular --compare --fixed-hold
node scripts/benchmark-opening-orbit.cjs 3
node scripts/benchmark-first-movement.cjs travelField 1 --compare --travel
node scripts/benchmark-first-movement.cjs ledgerField 1 --compare --ledger --fixed-hold
node scripts/benchmark-motion-browser.cjs 2 --keyboard
node scripts/benchmark-action-pad.cjs
node scripts/benchmark-profile-prices.cjs
node scripts/prepare-gameplay-soak.mjs --gather
node scripts/benchmark-field-actions.cjs --compare
node scripts/benchmark-field-actions.cjs --repeat-timber
```

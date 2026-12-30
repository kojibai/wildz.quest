# Wildz startup, continuous input and gathering

Local Chrome 159.0.8154.113 production comparison against `57e5b317` on the same machine. A mobile viewport of 390 × 844 at device scale 2 uses actual WebGL and touch input. Each round alternates which build goes first. Two four-round batches use a new browser process per batch. Both batches count in full. The [launch data](2026-12-30-stride-runs.csv) includes the individual measurements. External product reads are unavailable. Cold restore uses a 1,000-card account imported through the browser, with service workers and HTTP cache cleared. Offline reopen checks the same inventory, service worker and last position. The cellular simulation uses 55 ms latency, 2 MB/s down, 1 MB/s up, no receipt and no response from the public Kai endpoint.

## Outcome and scope

The [preceding comparison](2026-12-30-steady-startup.md) counted 20 estimated missed callbacks on the code now committed as `57e5b317`. That build produced 38 in the fresh baseline. The update produced 10, down 74% in this comparison. Of 26 launches, 2 → 18 had no misses. Counts before controls were 26 → 7, across the reveal 3 → 0, and in the first playable second 9 → 3. These are browser callbacks on a single machine. A guarantee of uninterrupted frames on every device would exceed this evidence.

Cold controls improved by 3.5 ms in the combined data. The two four-round batches disagreed on the direction of the difference (710.5 → 722.5 ms and 704 → 687 ms), so this is not a consistent cold-start win. The identity-to-snapshot stage alone took 117.5 → 118 ms on cold restores. Offline controls improved in both batches. Cold and offline first-touch medians each improved by 0.5 ms. Individual input times use millisecond rounding. Comparing with the older 681 ms cold controls and 7 ms offline touch in the previous report, both historical targets remain open.

One offline launch on each build exceeded 50 ms between callbacks. The worst delivery gap went from 74 to 67 ms. The updated gap began 95 ms before controls appeared, during scene preparation. The three remaining first-second misses all came from offline reopens and preceded the first touch. No first-playable-second delivery interval exceeded 50 ms. No test suppresses late callbacks or uses provisional geometry to report readiness.

## Startup

Times are in milliseconds. Controls, first movement from navigation and touch to redraw are medians. The last four columns show the worst frame interval and count over 50 ms during opening and during the first playable second. Each cell compares the reference with the update.

| Case | Pairs | Controls | First movement | Touch | Worst opening | Opening >50 | Worst playable | Playable >50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| New local game | 8 | 618.5 → 618.5 | 679 → 675 | 8.5 → 8.5 | 41 → 42 | 0 → 0 | 50 → 28 | 0 → 0 |
| Restored cold | 8 | 705 → 701.5 | 761.5 → 758 | 10.5 → 10 | 50 → 45 | 0 → 0 | 34 → 30 | 0 → 0 |
| Restored offline | 8 | 508.5 → 493 | 569 → 545 | 8 → 7.5 | 74 → 67 | 1 → 1 | 28 → 31 | 0 → 0 |
| Simulated cellular | 2 | 1973 → 1953.5 | 2024.5 → 1993.5 | 10 → 9 | 38 → 37 | 0 → 0 | 43 → 20 | 0 → 0 |

## Gameplay

Map opening and closing uses animation frame intervals because the world may stop rendering while covered. The table shows the largest per-run 95th percentile, the worst single interval and counts across all runs. Times are in milliseconds.

| Activity | Pairs | p95 | Worst | >50 | >100 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walk, sprint and turn | 3 | 18 → 18 | 52 → 29 | 1 → 0 | 0 → 0 |
| Return and repeat | 3 | 17 → 17 | 18 → 18 | 0 → 0 | 0 → 0 |
| Open and close map | 3 | 18 → 18 | 24 → 20 | 0 → 0 | 0 → 0 |

[Keyboard runs](2026-12-30-stride-keyboard.csv) used a 1366 × 768 desktop viewport, 13 alternating arrow keys per run, two runs per build and an independent profile per run. The frame sample begins after the first playable second.

| Input | Pairs | Median key to redraw | Worst key to redraw | Worst frame | Frames >50 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Focused D-pad | 2 | 4 → 4 | 9 → 8 | 22 → 22 | 0 → 0 |

[Alternating touch and mouse samples](2026-12-30-stride-presses.csv) include the first press and subsequent direction changes. The same 13 inputs ran twice per device and build. Neither build missed a callback in the measured keyboard, touch or mouse windows.

| Input | Presses per build | Median to redraw | Worst to redraw | Worst frame |
| --- | ---: | ---: | ---: | ---: |
| Mobile touch | 26 | 4 → 4 | 10 → 8 | 30 → 26 |
| Desktop mouse | 26 | 5 → 4 | 9 → 8 | 33 → 29 |

## Browser refresh intervals

The table uses the timestamps supplied by requestAnimationFrame. It estimates missed callbacks from gaps rounded to the nearest multiple of 16.67 ms, assuming 60 Hz. This also counts individual misses below 50 ms. It cannot measure how many distinct frames the panel displayed. A compositor animation may continue through a main-thread gap. The first opening sample starts at the first callback. Each activity is bounded separately so the deliberate suspension is excluded.

| Activity | Pairs | Sampled intervals | Intervals with misses | Estimated missed callbacks |
| --- | ---: | ---: | ---: | ---: |
| new launch | 8 | 262 → 268 | 10 → 3 | 10 → 3 |
| new play | 8 | 471 → 475 | 2 → 0 | 4 → 0 |
| cold launch | 8 | 296 → 310 | 8 → 1 | 8 → 1 |
| cold play | 8 | 479 → 475 | 3 → 0 | 3 → 0 |
| offline launch | 8 | 218 → 208 | 5 → 1 | 6 → 2 |
| offline play | 8 | 480 → 481 | 1 → 3 | 1 → 3 |
| no-head launch | 2 | 202 → 202 | 2 → 1 | 2 → 1 |
| no-head play | 2 | 118 → 118 | 1 → 0 | 1 → 0 |
| open | 3 | 600 → 715 | 1 → 0 | 2 → 0 |
| resume | 3 | 700 → 700 | 0 → 0 | 0 → 0 |
| map | 3 | 151 → 151 | 0 → 0 | 0 → 0 |
| keyboard | 2 | 431 → 427 | 0 → 0 | 0 → 0 |

Counting the interval across the controls reveal separately gives 3 → 0 additional estimated misses across all launches. The opening and first-second rows include only intervals entirely within each window.

## What changed

The outdoor renderer yields through the existing first HUD paint before context creation. Static WebP textures use the browser’s asynchronous bitmap decoder with equivalent orientation and alpha. If unsupported, the original image loader remains available. The image upload and world readiness rules still use Three’s real renderer. Companion membership checks no longer rebuild full lists when only work fatigue or XP changes and the roster contains no dead conditions. Admission, retained history, vitality and retirement checks are unchanged. The companion switcher also reuses unchanged rendering and a stable button reference.

## Launch breakdown

The arrows compare the reference with the update. Estimated misses combine opening, the interval spanning controls and the first playable second. Other columns are medians in ms, except the last, which is a maximum. The input measurement starts at event delivery. Position is the first observed minimap change. Redraw is the next WebGL draw submission, so display scanout and physical touchscreen latency are outside this test.

| Case | Misses | Navigation to draw | Draw to controls | Touch to position | Position to draw | Touch to draw | Worst touch to draw |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| new | 14 → 3 | 609 → 608 | 11.5 → 10 | 4.5 → 4.5 | 4 → 4 | 8.5 → 8.5 | 11 → 9 |
| cold | 12 → 1 | 697 → 693 | 9 → 9 | 5 → 5 | 5 → 5 | 10.5 → 10 | 11 → 11 |
| offline | 9 → 5 | 496.5 → 483 | 15 → 10.5 | 4 → 3.5 | 4 → 4 | 8 → 7.5 | 8 → 9 |
| no-head | 3 → 1 | 1955.5 → 1936.5 | 17.5 → 17 | 5.5 → 5.5 | 4.5 → 3.5 | 10 → 9 | 10 → 10 |
| all | 38 → 10 | 612 → 616.5 | 11.5 → 9.5 | 5 → 4.5 | 4 → 4 | 9 → 9 | 11 → 11 |

## Travel and gathering

[Simultaneous travel and camera movement](2026-12-30-stride-travel.csv) had a worst draw gap of 40.54 → 24.97 ms. Draw gaps above 50 ms totaled 0 → 0. Estimated missed callbacks totaled 2 → 0. These runs cover one pair per new, restored and offline case.

[Field tests](2026-12-30-stride-field.csv) include a matched bond action after gathering and a reopen check. Times are in ms. Each material had three matched trials in fresh profiles with alternating build order. The companion action is measured separately. Credit starts before the automation tap and includes delivery time.

| Action | Pairs | Median credit | Median touch | Worst touch | Worst draw gap | Gaps >50 | Misses |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| timber | 3 | 103 → 102 | 10 → 7 | 17 → 8 | 28 → 28 | 0 → 0 | 0 → 0 |
| stone | 3 | 96 → 85 | 8 → 7 | 8 → 9 | 33 → 23 | 0 → 0 | 0 → 0 |
| hay | 3 | 78 → 78 | 7 → 6 | 7 → 7 | 35 → 33 | 0 → 0 | 0 → 0 |
| bond | 9 | — | 4 → 5 | 5 → 6 | 29 → 27 | 0 → 0 | 0 → 0 |

All 18 resource gains across the two builds were retained on reopen. The stone maximum rose by 1 ms and the median follow-up bond response rose by 1 ms. The small sample sizes limit conclusions about those tails. The slowest offline first touch also rose from 8 to 9 ms. Pooling all launch types, median controls went from 623 to 627 ms and median first movement went from 682 to 679 ms.

## Offline route check

An additional same-direction stress test stopped advancing on the fifth offline reopen. Both builds reached the same slope near X 6207, Z −34879. The HUD showed the climbing restriction and both continued to draw during the press. Reversing direction moved both players back to X 6199, Z −34874 with a redraw after 6 ms. Ten further alternating-direction offline reopens on the updated build retained the 1,000-card inventory and last position and responded in 6–10 ms. These diagnostic runs used extra tracing and are excluded from the paired tables. They also recorded occasional missed callbacks around the first draw.

## Rendering and recovery checks

Both production builds used a 487 × 1055 world buffer. The launch medians were 147,412 triangles, 100 draw submissions and 53 programs on each build. They delivered 44 initial JavaScript files, totaling 7,710,339 → 7,711,220 bytes uncompressed. No change was made to resolution, rig, terrain density, character speed, camera, credit rules or Kai.

A [separate texture probe](2026-12-30-stride-textures.csv) compared actual image uploads to the bundled originals using WebGL2 sRGB texture readback. Every byte matched for cloth, leather, limestone and fur (1,835,008 bytes total) in all three modes. Scales were also present on the updated creature and matched all 262,144 bytes. Companion appearances differ between fresh profiles. Calling WebGL to upload the four common images took 9.10 ms on the reference, 0.30 ms on the update and 8.94 ms with bitmap support deliberately unavailable. These are single-run main-thread submission times and exclude image decoding, network time, GPU completion and scanout. This diagnostic runs separately because pixel readback synchronizes the GPU.

All simultaneous travel cases dispatched 360 two-touch movements. The updated cold run delivered them in 6.07 seconds versus 12.06 seconds in the reference, so that pair had different sampling durations. Both cold runs recorded 354 distinct headings. New and offline runs lasted about 12 seconds per build. One offline ledger pair had a worst callback interval of 30.0 → 18.6 ms with zero estimated misses. Returning to the world took 37.0 → 40.3 ms.

## Local qualification

The release suite completed with 5,946 passing tests and three skipped sealing tests. The build emitted circular chunk warnings. The extra stone and hay repetition option was added to the browser harness after the release suite and exercised separately. The browser check covered simultaneous two-thumb gestures, steering, release, stance and cancellation. When a diagnostic forced perpetual shader pending status, the normal renderer drew the world and responded to a press in 8 ms. CI, deployment, live service behavior and physical handset performance were not verified.

## Reproduction

Use separate production builds on ports 3272 (reference) and 3271 (candidate) and a local installation of Playwright with Chrome.

```sh
node scripts/benchmark-first-movement.cjs strideLaunch 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs strideRepeat 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs strideNet 2 --no-head --cellular --compare --fixed-hold
node scripts/benchmark-opening-orbit.cjs 3
node scripts/benchmark-first-movement.cjs strideTravel 1 --compare --travel
node scripts/benchmark-first-movement.cjs strideLedger 1 --compare --ledger --fixed-hold
node scripts/benchmark-motion-browser.cjs 2 --keyboard
node scripts/benchmark-motion-browser.cjs 2
node scripts/benchmark-action-pad.cjs
node scripts/prepare-gameplay-soak.mjs --gather
node scripts/benchmark-field-actions.cjs --compare
node scripts/benchmark-field-actions.cjs --repeat-timber
node scripts/benchmark-field-actions.cjs --repeat-stone-hay
node scripts/benchmark-opening-textures.cjs
```

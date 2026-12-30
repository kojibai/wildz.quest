# Wildz startup, continuous input and gathering

Local Chrome 159.0.8154.113 production comparison against `c9154833` on the same machine. A mobile viewport of 390 × 844 at device scale 2 uses actual WebGL and touch input. Each round alternates which build goes first. Two four-round batches use a new browser process per batch. Both batches count in full. The [launch data](2026-12-30-steady-runs.csv) includes the individual measurements. External product reads are unavailable. Cold restore uses a 1,000-card account imported through the browser, with service workers and HTTP cache cleared. Offline reopen checks the same inventory, service worker and last position. The cellular simulation uses 55 ms latency, 2 MB/s down, 1 MB/s up, no receipt and no response from the public Kai endpoint.

## Outcome

The [previous qualification](2026-12-30-pacing-startup.md) measured 38 missed animation callbacks. The fresh reference had 42 across the same 26 launches. The update had 20, a 52% decrease. The breakdown was 28 → 16 before controls appeared, 3 → 1 across reveal and 11 → 3 during the first playable second. Seven reference launches and twelve updated launches had no misses. Neither build had a callback delivery gap above 50 ms in these launch windows.

Median time to first WebGL submission rose 35 ms. The interval from that submission to controls fell 12 ms. Across all launches the median from position update to input redraw rose from 4 to 5 ms, and the worst touch to redraw rose from 12 to 13 ms. Overall, cold controls took 22 ms longer and cold first movement took 24 ms longer. Offline controls came up 8.5 ms sooner. First touch to redraw was 1 ms slower on both cold and offline restores. The combined median stayed at 9 ms. New-game first movement improved 29.5 ms. Medians of separate intervals need not sum to the median total.

These timings cover a single machine. Browser scheduling and scene contents vary. The runs do not establish a sub-millisecond improvement, a device-independent frame rate or a zero-miss launch.

## Startup

Times are in milliseconds. Controls, first movement from navigation and touch to redraw are medians. The last four columns show the worst frame interval and count over 50 ms during opening and during the first playable second. Each cell compares the reference with the update.

| Case | Pairs | Controls | First movement | Touch | Worst opening | Opening >50 | Worst playable | Playable >50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| New local game | 8 | 620.5 → 613.5 | 699 → 669.5 | 9 → 9.5 | 41 → 40 | 0 → 0 | 49 → 30 | 0 → 0 |
| Restored cold | 8 | 681 → 703 | 738.5 → 762.5 | 10 → 11 | 42 → 41 | 0 → 0 | 30 → 30 | 0 → 0 |
| Restored offline | 8 | 505 → 496.5 | 553 → 543.5 | 7 → 8 | 35 → 39 | 0 → 0 | 28 → 28 | 0 → 0 |
| Simulated cellular | 2 | 1947.5 → 1956 | 2001.5 → 1998.5 | 9 → 8 | 37 → 36 | 0 → 0 | 36 → 27 | 0 → 0 |

## Gameplay

Map opening and closing uses animation frame intervals because the world may stop rendering while covered. The table shows the largest per-run 95th percentile, the worst single interval and counts across all runs. Times are in milliseconds.

| Activity | Pairs | p95 | Worst | >50 | >100 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walk, sprint and turn | 3 | 18 → 17 | 54 → 28 | 1 → 0 | 0 → 0 |
| Return and repeat | 3 | 17 → 17 | 21 → 18 | 0 → 0 | 0 → 0 |
| Open and close map | 3 | 20 → 18 | 27 → 21 | 0 → 0 | 0 → 0 |

[Keyboard runs](2026-12-30-steady-keyboard.csv) used a 1366 × 768 desktop viewport, 13 alternating arrow keys per run, two runs per build and an independent profile per run. The frame sample begins after the first playable second.

| Input | Pairs | Median key to redraw | Worst key to redraw | Worst frame | Frames >50 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Focused D-pad | 2 | 5 → 5 | 9 → 8 | 23 → 24 | 0 → 0 |

[Alternating input tests](2026-12-30-steady-presses.csv) used two independent sessions per input and build, with 13 direction changes per session. They include the first press. Frame statistics start one second after controls appear. Both builds had zero estimated misses for the sampled keyboard, touch and mouse windows. Touch and mouse medians moved by half a millisecond in opposite directions. Individual events use millisecond rounding.

| Input | Presses per build | Median to redraw | Worst to redraw | Worst frame |
| --- | ---: | ---: | ---: | ---: |
| Touch | 26 | 4 → 4.5 | 10 → 9 | 23 → 32 |
| Mouse | 26 | 4.5 → 4 | 8 → 9 | 29 → 24 |

## Browser refresh intervals

The table uses the timestamps supplied by requestAnimationFrame. It estimates missed callbacks from gaps rounded to the nearest multiple of 16.67 ms, assuming 60 Hz. This also counts individual misses below 50 ms. It cannot measure how many distinct frames the panel displayed. A compositor animation may continue through a main-thread gap. The first opening sample starts at the first callback. Each activity is bounded separately so the deliberate suspension is excluded.

| Activity | Pairs | Sampled intervals | Intervals with misses | Estimated missed callbacks |
| --- | ---: | ---: | ---: | ---: |
| new launch | 8 | 254 → 255 | 14 → 8 | 14 → 8 |
| new play | 8 | 470 → 479 | 2 → 1 | 4 → 1 |
| cold launch | 8 | 289 → 302 | 10 → 7 | 10 → 7 |
| cold play | 8 | 477 → 476 | 6 → 2 | 6 → 2 |
| offline launch | 8 | 223 → 223 | 1 → 1 | 1 → 1 |
| offline play | 8 | 478 → 474 | 0 → 0 | 0 → 0 |
| no-head launch | 2 | 198 → 202 | 3 → 0 | 3 → 0 |
| no-head play | 2 | 118 → 119 | 1 → 0 | 1 → 0 |
| open | 3 | 719 → 731 | 2 → 0 | 3 → 0 |
| resume | 3 | 703 → 701 | 0 → 0 | 0 → 0 |
| map | 3 | 152 → 155 | 0 → 0 | 0 → 0 |
| keyboard | 2 | 436 → 431 | 0 → 0 | 0 → 0 |

Counting the interval across the controls reveal separately gives 3 → 1 additional estimated misses across all launches. The opening and first-second rows include only intervals entirely within each window.

## What changed

The game initializes the already bundled world reducer, ownership module and market code in smaller steps. The explorer reuses its mesh tree across movement while frame callbacks still drive the pose. The minimap caches landmark locations in the current world origin and projects the moving player on every update.

The outdoor scene requests the existing full-resolution textures earlier. Each ready image gets an upload task before the first render if the same renderer is still active. Shader setup uses Three’s location cache only after a positive GPU completion result. The full first draw still controls readiness. The render resolution, animation, terrain, travel speed, account validation and Kai source are unchanged.

Both builds used a 487 × 1055 WebGL buffer. The launch medians were 147,412 triangles, 100 draw submissions and 53 linked programs on each build. The game bundles each contained 44 initial JavaScript files, totaling 7,706,804 → 7,710,339 bytes before compression. The new-game samples have different explorers and companions. Desktop jump captures showed the pose, equipment, weather and terrain in both builds. These counts check rendering workload and cannot establish visual identity by themselves.

A separate WebGL diagnostic found a roughly 10 ms group of image uploads near the first playable frame. In three updated diagnostic launches these uploads occurred about 200 ms before the controls appeared. Upload tasks can still run close together. Several remaining misses occurred in that earlier interval. Exploratory tests with one upload per paint, a two-millisecond budget, and idle callbacks did not reliably reduce misses. The diagnostic and experimental runs are separate from the paired measurements.

## Launch breakdown

The arrows compare the reference with the update. Estimated misses combine opening, the interval spanning controls and the first playable second. Other columns are medians in ms, except the last, which is a maximum. The input measurement starts at event delivery. Position is the first observed minimap change. Redraw is the next WebGL draw submission, so display scanout and physical touchscreen latency are outside this test.

| Case | Misses | Navigation to draw | Draw to controls | Touch to position | Position to draw | Touch to draw | Worst touch to draw |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| new | 20 → 9 | 602.5 → 604 | 20 → 10.5 | 5 → 5 | 4 → 4 | 9 → 9.5 | 10 → 13 |
| cold | 16 → 9 | 659.5 → 694.5 | 21 → 9 | 5 → 5.5 | 5 → 5 | 10 → 11 | 12 → 11 |
| offline | 1 → 2 | 487 → 489.5 | 15 → 8 | 3 → 4 | 4 → 4.5 | 7 → 8 | 8 → 10 |
| no-head | 5 → 0 | 1928 → 1938 | 19.5 → 18 | 4.5 → 4.5 | 4.5 → 3.5 | 9 → 8 | 9 → 8 |
| all | 42 → 20 | 605 → 605.5 | 19 → 9 | 4.5 → 5 | 4 → 5 | 9 → 9 | 12 → 13 |

## Travel and gathering

[Simultaneous travel and camera movement](2026-12-30-steady-travel.csv) had a worst draw gap of 46.39 → 29.87 ms. Draw gaps above 50 ms totaled 0 → 0. Estimated missed callbacks totaled 2 → 1. These runs cover one pair per new, restored and offline case.

[Field tests](2026-12-30-steady-field.csv) include a matched bond action after gathering and a reopen check. Times are in ms. Each timber trial used a fresh profile.

| Action | Pairs | Median credit | Median touch | Worst touch | Worst draw gap | Gaps >50 | Misses |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| timber | 3 | 97 → 88 | 8 → 8 | 11 → 16 | 31 → 33 | 0 → 0 | 0 → 0 |
| stone | 1 | 92 → 94 | 8 → 7 | 8 → 7 | 31 → 22 | 0 → 0 | 0 → 0 |
| hay | 1 | 94 → 82 | 7 → 7 | 7 → 7 | 31 → 29 | 0 → 0 | 0 → 0 |
| bond | 5 | — | 4 → 4 | 5 → 5 | 20 → 25 | 0 → 0 | 0 → 0 |


One offline ledger pair had a 32.6 → 18.6 ms worst callback gap and took 40.3 → 40.0 ms to resume. Neither run missed a callback. All ten material trials retained their credit after reopening. The slowest timber press took 5 ms longer on the update. Worst timber draw spacing grew 2 ms, and stone credit took 2 ms longer. The small field sample cannot establish a stable change in these tails.

## Local checks

The local `pnpm release:check` suite completed with 5,943 passing tests and three skipped sealing tests. The build emitted circular chunk warnings. The two-thumb gesture, steering, cancellation and release exercise passed. With a simulated driver that never reported completion, the game drew real geometry before revealing controls and accepted a touch with an 8 ms redraw. No remote CI, deployment, live service verification or physical handset testing was performed.

## Reproduction

Use separate production builds on ports 3272 (reference) and 3271 (candidate) and a local installation of Playwright with Chrome.

```sh
node scripts/benchmark-first-movement.cjs steadyLaunch 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs steadyRepeat 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs steadyNet 2 --no-head --cellular --compare --fixed-hold
node scripts/benchmark-opening-orbit.cjs 3
node scripts/benchmark-first-movement.cjs steadyTravel 1 --compare --travel
node scripts/benchmark-first-movement.cjs steadyLedger 1 --compare --ledger --fixed-hold
node scripts/benchmark-motion-browser.cjs 2 --keyboard
node scripts/benchmark-motion-browser.cjs 2
node scripts/benchmark-action-pad.cjs
node scripts/prepare-gameplay-soak.mjs --gather
node scripts/benchmark-field-actions.cjs --compare
node scripts/benchmark-field-actions.cjs --repeat-timber
```

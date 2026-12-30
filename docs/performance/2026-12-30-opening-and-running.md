# Wildz opening, camera and running measurements

The reference was fed5002a. Both Next production previews ran locally with the same Chrome 159.0.8154.113, a 390 × 844 CSS viewport, touch input and DPR 2. The browser blocked external services. The samples include browser scheduling and do not measure the panel's physical refresh.

## Findings and limitations

Across 14 paired launches including simulated cellular, callback gaps longer than 50 ms before controls appeared fell from 34 to 2. The worst gap fell from 105 to 53 ms. During the first playable second there were no gaps over 50 ms on the update. There was one estimated missed refresh at the start of play in a new game. No refresh miss was measured in the separate walk, sprint, camera, resume or map samples on the updated build. A stall-free launch has not been established.

Cold restore took 13.5 ms longer to show controls on median. Median keyboard redraw increased by 1 ms. Median offline movement increased by 0.5 ms and the simulated cellular launch reached movement 37.5 ms earlier. These small samples do not establish a speedup on every device. There was no physical phone, hosted deployment or live account measurement.

Chrome's long-animation-frame trace and CPU profile during diagnosis showed back-to-back imports, inventory digest continuations and terrain generation before the HUD mount. The local checks and the unanswered remote Kai case exercise different conditions. Neither requires changing the SDK clock.

## Launch and input

The game entry requests 67 → 44 JavaScript files per Next's app build manifest. The summed decoded files are 7,696,454 → 7,697,149 bytes. The optimization combines deliveries that share the same public page, runtime and lazy consumers. No game asset resolution changed.

The signed test receipt and a 1,000-card Vault were loaded through the existing benchmark. Each pair alternated which version launched first. Each cold launch retained the owner's local database and keys after clearing the disposable service worker and shell. Offline reopening required an active worker, the full inventory count and the previous position. The benchmark measures the controls appearing after an actual scene draw, then the first WebGL submission following continuous map movement. The [individual runs](2026-12-30-opening-runs.csv) include every launch in this comparison. Callback delivery gaps are rounded to the nearest millisecond, so the over-16.67 ms columns also include ordinary 17 ms callbacks. Use the timeline estimates below for missed refreshes.

On visible launches, the shell yields through paint around expensive module evaluation. A timer bounds the wait if animation frames stop. React can yield after generating opening terrain, before mounting the rest of the campaign. Three can upload small live data textures while shader links are outstanding. The first full scene draw still controls when the HUD becomes interactive. A separate network sample used Chrome's 55 ms latency, 2 MB/s download and 1 MB/s upload emulation with no stored receipt and no response to the public Kai request.

Times are in milliseconds. Controls, first movement from navigation and touch to redraw are medians. The last four columns show the worst frame interval and count over 50 ms during opening and during the first playable second. Each cell compares the reference with the update.

| Case | Pairs | Controls | First movement | Touch | Worst opening | Opening >50 | Worst playable | Playable >50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| New local game | 4 | 644 → 648 | 705.5 → 709 | 9.5 → 9.5 | 99 → 49 | 12 → 0 | 56 → 33 | 1 → 0 |
| Restored cold | 4 | 695.5 → 709 | 758.5 → 772.5 | 10 → 10 | 99 → 53 | 13 → 1 | 29 → 31 | 0 → 0 |
| Restored offline | 4 | 514 → 513 | 565.5 → 566 | 7 → 7.5 | 79 → 39 | 4 → 0 | 27 → 26 | 0 → 0 |
| Simulated cellular | 2 | 2030 → 1994 | 2083.5 → 2046 | 8 → 8.5 | 105 → 53 | 5 → 1 | 41 → 28 | 0 → 0 |

A separate injected failure kept the parallel shader completion query pending in Chrome. The reference made 468 probes with no draw within the 4.2-second observation window after shader linking started. The update ended optional polling after two seconds, drew 154,331 triangles via the normal renderer and showed controls 2,734 ms from navigation. The first movement redraw followed touch by 8 ms. This test covers a driver that reports pending indefinitely, with an otherwise usable renderer.

## Local Vault frame intervals

A diagnostic trace on the intermediate build located 14 successive scheduler continuations in the inventory digest before the next paint. The same pattern occurred offline with the local receipt. The restored inventory now offers a paint after 20 ms at an existing batch boundary. A timer releases the continuation if frames stop. Admission still checks the full ordered inventory against the same authenticated head. No Kai time, receipt, proof rule or source selection changed.

Each entry is the worst animation frame interval in one launch between the local identity and local snapshot stages, in milliseconds. The intermediate build already had the module scheduling changes. Intervals are assigned by their start time. The last 53 ms cold interval started 1 ms before the snapshot mark and includes terrain and HUD work after that mark.

| Restore | Reference | Intermediate | Updated |
| --- | --- | --- | --- |
| cold | 78, 80, 80, 79 | 84, 80, 80, 81 | 35, 34, 37, 53 |
| offline | 76, 77, 78, 79 | 81, 78, 78, 78 | 36, 35, 35, 34 |

## Simultaneous movement and camera

The orbit test starts walking as soon as the world opens, adds an orbit with a second finger, then extends the pad to a full run. It repeats after pagehide, 900 ms of browser lifecycle suspension and pageshow. Headless Chrome did not emit the normal tab-switch visibility events, so this is a simulated return. The test checks that both the heading and map coordinates change. Frame gaps here are intervals between WebGL submissions on distinct animation frames.

Map opening and closing uses animation frame intervals because the world may stop rendering while covered. The table shows the largest per-run 95th percentile, the worst single interval and counts across all runs. Times are in milliseconds.

| Activity | Pairs | p95 | Worst | >50 | >100 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walk, sprint and turn | 3 | 18 → 18 | 44 → 20 | 0 → 0 | 0 → 0 |
| Return and repeat | 3 | 17 → 18 | 18 → 19 | 0 → 0 | 0 → 0 |
| Open and close map | 3 | 18 → 20 | 21 → 23 | 0 → 0 | 0 → 0 |

Keyboard runs used a 1366 × 768 desktop viewport, 13 alternating arrow keys per run, two runs per build and an independent profile per run. The frame sample begins after the first playable second.

| Input | Pairs | Median key to redraw | Worst key to redraw | Worst frame | Frames >50 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Focused D-pad | 2 | 4 → 5 | 9 → 9 | 23 → 24 | 0 → 0 |

## Browser refresh intervals

The table uses the timestamps supplied by requestAnimationFrame. It estimates missed callbacks from gaps rounded to the nearest multiple of 16.67 ms, assuming 60 Hz. This also counts individual misses below 50 ms. It cannot measure how many distinct frames the panel displayed. A compositor animation may continue through a main-thread gap. The first opening sample starts at the first callback. Each activity is bounded separately so the deliberate suspension is excluded.

| Activity | Pairs | Sampled intervals | Intervals with misses | Estimated missed callbacks |
| --- | ---: | ---: | ---: | ---: |
| new launch | 4 | 106 → 121 | 17 → 16 | 31 → 16 |
| new play | 4 | 236 → 240 | 2 → 1 | 3 → 1 |
| cold launch | 4 | 110 → 136 | 18 → 17 | 38 → 17 |
| cold play | 4 | 239 → 238 | 0 → 0 | 0 → 0 |
| offline launch | 4 | 100 → 107 | 7 → 8 | 13 → 8 |
| offline play | 4 | 238 → 238 | 0 → 0 | 0 → 0 |
| no-head launch | 2 | 197 → 202 | 8 → 6 | 15 → 6 |
| no-head play | 2 | 117 → 118 | 1 → 0 | 1 → 0 |
| open | 3 | 710 → 711 | 1 → 0 | 1 → 0 |
| resume | 3 | 700 → 701 | 0 → 0 | 0 → 0 |
| map | 3 | 151 → 152 | 0 → 0 | 0 → 0 |

## Walking and running

The full walk still travels 1.352 m/s. A step covers 60 cm instead of 42 cm, about 135 steps per minute instead of 193. The raised thigh pivots and trouser seam let the legs separate higher. The 60 Hz walking sample showed peak ankle separation of 43.3 → 58.7 cm. Mean near-ground drift was 5.3 → 4.0 mm and peak drift was 34.2 → 31.4 mm. Head height range changed from 13.3 to 38.1 mm and peak absolute second difference went from 0.8 to 1.3 mm per frame squared. The longer walk has more weight transfer.

At full pad travel on unobstructed level ground the movement controller now covers 8.04672 metres per second. One full cycle covers 4.52 metres in two steps. This is approximately 214 steps per minute at full speed, compared with 212 at 15 mph. The previous walking and jogging speeds through 75% travel, fatigue limit and collision checks still apply.

The side-view comparison drives both rigs with their respective accepted distances at 60 Hz. At full speed, maximum ankle separation rose from 67.7 to 84.6 cm. On the same 105-frame flat-ground sample the peak absolute second difference in head height fell from 28.5 to 4.8 mm per frame squared. This measures vertical motion of the rig independently of frame timing. The mean absolute fore-aft ankle drift between consecutive near-ground samples fell from 21.0 to 13.1 mm. The worst such pair increased from 60.4 to 69.9 mm. The 45 mm ankle-height threshold includes heel roll and release. This is a proxy for contact, not a measurement of sole slip.

## Companion and trail checks

In the ledge regression the follower previously reversed direction 33 times. With two foothold checks and a remembered detour direction it reversed once and descended. The ordinary and cautious lead companions have more clearance on open ground. Enclosed spaces still use reachable fallback slots.

A mobile touch in the body of a natural Track offer fell through to the scene on the reference and triggered a terrain scan. With the expanded button, the same relative tap on a cavern suggestion set an 18 m HUD destination. The world map opened with the matching entrance at X −35, Z 38. The offer check used the production preview before the later scheduling and gait refinements.

## Scheduling experiment

A follow-up trial allowed 4 ms for the first paint and moved the terrain cache warmup from a separate React component to the snapshot continuation. Across four new, four cold and four offline launches it had four opening intervals above 50 ms and a worst interval of 58 ms. Its paired baseline had 28 such intervals and a worst interval of 102 ms. Cold controls appeared at 719.5 ms against 706.5 ms for that baseline. The selected version had one interval above 50 ms in the same 12 local cases. The trial was reverted. The main tables and CSV describe the selected version only.

## Reproduction

Serve the reference on 127.0.0.1 port 3272 and the candidate on 3271. Use the existing disposable Vault fixture and Playwright Chrome installation.

```sh
node scripts/benchmark-first-movement.cjs deep 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs netDeep 2 --no-head --cellular --compare --fixed-hold
node scripts/benchmark-opening-orbit.cjs 3
node scripts/benchmark-motion-browser.cjs 2 --keyboard
```

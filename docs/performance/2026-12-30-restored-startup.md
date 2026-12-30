# Wildz launch and frame timing

Local Chrome 159.0.8154.113 production comparison against `d5b2ffce` on the same machine. A mobile viewport of 390 × 844 at device scale 2 uses actual WebGL and touch input. Each round alternates which build goes first. Two four-round batches use a new browser process per batch. The second batch checks whether the offline difference in the first four pairs persists. Both batches count in full. The [launch data](2026-12-30-restored-runs.csv) includes the individual measurements. External product reads are unavailable. Cold restore uses a 1,000-card account imported through the browser, with service workers and HTTP cache cleared. Offline reopen checks the same inventory, service worker and last position. The cellular simulation uses 55 ms latency, 2 MB/s down, 1 MB/s up, no receipt and no response from the public Kai endpoint.

## Findings

Across 26 paired launches, gaps longer than 50 ms fell from five to zero. Two occurred during loading and three in the first playable second on the reference build. The worst observed gap fell from 58 to 44 ms. Estimated missed 60 Hz callbacks fell from 111 to 74, including the interval when controls appeared. There were still 66 during opening, six across the reveal and two during the first playable second.

Offline time to controls regressed by 18 ms on median. It rose from 499.5 to 518 ms in the first four pairs and from 508 to 515.5 ms in the second four. The offline miss count before controls also rose from nine to 14. Median new-game touch latency rose by 1 ms and keyboard latency by 0.5 ms. These small samples cannot establish universal frame timing or attribute the full difference to a single change.

## Startup

Times are in milliseconds. Controls, first movement from navigation and touch to redraw are medians. The last four columns show the worst frame interval and count over 50 ms during opening and during the first playable second. Each cell compares the reference with the update.

| Case | Pairs | Controls | First movement | Touch | Worst opening | Opening >50 | Worst playable | Playable >50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| New local game | 8 | 664 → 631.5 | 728 → 712.5 | 9 → 10 | 52 → 43 | 1 → 0 | 58 → 32 | 2 → 0 |
| Restored cold | 8 | 711 → 700 | 780 → 758 | 10 → 10 | 53 → 44 | 1 → 0 | 31 → 33 | 0 → 0 |
| Restored offline | 8 | 499.5 → 517.5 | 550 → 564.5 | 7.5 → 7 | 40 → 38 | 0 → 0 | 30 → 28 | 0 → 0 |
| Simulated cellular | 2 | 2055 → 2007.5 | 2109.5 → 2062.5 | 10.5 → 8.5 | 50 → 41 | 0 → 0 | 51 → 27 | 1 → 0 |

## Gameplay

Map opening and closing uses animation frame intervals because the world may stop rendering while covered. The table shows the largest per-run 95th percentile, the worst single interval and counts across all runs. Times are in milliseconds.

| Activity | Pairs | p95 | Worst | >50 | >100 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walk, sprint and turn | 3 | 18 → 18 | 44 → 28 | 0 → 0 | 0 → 0 |
| Return and repeat | 3 | 17 → 17 | 22 → 18 | 0 → 0 | 0 → 0 |
| Open and close map | 3 | 17 → 18 | 21 → 21 | 0 → 0 | 0 → 0 |

Keyboard runs used a 1366 × 768 desktop viewport, 13 alternating arrow keys per run, two runs per build and an independent profile per run. The frame sample begins after the first playable second.

| Input | Pairs | Median key to redraw | Worst key to redraw | Worst frame | Frames >50 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Focused D-pad | 2 | 4 → 4.5 | 10 → 8 | 23 → 23 | 0 → 0 |

## Browser refresh intervals

The table uses the timestamps supplied by requestAnimationFrame. It estimates missed callbacks from gaps rounded to the nearest multiple of 16.67 ms, assuming 60 Hz. This also counts individual misses below 50 ms. It cannot measure how many distinct frames the panel displayed. A compositor animation may continue through a main-thread gap. The first opening sample starts at the first callback. Each activity is bounded separately so the deliberate suspension is excluded.

| Activity | Pairs | Sampled intervals | Intervals with misses | Estimated missed callbacks |
| --- | ---: | ---: | ---: | ---: |
| new launch | 8 | 247 → 254 | 31 → 20 | 34 → 21 |
| new play | 8 | 475 → 475 | 3 → 0 | 5 → 0 |
| cold launch | 8 | 275 → 282 | 37 → 26 | 38 → 27 |
| cold play | 8 | 477 → 479 | 0 → 1 | 0 → 1 |
| offline launch | 8 | 215 → 218 | 9 → 14 | 9 → 14 |
| offline play | 8 | 479 → 477 | 0 → 1 | 0 → 1 |
| no-head launch | 2 | 200 → 200 | 9 → 4 | 11 → 4 |
| no-head play | 2 | 118 → 120 | 1 → 0 | 2 → 0 |
| open | 3 | 714 → 714 | 1 → 0 | 1 → 0 |
| resume | 3 | 700 → 700 | 0 → 0 | 0 → 0 |
| map | 3 | 152 → 150 | 0 → 0 | 0 → 0 |
| keyboard | 2 | 431 → 430 | 0 → 0 | 0 → 0 |

Counting the interval across the controls reveal separately gives 12 → 6 additional estimated misses across all launches. The opening and first-second rows include only intervals entirely within each window. The CSV records rounded callback gaps separately. Its over-16.67 ms counts include ordinary intervals rounded to 17 ms.

## Work removed

The owner-bound inventory already has final card IDs. Restore skips the forward and reverse ID tables when no reissue took place. It creates the set of occupied creature names only when rebuilding an encounter identity. Carried history, receipt checks, the authenticated inventory digest, and saved position still use the same readers.

The renderer now prepares the graphics library separately from world components. The loading screen can paint after checkpoint and terrain work, before the HUD mounts. This includes a warm terrain lookup because the checkpoint may have filled the cache in the same frame. The renderer starts common terrain and animated hand programs during scene assembly. Arena, showcase, grove, wing and marking variants use the opening scene's feature choices. Empty ecology and grove groups skip geometry and material creation.

An intermediate build prepared 62 programs on the cold restored route. A trace identified four arena programs, three grove programs, a building and a creature marking that it released without using. The CSV counts WebGL link calls and programs deleted before the first draw on both final previews. It also records draw calls, submitted triangles and buffer size. Each fresh profile can have different initial creature traits. The restored route is the controlled visual comparison. Programs deleted before drawing fell from 15 to one across all launches. The remaining deletion occurred in the cellular simulation. This count cannot identify every unused program retained by Three.

All mobile launches used a 487 × 1,055 buffer. The restored cold scene issued 98 draws and 137,068 triangles in both builds. Offline it issued 103 draws and 148,996 triangles. These counts check the amount of work submitted. They do not prove identical pixels. There are no changes to gait, travel speed, wing placement, camera, shadows or resolution settings.

A second intermediate build still had a 52 ms callback interval starting at the restored snapshot. It measured only terrain generation at mount. The final pass also covers the earlier checkpoint work and replaces plain actor shaders when markings are present.

## Scope

A separate fault injection kept the driver's optional shader-completion query pending. The bounded fallback submitted the scene with 150,403 triangles, showed controls in 2,731 ms and redrew 8 ms after input. This simulated driver failure is excluded from the normal startup medians. A working graphics driver is still required.

The release suite passed locally with 5,932 tests passing and three sealing tests skipped. Next reported circular dependencies between runtime chunks. CI, deployment, live services and physical phones were outside this local run. Resume dispatches page lifecycle events in Chrome. Actual process death, OS scheduling, GPU presentation and every possible scene are outside this measurement.

## Reproduction

Use separate production builds on ports 3272 (reference) and 3271 (candidate) and a local installation of Playwright with Chrome.

```sh
node scripts/benchmark-first-movement.cjs trim 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs repeatTrim 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs netTrim 2 --no-head --cellular --compare --fixed-hold
node scripts/benchmark-opening-orbit.cjs 3
node scripts/benchmark-motion-browser.cjs 2 --keyboard
```

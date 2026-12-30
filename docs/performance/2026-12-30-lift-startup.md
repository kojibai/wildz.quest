# Wildz restore and first movement

Reference build `4aa0a8d6` includes the [previous startup optimization](2026-12-30-stride-startup.md). All comparisons use local production builds on the same Mac, Chrome 159, WebGL and a 390 × 844 mobile viewport at device scale 2. Product service requests are unavailable. Each launch sequence starts with a fresh profile, imports the 1,000-card fixture, clears the shell and HTTP cache, restores the retained account, and reopens offline under its service worker. The browser checks inventory count, position continuity, movement and a real world draw. The separate cellular case withholds the time response, with 55 ms latency, 2 MB/s down and 1 MB/s up. Run order alternates.

## Changes

- Generate four static plant maps in a disposable worker during campaign preparation. If pixels are missing or late, the original generator supplies the map immediately. No game or account data goes to this worker.
- Project rock UVs and mineral color before triangle expansion. Move the site layer as a group and reuse distant site elements. Continue to evaluate approach, portal actions and physical distance on movement.
- Reject disjoint regions and terrain tiles in the local construction source query. Reuse projections from shared immutable obstacles. Availability, targeting and collection still read live state.
- While the renderer is compiling both depth and display passes, keep optional uniform queries and texture preparation out of the pending-link loop. The existing completion slice and real render still run. Single-pass warmup, context loss, fallback and the readiness signal remain intact.

## Diagnostics

The previous report saw 10 estimated misses across 26 launches with a 67 ms offline gap. A preliminary candidate with plant, site and resource changes still had three offline gaps above 50 ms in four pairs, with a 66 ms maximum. A trace showed shader preparation running immediately after a long scene commit. An earlier attempt to read completed programs during scene assembly had introduced a 57 ms main-thread task. That change was discarded. Deferring optional reads while other shaders were still compiling gave zero estimated misses in five instrumented alternating reopens at 60 Hz. These diagnostics informed the final shader change and are separate from paired production results.

A blank Chrome page switched to 33.3 ms intervals during this investigation. The same machine reported discharging while connected to power. The test kept the system settings unchanged. A page with a 30 Hz callback cadence cannot establish smooth 60 Hz gameplay.

## Fidelity and lookup checks

All 6,811,992 bytes of geometry attributes on 189 mountain surfaces and all 262,144 RGBA bytes on four generated plant maps matched the reference. The resource query returned identical ordered content for 8,836 entries across 1,287 sampled positions, including boundaries. Summed query time was 118.37 → 29.84 ms in that isolated run. This measures CPU work alone. The update leaves animation, camera, world units, collision rules, simulation rate, render resolution, proof and history intact.

## Paired production measurements

[Raw launch observations](2026-12-30-lift-runs.csv) include every completed pair. Times are in milliseconds. Controls and first movement are medians from navigation. Input is the median from event delivery through the first observed changed minimap crop to the next world draw submission. Physical display scanout is outside the measurement. Gaps cover opening through the first playable second. Callback timing uses the browser timestamp, distinct from elapsed delivery time.

| Scenario | Pairs | Controls | First movement | Input | Worst input | Worst gap | Gaps >50 ms | Estimated misses at observed rate | Fixed 60 Hz estimate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| new | 8 | 692.5 → 689 | 750.5 → 742 | 8.5 → 8.5 | 11 → 12 | 55 → 47 | 2 → 0 | 1 → 0 | 391 → 384 |
| cold | 8 | 828 → 817.5 | 889 → 875 | 10 → 10 | 11 → 11 | 57 → 54 | 7 → 4 | 0 → 0 | 420 → 416 |
| offline | 8 | 646.5 → 624 | 709 → 684.5 | 7 → 7 | 8 → 8 | 66 → 61 | 3 → 3 | 0 → 0 | 382 → 379 |
| no-head | 2 | 2037 → 2064.5 | 2095 → 2119.5 | 8.5 → 8 | 10 → 8 | 49 → 43 | 0 → 0 | 0 → 0 | 164 → 166 |
| all | 26 | 696.5 → 694.5 | 758 → 750.5 | 8.5 → 8 | 11 → 12 | 66 → 61 | 12 → 7 | 1 → 0 | 1357 → 1345 |


The old estimate rounds successive browser timestamps to the nearest multiple of 16.67 ms and counts the additional intervals. The observed-rate column uses the same formula with 33.33 ms for runs whose median timestamp spacing exceeded 25 ms. Neither count measures unique physical display frames. The CSV separates opening, the interval spanning the reveal and the first playable second.

## Where the gaps occurred

Blank-page callback spacing measured 33.3 ms both before and after the paired matrix. The reference missed one estimated callback at this cadence, the update zero. This cannot resolve the previous 10 misses under 60 Hz. At a fixed 60 Hz target the two sets fell short by 1,357 and 1,345 intervals respectively, largely because of browser pacing. The 26 pairs used two sets of four independent fresh, cold and offline launch sequences plus two cellular pairs. No launch was discarded.

The updated build recorded seven gaps above 50 ms. Each spanned the first identity progress update while local restore and application modules were starting. The timestamps alone cannot attribute those gaps to one of the two activities. All seven ended before canvas creation. The largest interval starting from canvas creation through the first second of play fell from 57 to 46 ms. Cold and offline median touch times stayed flat. The slowest new-game touch grew by 1 ms. With simulated cellular service and no time response the median wait for controls increased by 27.5 ms.

Both builds used a 487 × 1055 drawing buffer. Median geometry was 147,412 triangles, 100 draw submissions and 53 linked programs per launch. An independent WebGL probe matched all four sets of plant bytes against the reference and the worker-blocked fallback, and confirmed direct use of the worker's arrays.

## Consecutive offline reopens

A separate [ten-reopen test](2026-12-30-lift-reopens.csv) alternated the direction of a 1.25 second hold to retrace a walkable route after each close and reopen. Each page started offline, retained the previous position and inventory count and moved on the first press. This test ran all reference reopens before the updated reopens. It is separate from the alternating pairs.

| Metric | Reference | Updated |
| --- | ---: | ---: |
| Median controls | 624 ms | 640 ms |
| Median first movement | 688 ms | 704.5 ms |
| Median touch to redraw | 8 ms | 7 ms |
| Worst touch to redraw | 10 ms | 9 ms |
| Worst callback gap | 64 ms | 66 ms |
| Worst gap from canvas creation | 44 ms | 37 ms |
| Gaps over 50 ms | 6 | 5 |
| Misses at 30 Hz | 0 | 0 |

The slower repeated restart and 66 ms gap leave offline startup open. The paired comparison alone would overstate the gain.

## Repeated inputs

[All 208 presses](2026-12-30-lift-inputs.csv) include first presses and direction changes. The [first keyboard batch](2026-12-30-lift-keyboard.csv) showed a 4 → 5 ms median. The table includes that batch and its repeat. Each fresh profile used 13 alternating inputs. The desktop viewport was 1366 × 768. The browser also passed the separate two-thumb movement, steering, release, stance and cancellation checks.

| Input | Presses per build | Median to redraw | Maximum to redraw |
| --- | ---: | ---: | ---: |
| Keyboard | 52 | 6 → 6 ms | 8 → 9 ms |
| Mobile touch | 26 | 7 → 7 ms | 16 → 19 ms |
| Desktop mouse | 26 | 6.5 → 7 ms | 25 → 24 ms |

## Field actions

Each [material trial](2026-12-30-lift-field.csv) checked one collection and one follow-up bond action per build. After reopening, the test required the same resource credit and increased bond. These are individual observations. The field CSV retains the original 60 Hz calculation in its missed column, which counts ordinary 30 Hz intervals. Timings are milliseconds. Credit time includes the automation tap and event delivery. The stone draw gap exceeded 50 ms before rounding. The table shows the rounded maximum and counts gaps at full precision.

| Action | Credit | Input to redraw | Worst draw gap | Draw gaps over 50 ms |
| --- | ---: | ---: | ---: | ---: |
| timber | 135 → 150 | 8 → 9 | 50 → 49 | 0 → 0 |
| stone | 159 → 123 | 9 → 7 | 49 → 50 | 0 → 1 |
| hay | 135 → 137 | 7 → 7 | 44 → 46 | 0 → 0 |
| bond | — | 6 → 5 | 37 → 37 | 0 → 0 |

## Qualification

With the driver forced to report pending programs indefinitely, the fallback rendered 157,031 triangles and responded to the first press with a redraw in 9 ms. The final local release check passed. The suite recorded 5,949 passing tests, three skips and zero failures. The build emitted circular chunk warnings. CI, deployment, live services and a physical handset were not verified. A production 60 Hz comparison is still outstanding.

## Reproduction

Run local production previews on port 3272 for the reference and 3271 for the updated build. The keyboard command was run twice in separate browser processes, preserving each output before the next run.

```sh
node scripts/prepare-gameplay-soak.mjs --startup
node scripts/benchmark-first-movement.cjs liftFinal 4 --compare --fixed-hold
node scripts/benchmark-plant-textures.cjs
node scripts/benchmark-action-pad.cjs
node scripts/benchmark-motion-browser.cjs 2 --keyboard
node scripts/benchmark-first-movement.cjs liftNet 2 --no-head --compare --cellular --fixed-hold
node scripts/benchmark-first-movement.cjs liftRepeat 4 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs liftRestarts 1 --fixed-hold --repeat-offline --compare
node scripts/benchmark-motion-browser.cjs 2 --keyboard
node scripts/benchmark-motion-browser.cjs 2
node scripts/prepare-gameplay-soak.mjs --gather
node scripts/benchmark-field-actions.cjs --compare
```

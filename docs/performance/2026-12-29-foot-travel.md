# Real-distance movement and input timing

The control is the committed animation upgrade at `2848ce7011e148f3d299cf0e86b4eba1b26154af` (build `MlkNB9FkIKncoSnlN6UmO`). All changes here use that version as the comparison. The [earlier comparison](2026-12-29-motion.md) used a different reference.

## What a footfall covers

Previously, the map and avatar shared the same position, but a left/right walking cycle covered 5.8 metres. At the usual 0.82 model scale, the foot reaches 0.255 model units either side of the hip. That provides about 0.418 metres of support travel for one foot. I rounded this to 0.42 metres per walking footfall and chose 0.80 metres for running, including time in the air. All distances here are horizontal map metres. There is no change to map scale, terrain, position storage or existing saves.

| Full input on clear level ground | Walk | Run |
| --- | ---: | ---: |
| Distance per footfall, m | 2.90 → 0.42 | 2.60 → 0.80 |
| Nominal speed, m/s | 9.33 → 1.35 | 11.67 → 3.59 |
| Footfalls/s in both builds | 3.22 | 4.49 |
| Time to cover 100 m, seconds | 10.7 → 74.0 | 8.6 → 27.9 |

The authored step-to-cycle ratio stays constant. A control sample still arrives every 45 ms. It requests a fraction of a footfall at a time. The movement resolver applies the stick dead zone, diagonal cap, terrain effects and collision. The explorer measures the accepted change in X and Z to drive the gait. The minimap draws its crop at fractional coordinates and rounds its displayed label. Rounding, terrain, differing body sizes and animation overlap mean that the boot can still move a little within a stance.

The gameplay dispatcher in `PlayCampaign.tsx` marks on-foot vector movement, including indoor navigation, crouching, fruit approach and horizontal jump momentum. The automatic gathering approach has more time to reach the same target. Flying, gliding, swimming, riding and slides retain their traversal rules. Older direct or scripted inputs without the marker keep their previous unit scale. Ledge, remote avatar, follower and crowd poses are separate projections. The pace calibration applies to the controlled explorer. Shorter horizontal jumps may change which gaps a player can cross. The vertical impulse and gravity are unchanged.

## Animation parity and visual check

The parity probe compares the compiled gait and reach functions over ten seconds at 30, 60 and 120 Hz for each mode. It switches from full to 60% input midway through each trial. All 4,200 samples matched for stride, sway, gait weight, foot plant and requested reach. Terrain contact and limb positions can differ in the rendered scene as the explorer now stands on different ground.

The local video at `output/response/wildz-distance.mp4` shows two pairs of Chrome gameplay recordings with the same disposable avatar, companion and starting point. Each held D for about 4.1 seconds. The labels show nominal full-input speeds. The clips use browser timestamps at normal speed and crop the HUD to show the characters. Starting at displayed (−2, −1), the walking trials ended at (29, −20) and (3, −4). The runs ended at (37, −25) and (10, −9). These are rounded endpoints. The captures precede the final changes to focused pad key routing and startup scheduling. They used the same gait calibration and unfocused movement path.

## Rendering and startup

The accepted position previously reached the React and Fiber scene before the next scheduled draw. A first press or reversal can now submit a frame from that same scene immediately on a live, default-owned world renderer. Fiber samples the running clock, leaving only the remaining elapsed time for the next automatic frame. A 40 ms limit bounds extra submissions. The renderer skips this path when paused, lost, rendering to a custom target, in XR or owned by another pass. This costs some GPU work on initial input. Repeated held movement stays on the regular loop. The focused pad shares the WASD clock so OS repeat delay cannot pause movement.

The first draw submits shadow programs before the display-material traversal. This lets their GPU work overlap the bounded submission slices. The existing first-frame observer still requires a completed scene draw. Startup yields use the browser continuation scheduler where available with a message-task fallback. The source reader, verified inventory, custody and restore path remain unchanged.

At 60 Hz the flat-ground jump simulation reached a 1.329 m apex and spent 19 horizontal input ticks in the air. That projects to 1.16 m walking or 3.07 m running before obstacles. The straight approach to a gathering point 8 m away reached the 0.12 m tolerance in 8.67 s at 30 Hz and 6.50 s at 60 and 120 Hz. This includes rounding the next approach tick up to a frame. It covers the unobstructed approach, not every tree or hill.

Both versions reached the accepted world, flight camera, arena and Hearttree transforms on the first simulated frame. The 30/60/120 Hz timing probes for swimming, companion gait and shoulder correction stayed equal. At 60 Hz the first normalized run stride stayed at 0.194. The 128 stance samples retained sub-1e−15 forward drift. Both builds agreed on all 512 boot transforms at each terrain site. Median time per pair was 6.38 → 6.12 µs on the trail and 13.67 → 13.59 µs on the ridge.

## Local qualification

The production build passed with the existing circular chunk warnings. The test compilation and full run passed 5,908 tests in 222 suites. Three existing tests skipped because this environment lacks an enrolled disposable seal directory. Changed-file lint, patch whitespace, Receiz architecture lock, integration and conformance checks passed. All measurements are local. No CI, deployment, hosted play session, physical phone or live multiplayer qualification was performed.

The Three.js gameplay, profiler and QA references in the [reference ledger](2026-12-29-motion.md#reference-ledger) were all available. The test matrix included cold and offline reopen, first press, held input, release, framing, movement, terrain contacts, jump recovery, swim and flight. World inputs route through `WildzDpad.tsx`, `WildzWorldControls.tsx` and `world-keyboard-routing.ts`. The shared pace belongs to `wilds-movement.ts`, the accepted travel path to `game-state.ts` and `PlayCampaign.tsx`, and gait to `wilds-explorer-gait.ts`. The renderer changes are in `WildsWorldCanvas.tsx`, `wilds-first-frame.ts`, `wilds-shader-prewarm.ts` and `wildz-foreground-yield.ts`.

## How to reproduce

Use Node 24.15.0 with the same locked dependencies. Compile both revisions with `pnpm exec tsc -p tsconfig.test.json` and `node scripts/patch-test-imports.mjs`. Save the original patched test output as `output/response/before-js`. Run `pnpm build` for each production preview and serve the control on 127.0.0.1 port 3272 and candidate on port 3271. Use Chrome and Playwright, with only disposable local fixtures. The complete browser scripts should run serially on an otherwise idle machine.

```sh
node --test --test-concurrency=4 .test-build/tests/*.test.js
pnpm receiz:architecture-lock
pnpm receiz:check
pnpm receiz:conformance
mkdir -p output/motion
node scripts/benchmark-foot-pace.mjs output/response/before-js > output/response/pace.json
node scripts/benchmark-motion-contact.mjs output/response/before-js .test-build > output/motion/contact.jsonl
node scripts/benchmark-motion-stance.mjs output/response/before-js .test-build > output/motion/plant.jsonl
node scripts/benchmark-motion-latency.mjs 2848ce70 > output/motion/transforms.json
node scripts/prepare-gameplay-soak.mjs
node scripts/prepare-gameplay-soak.mjs --startup
node scripts/benchmark-first-movement.cjs foot-final 4 --compare
node scripts/benchmark-motion-browser.cjs 2 --keyboard
node scripts/benchmark-motion-browser.cjs 2
node scripts/benchmark-motion-traversal.cjs 2
node scripts/report-motion-benchmarks.cjs foot-final
```

## Paired browser results

Chrome 159.0.8154.113 compared the original production build with `DFCWe1QUCNsShZj3mrGlM` on the same Mac. Local disposable contexts blocked external services. The mobile viewport used touch at 390 × 844, DPR 2. The desktop viewport used mouse and focused pad arrow keys at 1366 × 768, DPR 1. Each input type has two pairs with reversed order and 24 warm presses per version. First presses are recorded separately. Time starts at keydown or pointerdown and ends at the first WebGL draw submission after the minimap crop reflects accepted movement. This excludes hardware event capture and display scan-out.

| Input | Median redraw, ms | p95 redraw, ms | Mean redraw, ms | p95 frame interval, ms |
| --- | ---: | ---: | ---: | ---: |
| Keyboard | 8.5 → 5 | 14 → 5 | 9.00 → 4.75 | 18 → 17 |
| Touch | 15 → 5 | 16 → 8 | 14.33 → 5.08 | 17 → 18 |
| Mouse | 13.5 → 5 | 16 → 8 | 13.04 → 5.08 | 18 → 17 |

Median frame intervals stayed at 17 ms. The candidate had a single 100 ms gap on touch. The control had one 56 ms gap on desktop. Two mobile steering pairs with 1,000 synthetic atlas records gave the following frame intervals.

| Mode | Frame count | Median, ms | p95, ms | Worst, ms | Frames over 50 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Flight | 717 → 739 | 16.66 → 16.66 | 18.74 → 17.44 | 341.66 → 54.08 | 4 → 1 |
| Swim | 769 → 755 | 16.69 → 16.66 | 18.70 → 18.21 | 49.79 → 52.68 | 0 → 1 |

Four alternating pairs opened fresh, imported the test Vault, reopened cold and then reopened offline using the service worker. All retained 1,000 cards and continued at the preceding position. Each build used one WebGL context. No trial was discarded.

| Scenario | Navigation to controls median, ms | Navigation to first movement draw median, ms | Touch to first draw median, ms | Worst navigation to movement, ms |
| --- | ---: | ---: | ---: | ---: |
| Fresh | 880.5 → 728.5 | 990.5 → 788 | 13.5 → 10 | 1462 → 976 |
| Cold | 765.5 → 759 | 846.5 → 822.5 | 13 → 11 | 1341 → 868 |
| Offline | 557 → 536 | 628 → 586.5 | 9 → 8.5 | 665 → 831 |

The slowest offline trial had already taken 250 ms by the identity stage, compared with 125–133 ms for the other candidate trials. Including it raises the mean offline time from 624 to 644 ms. No causal attribution is possible from four pairs. Neither version met the existing absolute 650 ms opening and 400 ms offline targets. Smaller median values do not establish a reduction on every device, launch or frame.

## Equal-duration check

The original opening harness waits for a change in the rounded map label, holds another 450 ms, then releases. A shorter stride delays that rounded label despite earlier visible movement. The separate import timer in the four pairs above went from 1,254.5 to 1,770 ms. To check that finding and separate first input from time spent holding the pad, the following runs hold for exactly 1,250 ms after the first steering input and still require the displayed position to change. This is a second experiment. The four original pairs remain in the data.

```sh
node scripts/benchmark-first-movement.cjs foot-equal 2 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs foot-repeat 4 --compare --fixed-hold
```

In the first two fixed-duration pairs, the cold median rose from 1,319 to 1,644.5 ms and the offline median changed from 902.5 to 904 ms. The cold launches reached WebGL context creation at 746 and 1,178.5 ms respectively. In the same trials, time from context creation to available controls was 479.5 and 366 ms. The longest delays had already accumulated by the time rendering started. This does not isolate the cause of those delays.

Across all six fixed-duration pairs the median navigation-to-movement timings were 990.5 → 912.5 ms fresh, 1,132 → 915 ms cold and 737 → 757.5 ms offline. Median input-to-draw times were 15.5 → 8.5 ms fresh, 16.5 → 11.5 ms cold and 10 → 8.5 ms offline. The separate Vault import step took 1,357.5 → 1,801.5 ms. The import timer starts with the file chooser upload and ends at the restored handle. It includes profile rendering. This remains a slower measured path.

The offline samples reopened different scenes. The control reached about (6186, −34866) with 146,496–148,216 triangles. The candidate reached (6177, −34861) with 152,152 triangles. The next comparison holds scene location constant. It does not replace any of the moving-start trials.

## Reopen at identical coordinates

`node scripts/benchmark-offline-position.cjs` ran four alternating pairs. It imports the same 1,000-card fixture without moving, closes the page, disables networking and reopens at (6176, −34860). It requires the service worker, inventory count, one live WebGL context and movement from that position. All eight openings submitted 102 draws and 139,746 triangles each. Both local preview servers were stopped after verification.

| Same-position offline result, median | Control | Updated |
| --- | ---: | ---: |
| Navigation to playable controls | 580 ms | 559.5 ms |
| Touch to first movement submission | 16.5 ms | 10 ms |
| Navigation to movement including automation dispatch delay | 681.5 ms | 692 ms |
| Stationary setup import | 1,909 ms | 1,642.5 ms |

Time to controls and input response both improved in this check. The interval between those events also includes Chrome automation finding the pad, reading its bounds and dispatching touch. Total navigation to movement did not consistently improve. Import cost also varied with the setup. These results support faster response once the game is playable. They do not demonstrate lower latency for every route or an unconditional improvement in offline launch time.

The [paired measurements](2026-12-29-foot-travel-measurements.json) retain the original, equal-hold and same-position results separately. No identity keys, inventory contents or signed receipts are in the report.

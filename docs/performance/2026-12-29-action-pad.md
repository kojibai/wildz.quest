# Two-thumb movement and action checks

The control is the real-distance build at `49ffcf32`. The comparison includes the analog sprint at `046364fe`, update handling at `61533a4b`, body controls at `18bafb99` and hand rig at `ce032c14`.

## Interactions

* The left pad takes direction from the camera and pace from distance to center. Below 8% of the usable radius the player stops. At 25%, 50%, 75% and 100%, unobstructed ground travel targets 1.352, 2.471, 3.590 and 6.706 metres per second. Input between these points interpolates continuously. Reduced energy, crouching, blocked paths and terrain can change actual travel. The game advances stride phase from the displacement it accepts. The full sprint covers 2.8 metres per complete left and right cycle.
* Use the top and bottom of the right pad to jump and crouch. A center sweep also selects these controls. Keep steering while jumping. Sweep to either side after takeoff for a kick with that leg. The opposite leg tucks and the pose releases before landing. On a sufficiently steep downhill run, crouching engages the existing slide.
* Tap a hand for a jab. Alternate hands for a cross. Flick inward for a hook, outward for a backhand, up for an uppercut or down for a downward blow. Drag slowly for a guided reach. Hold a hand still for at least 350 ms and release to attempt a grab. The original tool, ranged equipment, ledge and keyboard bindings remain available.
* Hand and kick variants use the existing strike action and qualification rules. The new gestures cannot increase damage, acquire an item or hit a target outside those rules. Arm and finger poses are local presentation. They do not introduce a multiplayer pose protocol.
* The running arm sweep was checked against all six wing patterns at 24 phases and four effort levels. A geometric probe of the original mount found arm overlap for each pattern. The new ground mount had a minimum sampled clearance of 0.055 model units. This is a sampled check of one side with a mirrored rig, excluding flight transitions, gear and arbitrary custom poses.

## Measurement

Use separate local production builds on loopback ports 3272 (control) and 3271 (candidate), Chrome with GPU rendering and disposable browser contexts. Block external services and API calls. Keep the same local receipt and restore fixture in each pair. Use `scripts/benchmark-motion-browser.cjs 2 --keyboard` and `scripts/benchmark-motion-browser.cjs 2` for warm input. Exclude the first input from each run. Measure from the input event through the first WebGL draw after the minimap changes. This does not include screen scanout. Use `scripts/benchmark-offline-position.cjs` for a stationary restore, close and offline reopen. The update trial changes the local service worker release identifier while keeping its build assets unchanged.

## Chrome 159 local results

The candidate preview served build `b2GhpJs4NHVV5fDTpQVnF`. The control served `DFCWe1QUCNsShZj3mrGlM`. Each input row covers 24 warm events per build in two opposite-order pairs. Times are milliseconds. Each middle column gives median / 95th percentile / maximum.

| Input | Control | Candidate | 95th percentile frame interval, control → candidate |
| --- | ---: | ---: | ---: |
| Keyboard | 5 / 6 / 8 | 5 / 6 / 6 | 18 → 17 |
| Mobile touch | 5 / 6 / 7 | 5 / 6 / 6 | 17 → 17 |
| Desktop mouse | 4.5 / 7 / 9 | 5 / 6 / 6 | 18 → 18 |

The high end improved or held in these short runs. Desktop median increased by half a millisecond. Event timing is rounded to milliseconds. These differences are too small to establish a general latency reduction.

On a fresh profile and a restored 1,000-card profile offline, hold each radius for 1.6 seconds, then check that the pressed state clears and no more position changes arrive. All 16 releases stopped across the two builds. The control advanced the minimap about 22 times per second. The candidate advanced it about 58 to 60 times per second while moving freely. The largest observed frame interval in these holds increased from 19 to 31 ms. There were no measured long tasks in these windows. Draw cadence and position cadence measure different things.

The first three fresh-profile holds measured approximately 3.02, 5.48 and 8.00 mph between the first and last observed position updates. The full hold averaged 13.91 mph between those updates. These measurements are estimates from the fractional minimap crop. Controlled unobstructed travel tests check the 15 mph setting on all tested headings at 30, 60 and 120 Hz. A blocked move or collision can have no visible distance at all.

Two manual update trials per build used a synthetic replacement worker in a controlled tab after importing the fixture. In this final set both candidates and both controls completed. An earlier exploratory baseline run timed out. The final median from tapping Update to the world draw changed from 2,674.5 to 2,655 ms. The median first input after the reload changed from 9.5 to 11.5 ms. All four completed trials kept the expected inventory and map position. This does not exercise a real CDN rollout or a device-level app restart.

The button remains where it was. The replacement must be ready before it appears. A plain, untouched root launch can adopt an already prepared release within the first five seconds. Once the user engages with the game, the update awaits their tap. The code checks the active view again before reloading, dispatches the existing state and audio preservation events, and exposes retry on timeout.

Four pairs of offline reopens from the same saved location kept all 1,000 cards. Median navigation to first world draw went from 553.5 to 559.5 ms. Navigation to the first movement draw went from 666.5 to 664 ms. First-touch latency after that world draw went from 9.5 to 9 ms. The additional six milliseconds to the first world draw and the slightly higher mouse median remain open measurements.

On the offline fixture, holding forward repeatedly ended between a tree and a rock near X 6172, Z −34867. In the repeat, the world kept drawing while forward movement stopped after 168 ms. Full deflection in reverse, right and left then produced approximately 14.81, 14.81 and 14.82 mph between sampled minimap updates. This is consistent with a local obstruction. The observation is specific to this test route and account.

Run `node scripts/benchmark-action-pad.cjs 3271` with Playwright and Chrome available to exercise simultaneous pointer ownership in a mobile viewport. The check holds steering through alternating hands and an upward arc into a kick, verifies release and stance, then cancels a guided reach. Inspect `output/motion/action-pad-kick.jpg` for pose quality. Input assertions cannot establish realism or how quickly a new player will learn the gestures.

A separate automatic launch check held the previous tab open and prepared a local replacement. A new untouched tab navigated exactly twice including the initial navigation. The replacement controlled the second load, kept the restored inventory and coordinates, and accepted movement. These are local Chrome checks. CI, deployment, live delivery, real phone performance and first-time player usability are unverified.

## Local qualification

Production build and verifier-worker check passed with circular chunk warnings during compilation. The build began during iteration. Its client bundle includes the new pad and hand shape. The final checkout passed changed-file lint, TypeScript test compilation, 5,920 tests, the Receiz architecture lock, check, conformance and secret scan. Three offline sealing tests were skipped because `WILDZ_TEST_SEAL_DIRECTORY` was unavailable. No failed tests remained in the final suite.

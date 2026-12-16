# Field play, companion continuity and frame costs

## What to try

Walk through the front doors at Alderspan Manor (22, −2), Reedglass Cottage (−71, 120) or Cinderwatch Lodge (40, −39). Reach the rear counter with a companion. Play Lantern 21, stand or hit, then walk away. The cards stay on the table while playing. Leaving range or changing partners ends the hand. The dealer stands on 17, including soft 17. No stake, payout, wallet, inventory or trading changes are involved. An owned, completed workbench can also host a hand.

Start a trail race from the porch. The first gate starts the clock. The moving light uses the companion’s speed to set a time to beat. Pass the marked gates on the ground in order. At Prism Arcade the existing access requirements apply and its run still checks the card, both lanes and the burst before awarding Prism Trail. The original controls are still available.

A first win or circuit finish is a personal recollection in the existing journey journal. The lantern reflects a remembered visit with that partner while the entry is retained. While connected, walkers nearby see the current flags or the face-up hand at the table. Stand by the same counter to join Lantern 21 or approach the same start to race. Each player keeps their own dealer, hand and race clock. Compare totals after both hands finish or elapsed times after both laps. The dealer’s hidden card and deck stay on the device.

The existing walking heartbeat carries optional, short-lived activity. Course progress, public cards and finishes are for spectators and casual comparison only. They cannot grant rewards or change another player’s journal. Finishes already received remain visible for the rest of your lap. If a player leaves before their finish reaches you, there is no durable leaderboard to recover it from. Solo play still works without a connection. The normal world, movement, camera, companions and weather stay active. In showcase buildings the existing camera occlusion test determines which wall faces obstruct the player. Only mesh indices change. The solid walls remain in place.

## Evidence on December 15

| Check | Local observation | What it measures |
| --- | --- | --- |
| Field activities | 1,000 deterministic hands, all outcomes, four walkable courses, three doorway and table approaches, offline journal round trip | Movement reducer and actual terrain. One initial Lodge gate was on a ledge and was relocated. |
| Mobile WebKit | Table, deal again, leave, start and exit a race with unavailable game APIs and stable position | 390 × 844 desktop WebKit touch context. Full course traversal was tested in the movement reducer. |
| Fernveil | Seven viewports, enter and exit at 390 × 844 | Touch target and overlay geometry, including landscape. |
| Companion voice | Four known lines, 36–218 ms to start an audio buffer | Reusable clips only. A delayed second phrase now gets its own rendering budget. No result here establishes 500 ms for new synthesis or measures speaker output. |
| Frame simulation | 100,000 mixed steps, 20 restores, no sampled step over 16 ms | CPU tasks, excluding GPU presentation, network and live synthesis. |
| Long simulation | 320,000 ticks across four simulated hours, 3,091 events, exact offline reopen, final forced-GC heap 41.05 MB | Node retained heap, including growing history. Excludes iOS process and GPU memory. |
| Browser sample during development | Flight/walk and swim sessions, 2,846 callback intervals total with simulated 1,000-player responses. Zero lost contexts. First reply buffers at 134 and 122 ms. | One build interval of 210 ms. A separate run peaked at 54 ms on opening Create. Cause of the longest interval remains unconfirmed. No completed shared construction or concurrent-client capacity claim. |
| Builder | Closed path skips 10,000 material lots. All 1,001 nearby pieces remain accessible in pages of up to 24. | Instrumented reads and controls. |
| Combat | Rapid ability, invalid reserve and out-of-range gate inputs keep the simulation advancing. Invalid recorded actions still fail replay. | A synthetic NPC quarterfinal, semifinal and final also completed in 240, 121 and 138 frames. Human vs human tournament matches still use the daily resolution path. |

## Shared play and Build follow-up

Two separate 390 × 844 WebKit guest sessions used the local multiplayer APIs at Alderspan. One saw the other playing Lantern 21, joined, compared the hands and left. On the porch, the second guest saw and joined the first runner. Both completed all five gates with joystick input in the same scene. Both displayed the same 4.0 s and 4.1 s results and agreed on who led. The runs used synthetic pointer events and 40 session responses. This exercise covers one local server and does not establish cross-region behavior, production capacity or physical device performance.

Opening Create used to project the whole roster and prepare physical geometry even when the player went straight to manual placement. The first ready worker, selected workers and pages of 12 now use the existing card verifier on demand. A single reader retains at most 64 projections. The compiler resolves the world head and physical context together on first use. It still pays the geometry cost for actual designs.

In a local synthetic CPU sample with 1,024 sealed cards and a ready first worker, the original projection took 254 ms after a 256-card run. A fresh first-worker query took 6.4 ms. An unavailable roster can require a longer search. With 10,000 obstacles the original context construction took 21–23 ms. Opening the lazy context took under 1 ms before geometry was requested. These are individual CPU measurements. The original 210 ms browser interval was not traced to a single cause.

The production mobile WebKit comparison used a 256-card fixture, 1,000 simulated atlas entries and three trips through the Build controls. The baseline recorded 1,913 callback intervals and the follow-up recorded 1,804. Neither lost a WebGL context or logged a page error. The longest Create interval was 42 ms before and 35 ms after, but its 95th percentile rose from 21 to 27 ms. No Build interval exceeded 50 ms in either sample. Two follow-up reply intervals exceeded 50 ms, with a maximum of 54 ms. This sample shows less work on entry, with no consistent frame-time improvement established.

## Reproduce

Run `pnpm release:check` with the local dev server stopped. The offline seal integration requires an enrolled test directory in `WILDZ_TEST_SEAL_DIRECTORY`. The mixed workload and offline reopen checks are `node --expose-gc scripts/benchmark-mixed-frames.mjs` and `node --expose-gc scripts/benchmark-long-session.mjs`.

For the mobile checks, run `pnpm dev -H 127.0.0.1 -p 3193` and use a WebKit Playwright CLI session with `run-code --filename scripts/check-field-games.js`, `run-code --filename scripts/check-fernveil-hud.js` and `run-code --filename scripts/check-shared-field.js`. The shared test uses two separate guest contexts and the local session and atlas APIs. Other game APIs return 503. Use `scripts/check-voice-reuse.js` for exact audio. The production browser workload in `scripts/check-gameplay-soak.js` defaults to 10,000 intervals per mode. The development sample above used one iteration per mode.

Physical iPhone thermal behavior, live payment delivery, multiplayer load and human tournament play need separate qualification.


## Review references

- Three.js gameplay systems — gameplay workflows, physics engine selection and new game definition of done. Keep one movement reducer and world camera, with local grounded gate checks.
- Three.js debug profiler — debug profile, scene debugging, performance profile and mobile input checklists. Separate CPU work, browser callback intervals, gesture paths and device behavior.

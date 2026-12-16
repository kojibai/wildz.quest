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


## Walking together and crossing a doorway

At Alderspan Manor, walk from the porch onto the hall floor, turn around and walk out. The explorer stays on the same map. The existing fill light warms, nearby weather fades and the third-person lens widens by three degrees. First person, reduced motion, aiming and vista views keep their existing lens. Reedglass and Cinderwatch use their own hall footprints. Built overhead solids and a trail shelter's supported deck also give cover. Standing on top of the roof does not. These changes use existing places, movement and camera controls.

The audio runtime routes the outdoor ambience through one reusable filter and gain pair. Crossing the threshold ramps the cutoff and level over 300 ms. A test with 100 identical indoor updates followed by an exit observed two filter ramps, no new playback starts and one filter release on teardown. The music and dialogue paths stay separate. This is a graph test with a simulated audio context. No new samples or external audio services are required.

Room and atlas messages can describe the same explorer at the same time. A compact copy of the same position, status and lead can omit the walking party or game. Preserve those details for that sample. Honor a newer sample, an explicit empty party, a changed lead and privacy withdrawals. The observer never extends the existing 15-second lease. This affects temporary public poses only. The held card, history, custody and synchronization contracts are unchanged.

| Local check | Observation |
| --- | --- |
| WebKit touch, 390 × 844, game APIs returning 503 | Alderspan porch → hall → porch. The lens settled at 40°, 43°, 40°. The hall surface appeared only inside. Same route and outer world throughout. |
| Two WebKit guests, local multiplayer and atlas | Both compared Lantern 21 hands and finished the course. Both displayed the two 4.1 s finishes. No page errors. |
| 64 unchanged explorers with 32 roaming creatures each | Warm comparison p95 fell from 1.6612 to 0.0654 ms across 400 comparisons. |
| 10,000 structures, 10,000 weather queries | Warm query p95 fell from 0.0866 to 0.0010 ms. The frame loop can reuse the nearby set for up to two metres of travel per axis and still evaluates the current wind at the current point. |

The last two rows compare isolated local CPU work against `c6ff32b4`. They exclude index construction, transport and rendering. Run `node scripts/benchmark-walking-presence.mjs` after `pnpm test`. With the development server on loopback port 3193, run `scripts/check-room-crossing.js` and `scripts/check-shared-field.js` as WebKit Playwright CLI scripts. The crossing captures porch, inside and return images under `output/playwright`.

The local production build repeated the 256-card, 1,000-row atlas check. Across 1,791 callback intervals the maximum was 43 ms. Walk and flight p95 were 22 and 20 ms. The three foundation previews were outside placement range. This measures interaction with Build, not a successful placement.

Longer runs with `scripts/check-gameplay-soak.js` on port 3197 captured 10,000 intervals each. Flight and walking had 23 above 50 ms (maximum 122 ms), with 21 concentrated in two rounds. Water had 16 above 50 ms (maximum 104 ms). No JavaScript errors or lost WebGL contexts were recorded. These are desktop WebKit callback measurements, not iPhone display or thermal measurements. The earlier 210 ms interval did not repeat and its cause is unresolved.

`node scripts/test-wilds-walking-scale.mjs 250000` observed no missing partners or regressions over 500,000 simulated checks and a 26-region crossing. Twenty queries in a 250,001-actor plaza retained the selected partner (median 0.486 ms). Only the existing bounded nearby set is delivered. This does not measure simultaneous network clients.

## HUD conversation and voice

The HUD reads the admitted card's observer memory. It renders a moving window of up to 24 earlier exchanges plus the latest message. Scrolling shifts eight turns at a time and keeps a shared bubble anchored. Only the current exchange is a live announcement. Private forms of address stay outside the sealed transcript as before.

After `pnpm test`, run `node scripts/prepare-gameplay-soak.mjs --transcript` and use Playwright WebKit with `scripts/check-trail-transcript.js` against the local production server on port 3197. All game APIs return 503. The synthetic card carried 80 recorded exchanges. The test reached both ends, submitted a new question, reopened the dialog and opened the game in a new tab in the same context. All earlier turns remained reachable. The new question appeared once at the bottom. A separate immediate reload reported a worker load error. A traced reload recorded a canceled worker request during navigation and passed the same restoration checks.

The long run above recorded three slow audio starts in 17 replies. These existing lines required synthesis. The optional walking pack now carries their five exact sentences in each of six Kokoro blends. Playback selects one file of 111,820–127,660 bytes through the existing verified loader. The conversation still chooses its words independently. To regenerate the files use `node scripts/render-field-voice.mjs --walking` with the pinned local weights.

| Reply opening | Original first buffer | Focused replay |
| --- | ---: | ---: |
| Which way did we come from? | 7,808 ms | 121 ms |
| I'd start on shore | 5,646 ms | 68 ms |
| I'm curious. | 5,849 ms | 89 ms |

The replay used the same ten swimming questions, one movement step per round and no intervening menus. All ten matching replies started a 24 kHz buffer in 68–132 ms. All 30 generated clips decoded locally. These timings cover the local WebKit fixture and do not establish network fetch time, speaker output, live microphone performance or a bound on novel speech.

## Review references

- Three.js gameplay systems — gameplay workflows, physics engine selection and new game definition of done. Keep one movement reducer and world camera, with local grounded gate checks.
- Three.js debug profiler — debug profile, scene debugging, performance profile and mobile input checklists. Separate CPU work, browser callback intervals, gesture paths and device behavior.
- Three.js audio generator — audio workflows. Reuse the ambience bus and verify transition, playback ownership and disposal. No asset generation needed.

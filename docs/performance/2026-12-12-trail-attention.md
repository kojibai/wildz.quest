# Trail companions and roster latency · 12 December 2026

## What changes for a player

SealCub can remember meeting Tallow at Wayfinder Hollow when they reunite. Another creature's line comes from its own carried events. A tired or injured friend prioritizes rest. A companion can react to shelter after a storm, a new level or Ascension, and a tracked meetup. Idle glances use the creature's cadence and fingerprint. Walking speed and the speech interval are unchanged.

Search Crew for a friend, a keepsake, a discovery or a combination such as `stage 2 level 6`. The numbers match exact recorded progress. The search never infers a level from a name or fingerprint.

## Source and scope

The existing Receiz 129.5 card reader supplies currentCreatureHistoryProjection. recentTrailStory reads at most eight recent events and checks the card and keeper before selecting a line from the local vocabulary. The observation cannot append events, grant a perk or settle a payment. The fixture uses the existing activation, settlement and pause commands. Cold reopen tests verify the carried card and compare its serialized bytes before and after observation. They also reject recall for a different keeper.

Only the active follower speaks. These are authored reactions. They use the existing speech path, including mute and panel interruption. The field keeps a session-local cooldown and the last story for the current companion. Switching companions or reloading can allow that story to surface again.

The position index retains only inventory offsets for that exact array. The first matching card still wins. Party filtering preserves duplicates and inventory order. A changed inventory invalidates cached deadlines. Pending travel checks still protect exact trip proof and custody. The Market reads owner rows only for unresolved offers. Acceptance still checks current ownership. An unavailable Atlas retains local expiry and the separate heartbeat. A reconnect retries Atlas immediately.

## Reproduction

Run `pnpm test` and then `node scripts/benchmark-trail-attention.mjs`. The optional argument is a compiled test directory for comparison. The synthetic rows isolate lookup cost. They do not model loading thousands of distinct sealed histories. Reported times are warm batch medians in milliseconds per call. New inventory arrays also incur a first lookup cost.

For the browser check, use the development fixture at `/test-fixtures/player-gameplay?trailStory` with external and API reads blocked. At 320 × 568, 390 × 844 and 568 × 320 the caption stayed inside the viewport. At 390 × 844 opening Crew cleared the caption. The failed Atlas request did not repeat during the short observation window and toggling online triggered the next request. The fixture generates a test history on entry. The independent serialized-card test covers reopening.

## Review basis

Reviewed the Receiz source and history continuity laws, the Three.js debug profiling, scene debugging, mobile input and performance checklists and the gameplay workflows. Collision and physics engine selection were outside this change. Local tests exclude physical devices, production network timing, actual settlement and a live two-player session.

## Local measurements

| Operation | Before, ms | After, ms |
| --- | ---: | ---: |
| Empty travel queue, 10,000 rows | 0.202 | <0.001 |
| Empty travel queue, 50,000 rows | 1.020 | <0.001 |
| Repeated tail leader, 25,000 rows | 0.187 | <0.001 |
| Repeated three-member party, 25,000 rows | 0.478 | 0.001 |
| Stationary observation, 600 nearby candidates outside 32 m | 0.0076 | <0.001 |

The new 25,000-row first lookup including a fresh array copy took 1.30 ms. Repeated lookups reuse the index. A getter that throws if read checks the empty queue behavior independently of timer precision. All party results retained the original order.

| Local Chromium at 390 × 844, DPR 1 | Frame p95 | Slowest frame | Frames over 50 ms |
| --- | ---: | ---: | ---: |
| Original one-card run | 16.7 ms | 100 ms | 2 |
| Original 501-card run | 16.7 ms | 66.7 ms | 1 |
| Updated one-card run, cold dev server | 33.3 ms | 100 ms | 3 |
| Updated 501-card run, cold dev server | 33.3 ms | 233.3 ms | 11 |
| Updated one-card run, warm server | 16.7 ms | 66.7 ms | 1 |
| Updated 501-card run, warm server | 16.7 ms | 83.3 ms | 1 |

The Next development menu intercepted some presses in the initial comparison. A second check hid only the development overlay and the fixture controls. All six directional presses then moved the explorer in both rosters, reaching the same 9.77 m maximum displacement. Warm input-to-first-observed-transform ranged from 16 to 75 ms and 45 to 101 ms respectively. The updated warm runs recorded 69 and 68 draw calls, 62 and 63 geometries, 19 textures each and 151 and 155 scene materials. The warm runs transferred about 19.2 MB of development JavaScript. The browser logged blocked API requests and a development circular chunk warning. There were no uncaught page errors.

The movement samples lasted about six seconds each. World content, dev compilation, garbage collection and the overlay can change timings. The data supports less repeated work within the measured operations. It cannot establish a frame-rate improvement or predict cold production startup. First movement, long frames and neural speech latency remain open measurements.

## Restoring real fixture histories

The existing `node scripts/benchmark-roster-reopen.mjs` recreated a stored offline owner with 501 separately sealed cards. The first restore verified 501 cards in 637.30 ms. Five more restores had a median duration of 92.29 ms, a median longest timer gap of 22.05 ms and zero additional card verifications. Every ordered digest and the player state matched on every pass. This exercises the in-memory database adapter.

The existing `node scripts/benchmark-populated-movement.mjs` checked 10,000 locations. Warm local movement lookup took 0.029 ms at p95 and gave the same answers as the full scan. The first three travelers took 5.19 ms to evaluate. Computing readiness eagerly for all 501 took 174.09 ms. These are checks of existing behavior. They are separate from the roster improvements above.

## Qualification

Both TypeScript projects compiled. Changed-file lint, the architecture lock, and the 77 focused tests passed. The full local suite passed 4,989 tests with zero failures. The remaining offline image sealing test requires a separately enrolled disposable device and was skipped. The development console reported unavailable Atlas and multiplayer endpoints under deliberate request blocking.

# Populated worlds and player motion

The benchmark targets a warmed movement lookup below 1 ms across 10,000
locations. The roster target is zero traversal projections for inactive cards
in the independent travel scheduler. Neither target is a guarantee about a
whole frame, save admission, or a particular device.

## What changes on movement

- The builder already queries the surrounding construction cells. Workbench
  and storage prompts reuse those candidates with the existing owner, radius
  and function checks. The ordered spatial index supplies structure and
  unfinished site candidates. Sleep checks reject distant creation chunks
  before examining nodes. An in-range bed still requires its admitted
  projection, current instance, access, occupancy and physical footprint.
- For the nearest shelter, the query takes the nearest distance from the cell
  center and adds the cell diagonal. Each distance can change by at most
  half the diagonal within the cell, so a closer home cannot fall outside
  this shortlist. Final distances use the actual player position and original
  order. Crossing cells can still cost a full scan. No distance limit hides
  a distant home. The home routine retains the same day from the Kai clock.
- The existing travel scheduler reads a card's condition and traversal
  projection on demand. Only exact admitted cards retain a result within
  that condition snapshot. Expedition restore groups at most 24 exact keys
  into a read-only transaction. Each row still passes the original digest
  and owner checks, ticket guard and card proof comparison. A failed database
  transaction retries individual reads. One damaged row cannot suppress
  valid neighbors. No inventory, observation, proof or history is pruned.
- Gathering skips out-of-reach resources before availability, crew and ground
  checks. Each hand action checks partner availability once per relevant work
  family. Selecting a partner still prefers a ready leader, then the first
  ready companion. Harvest admission remains separate.
- The explorer carries unfinished stride distance into the next control
  update. Grounded feet roll from heel to toe using the existing two-link
  leg solver. Hip weight shifts to the supporting foot while the opposite
  arm swings forward. Walk and run have separate animation cadences. Input
  deadlines, distance, facing, collision, energy and camera controls retain
  their original rules. Accelerated world travel can still produce some
  visible foot sliding. The rig does not slow the player to human scale.
- The existing lights supply ground bounce, directional fill and a smooth
  transition through dusk. Tails counterbalance the companion's stride.
  No extra draw pass, model download, light, shadow map or frame loop.

## Local CPU measurements

Run `node scripts/benchmark-populated-movement.mjs` after `pnpm test`.
The synthetic grid uses 101 positions across two cells. The old stable sort
and full radius scan are compared with the new queries at every position.
The fixture checks every output against its exhaustive equivalent.

| Node v24.15, 10,000 locations | Median | p95 | Maximum |
| --- | ---: | ---: | ---: |
| Sort and scan | 5.055 ms | 6.925 ms | 12.078 ms |
| Local queries | 0.014 ms | 0.089 ms | 3.727 ms |

Index setup took 5.34 ms separately. For 501 locally sealed benchmark cards,
constructing the readiness lookup took 0.17 ms and requesting the first three
travelers took 12.11 ms. Eagerly projecting all 501 took 322.38 ms. These
are different amounts of work. The benchmark then requested every remaining
card and checked equivalence. Cold verification, fixture generation, network,
React and GPU costs are outside those timings.

## Browser reproduction

The development-only route `/test-fixtures/player-gameplay?largeRoster` adds
500 synthetic reserves to the fixture companion. It also works with
`route=shelter`. Use an isolated browser profile. No personal save is needed.

## Local Chrome results

Two isolated optimized Next pages used the same fixture, minimal layout and
CSS. The baseline used gameplay from `2358538d`. The second page used the
working tree. Both loaded 501 cards. Chrome ran at 390 × 844 on a desktop
with API and external requests blocked. The order was baseline, updated,
updated, baseline. After 2.4 seconds in the scene, each run used six 820 ms
direction pad holds separated by 150 ms releases.

| Measurement | Baseline | Updated |
| --- | ---: | ---: |
| Navigation until the play layer had children, two samples | 1,830 / 1,432 ms | 1,349 / 1,269 ms |
| Pointer down to observed world motion, median of 12 | 15.9 ms | 16.1 ms |
| Longest observed response | 22.7 ms | 17.9 ms |
| Sampled frame intervals | 716 | 713 |
| Frame interval p95 / max | 16.67 / 16.67 ms | 16.67 / 16.67 ms |
| Long tasks during sampled movement | 0 | 0 |
| Last frame calls / triangles | 82 / 130,422 | 82 / 130,422 |
| Geometries / textures | 61 / 19 | 61 / 19 |

Readiness includes fixture creation. The motion probe measured the first
animation callback with a world displacement over .002 units. Display scanout
and touchscreen input are outside this measurement. Both versions moved the
same distance. Two runs per build give only preliminary startup evidence.
There were expected failed API requests and no uncaught page errors.

In development at 1280 × 800, the larger view reached 97 calls and 188,786
triangles, above the 180,000 soft target. The worst frame interval was
166.7 ms under load. The development build still exhibited hitches. Physical
phone, personal account and online multiplayer performance remain unmeasured.

## Local continuity and movement checks

- With 501 cards and blocked APIs, standing was blocked at the shelter.
  Crouching allowed entry. Standing and jumping remained blocked inside.
  After exiting, standing worked. Reopening inside produced the same shelter
  head and crouched pose. Two earlier straight-line approaches in development
  drifted beside the door. Steering toward the opening passed in both builds.
  The test verifies clearance, without claiming automatic doorway alignment.
- A separate development run retained the card proof across the Vault flip
  and reopened the saved bed. The cold owner-state benchmark
  (`node scripts/benchmark-pwa-account-reopen.mjs`) reopened 301 history
  events on one synthetic card with one admission in 359 ms. Its largest
  heartbeat gap was 109 ms. Cold admission can still block the main thread.
- The release test run passed 4,834 tests. One offline image-seal test
  requires a separately enrolled disposable device and was skipped. The
  receipt, custody, source verification and history rules remain unchanged.
- `pnpm release:check` exited successfully, including the production build,
  type checks, local Receiz checks, lint and secret scan. Six lint warnings
  were in temporary civic-proof output. The build reported dependency and
  circular chunk warnings. Receiz doctor reported local capability and
  missing live configuration for API, checkout and webhooks. This run did
  not commit, run remote CI, deploy or verify a live account.

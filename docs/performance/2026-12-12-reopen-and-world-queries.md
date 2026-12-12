# Account reopening and movement work

## Implementation contract

The measured 501-card repeat reopen spent 62–72 ms inside the final
inventory admission loop. The local memory reader had already frozen the
storage copies. Admission then walked those same objects again to freeze
and check their contents. Reuse the existing immutable proof data checks
and yield between batches. Target 4 ms slices of card preparation and a
median repeat-open event-loop gap below 50 ms on the local Node fixture.
Individual cards, storage cloning and final normalization may exceed a slice.

Keep the SDK 129.5.0 source and custody boundary and the current device key,
owner, verifier, ordered bytes, digest and signature checks. The existing
authenticated memory reader must match the entire captured inventory before
admitting any new object. On a miss the original verifier and migration path
must run. No new authority, writes to proof data, history truncation, external
read dependency or change to restoration order.

Movement should query local cells and retain the exact radius, owner, source
order, nearest-home behavior and tie rules. Compare against exhaustive queries
across 10,000 sites. Avoid projecting inactive UI and distant residents.
Preserve local graphics, visibility, interaction and movement timing. Verify
with synthetic offline reloads, changed bytes, ordered admission, movement,
a browser shelter reopen and the local release gate.

## Scope

- The memory reader checks pinned objects with the existing plain-data
  immutability predicate during ordered hashing. The same immutable objects
  then avoid the duplicate recursive freeze. Eligibility alone grants nothing.
  Private, mutable upload copies hash afresh on every comparison. The first
  full test run caught a rejected mixed native and upload custody case. The
  reader now handles both forms. The original test and a new mutation test
  pass without changing the owner or witness checks.
- Local prompts and rendered sites, groves and ecology use the same ordered
  spatial index implementation. Querying covers each site's actual radius.
  Nearest home uses a local candidate to bound the full possible search
  area. Sparse cells can still require an exhaustive search. A changed
  collection rebuilds its index. These are local UI optimizations.
- The mission panel computes journey suggestions and home routines when
  opened. Nearby resident projections reuse eligible IDs during crew changes.
  The expedition guard uses its existing card index and validates tickets,
  custody and proof. The roster effect publishes one initial membership
  revision. Selection, appearance, raid and material calculations avoid
  repeated work.
- Ambient bird and fish transforms only occupy draw slots when their
  conservative bounds can enter the camera view. Each visible member keeps
  its original path, clock, phase and frequency. Both instanced batches and
  full geometry remain available. Collision, creature gameplay and input
  timing did not change.

## Reproduction

Use Node 24 with the project's installed dependencies. Run `pnpm test`
before each benchmark to compile the current source. Run
`node scripts/benchmark-roster-reopen.mjs` for one first read and five
repeat reads with fresh storage clones. The benchmark asserts every
ordered proof digest, player position and verifier count. The local
database is in memory. The maximum gap measures the delay between timer
callbacks including the final synchronous portion. The 4 ms target
applies to card batches only.

Run `node scripts/benchmark-populated-movement.mjs` for 101 positions,
10,000 homes and a separate 10,000-site comparison split among three
layers. This compares original exhaustive prompt and render radius
checks against the indexed results. It excludes drawing, sorting the
final visible subset, and network time. Run
`node scripts/benchmark-pwa-account-reopen.mjs` for the fresh-process
single-card case with 301 history events.

## Measured locally on December 12, 2026

The reference was `9e8d2165`. The updated version used the local working
tree. All accounts were synthetic. An isolated Next.js production test page
used the game's IndexedDB adapter, owner record, local verifier and restore
functions with a fresh database per seed. Each version seeded one
501-creature account. Each version then reopened both accounts twice, with
a fresh page per read and external and API requests blocked. The timer
started after fixture creation. Every ordered digest matched the stored
card, 501 full admissions occurred on each first read, and zero full
admissions occurred on all eight repeat reads. No external calls or page
errors occurred in this storage probe.

| Chrome IndexedDB, 501 cards | Reference | Updated |
| --- | ---: | ---: |
| First read, one sample each | 547.5 ms | 521.8 ms |
| Median repeat read, four samples each | 136.3 ms | 111.8 ms |
| Median of the longest timer gaps per repeat read | 114.8 ms | 29.2 ms |
| Worst observed repeat gap | 130.2 ms | 34.0 ms |

Repeat reads in milliseconds were 162.16, 130.73, 130.09 and 141.92 on
the reference, and 114.11, 106.97, 109.43 and 121.08 on the update. These
numbers cover local restoration only. They exclude game loading and scene
creation. Initial reads are too few to establish a reliable speedup.

Three Node 24.15 processes per version, each with five repeat opens, also
ran during local checks. Median repeat time fell from 220.0 to 127.5 ms.
The median longest gap fell from 135.5 to 31.7 ms. The worst updated gap was
59.9 ms under load. The separate fresh-process 301-event history case took
122.0 ms with a 27.3 ms maximum gap and one full proof admission.

For prompt selection and render filtering across 10,000 sites, exhaustive
checks took 0.369 ms at the median and 0.848 ms at p95. Indexed checks took
0.018 ms and 0.053 ms respectively. Setup cost 17.70 ms separately. All
101 results, including order, matched. Rebuilding indexes can still affect
frames on a large snapshot replacement. The 10,000-site grid was a CPU
test and was separate from the browser roster and shelter fixture.

## Gameplay checks

Two optimized local pages loaded the same 501-card gameplay fixture in
desktop Chrome at 390 × 844. Each version ran twice, six direction holds
per run. The measured frame interval was 33.34 ms at p95 on both versions,
with no gaps over 50 ms or browser long tasks during the sampled movement.
Median pointer down to observed world movement was 32.7 ms before and
32.5 ms after. The test did not establish a frame rate or input speed
increase. A previous session on this machine recorded a different cadence.
These samples exclude screen scanout and physical touchscreen latency.

At a fixed 1280 × 800 viewpoint, the reference submitted 104,765 triangles
and the update submitted 97,087. The difference was exactly 22 offscreen
birds × 349 triangles. Both kept 99 draw calls, 65 geometries and 19 textures.
The frame harness separately checked fish disappearing and reentering with
their own phase, frequency and position.

- Standing could not enter the low shelter. Crouching allowed entry.
  Jumping and standing were blocked inside. Standing worked after exit.
  Reopening the saved shelter preserved its head and crouched posture.
- The mission panel showed the next adventure and companion chapter.
  The crew panel showed all 42 pages, including the last nine creatures
  on page 42 and the original 12 after returning to page one.
- The imported-building fixture reopened twice with 501 cards and showed
  the crew. Gameplay pages logged the intentionally blocked multiplayer and
  atlas requests, with no uncaught exceptions in the completed runs.
- An earlier comparison mixed two baseline revisions in the temporary
  harness. Its failing run was discarded. The corrected comparison used
  matching source trees with only test routing and import paths adjusted.

## Qualification

The final `pnpm release:check` exited successfully. There were 4,840 passing
tests, zero failures and one skip requiring an enrolled disposable offline
sealing device. Type checking, architecture lock, local Receiz checks, MCP
conformance, lint, secret scan and the production build passed. Lint reported
six existing warnings under temporary civic-proof output. The build logged
dependency and circular chunk warnings. The local doctor reported missing
live API, checkout and webhook configuration. Registry digest for the
installed release was
`8d0b5b839d02d9efbd4306cc99410595a183705c2670b76d2567eaaaade99065`.

The work remained local. No new commit, remote CI, deployment, physical
phone test, personal account test or live multiplayer verification was made.

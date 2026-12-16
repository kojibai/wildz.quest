# Position continuity

## Contract before edits

The Receiz source and carried history laws and the installed SDK, MCP and AI skill contracts apply. Keep restorePlayStateSource, the owned atlas checkpoint union, creation compiler, admission and world journal as the existing readers and writers. Projection coordinates cannot admit a card, alter proof history, transfer custody or grant travel.

The movement reducer clamps even when the exact address can advance. Restore reconstructs only two numbers. The terrain cache, exploration rows, construction reach and field presence use numeric coordinates as keys. Heartbeat, field reads and room parsing must agree when origins differ. Keep legacy representations for existing saves and sealed events. Exercise the existing reducer, offline serializer, terrain patch, build reach, room and field service paths across signed seams. Reject inconsistent positions and preserve the cost of ordinary nearby steps.

## Local checks

- Run `pnpm test` to exercise `tests/wilds-world-frame.test.ts`. It covers signed decimal coordinates with over 300 digits, movement across the east and west boundaries, offline restore, map image export and import, encounter selection, travel authorization, peer visibility and the existing creation admission path. The building test compares the same admitted source and its collision geometry in neighboring frames.
- Two isolated mobile-sized WebKit sessions on the local guest server received one another at the same 40-digit X coordinate. A second pair at X 805306367.75 and 805306368.25 received each other half a metre apart across the original chart edge. The atlas copied X 805306367.75 and Z 0 to a test clipboard. No physical device or public server was used.
- In four separate local WebKit placements with external reads blocked, storage took 398–417 ms. The first visible result took 698–802 ms including worker startup. The reopen check reported one admitted build and one rendered collision.
- Run `node --expose-gc scripts/benchmark-mixed-frames.mjs` after the test compilation. In 100,000 synthetic CPU steps the walking, flying, swimming, building and market groups had no steps above a 60 Hz frame budget. One of 20 conversation steps took 25.46 ms. The walking presence benchmark measured 0.058 ms at p95 for 64 explorers with 32 roaming creatures each. These scripts exclude actual GPU draw time, device thermals and wide-area network costs.

## Scope entering the grid pass

The v11 transport accepts bounded input lengths and carries micrometre offsets. The atlas shows the current page and adjoining pages and retains more distant pages in the saved record. The legacy terrain obstacle, resource, site and settlement systems still use local identifiers in places. Test a harvest, a site discovery and a legacy settlement change at two distant addresses with matching local offsets before treating those systems as globally distinct. Keep existing source identities and sealed histories intact during migration. Qualify sustained travel, shared placement and reopen on physical devices separately.

## Grid identity contract

Regional resources, obstacle lookup and site admission currently use a pair of local numbers as both a cache key and a persistent identifier. Two pages one stride apart can alias. Carry exact integer tile indices in the existing identifier slots. Resolve them back through v11 addresses for source regeneration. Keep the legacy key and hash at the original address. Cache derived positions per observing frame. The canonical resource reader, harvest preview, construction clearance, site admission and atlas union remain the owning contracts. Exercise independent harvest, restored discovery and remote placement at identical local offsets.


## Grid qualification

- The grid pass carries signed decimal tile identities through the existing v11 address conversion. Only bounded offsets enter local rendering. The original chart retains its keys. Short original-chart keys skip arbitrary-precision conversion. Obstacle generation reuses its terrain sample and biome calculation reuses the tile key. This first pass retained one indexed view per immutable collection. See the boundary tests below for the subsequent changes.
- `tests/wilds-addressed-grid.test.ts` exercises positive and negative 305-digit positions, independently generated animals, plants and discovery keys, restored discovery history, and resource and construction admission. Two positions 49,152 metres apart share local offsets. The test harvests materials, completes two shelters, rejects a true overlap and replays the journal against a checkpoint. A second placement path creates separate continuous construction projects and foundation components and checks each spatial view after replay.
- Crew gathering, delivery and building tests reject a worker in another frame even at identical local coordinates. Existing event validation rejects shared object references. A completed site and its structure now carry separate copies of the same address.
- Isolated iPhone Safari ran 100,000 synthetic coordinate steps across 10,000 animation callbacks in 166.663 seconds. No address mismatches or callback gaps over 40 ms were observed. The slowest ten-step batch measured 2 ms. The on-device lookup, harvest, discovery and placement probe took 21 ms and 29 ms on first runs at 41 and 305 digits, then 9 ms and 17 ms on repeat. The resulting identifiers matched Node.
- In a separate local test, iPhone Safari and Mac WebKit were half a metre apart at a 41-digit coordinate. Each received 25 responses, saw the other explorer and verified the other's synthetic construction site through a separate read, with zero reported errors. The server used the field presence implementation and an isolated in-memory transport for test builds.

## Qualification limits

The physical probes ran before the final local replay and continuous construction changes. They exclude production synchronization, GPU rendering of a full game, hours of thermal load and iPhone memory profiling. The tests cover distant independent construction and the earlier creation seam test. Those probes did not test continuous components on adjacent frames. Public coordinate input has an 8,192-character combined budget and v11 offsets have micrometre resolution. Persisted legacy records keep their original meanings.

## Initial local run

The suite passed 5,359 tests with zero failures. One offline sealing test requires an enrolled disposable test directory and was skipped. Changed-file lint, Receiz SDK conformance and the architecture lock passed. The production build succeeded with a circular chunk warning.

The 100,000-step mixed CPU benchmark recorded no steps above 16 ms. Maximum observed times were 1.32 ms walking, 2.09 ms flying, 0.36 ms swimming, 0.25 ms building, 2.22 ms in market and 15.71 ms for the conversation workload. Post-GC heap samples went from 45.47 to 46.67 MB while the benchmark retained timing arrays. The 64-explorer presence test with 32 roaming creatures per explorer took 0.0662 ms at p95. These are test workload timings and exclude network, speech synthesis and GPU time.

## Boundary contract

The production component index and geometry selector discarded a building when its origin differed from the viewer. A probe 2 m inside the positive X boundary found one piece at -1 m and zero at +1 m. The distance was 3 m. A second risk was using raw local positions from unrelated frames in the steward renderer. Keep the original record, component verification, contribution lineage and replay untouched. Apply the existing creation frame translation to derived geometry, spatial queries, terrain, support and interaction only. Test both directions, negative and diagonal boundaries, repeated crossings, detached records and cold replay. A distant equal local offset must never appear nearby.

## Delayed travel contract

A disposable WebKit run reproduced four active travel observations settling after a newer training event. The local gameplay writer supplied the earlier observation pulse as the append coordinate. The existing history reader correctly rejected each regression. Keep the verified parent, its monotonic Kai order and the original milestone ID, time, pulse and growth evidence. Use appendLivingCardHistory and test a delayed checkpoint through verification, offline serialization, reopen and duplicate replay in creature-history-game-state.test.ts. No change to history acceptance rules.

## Local boundary and endurance checks, December 16

The spatial index now includes the adjacent 256 m strip in each direction. The four views that can meet at one corner share the immutable source. A changed or mutable source still gets fresh queries. The renderer, placement tools, supports, collision and landscape use the viewer's frame. While terrain projection is in flight the last admitted ground is translated directly from its original view. The creature uses the same deck support as the explorer and its steering targets move with the frame. Camera checks visit the part of a dense mountain grid that intersects the sightline.

`tests/wilds-continuous-builder.test.ts` checks a finished foundation in 30 views, including signed edges, diagonal crossings, a 305-digit coordinate and return trips. It checks the index, mesh location, support, obstacle, terrain before and after a worker update, collision rejection and unchanged source. Separate tests exercise offline reopen, dense terrain and deck traversal.

### What retained memory

A Chrome heap snapshot after 12 rounds showed 181,038 atlas player records. Stable ordering of the visible actors alone left 182,000. Retainer paths ran through callbacks holding earlier campaign renders and a worker listener holding whole inputs. Isolating those callbacks and limiting the listener's inputs reduced the count to 28,000. Binding animal position readers to only the position collection and ID reduced it to 22,000. These are object counts across synthetic response generations. No player, card or history was pruned. The short diagnostic runs used explicit garbage collection. The endurance runs did not.

### Reproduction

1. Run `pnpm test`, then `node --expose-gc scripts/benchmark-construction-seam.mjs` for 432,000 index lookups among 10,000 pieces. This measures the broad phase alone.
2. Run `node scripts/prepare-gameplay-soak.mjs`, `pnpm build` and `pnpm start -p 3197 -H 127.0.0.1`. Use a disposable browser with touch emulation.
3. Run the Playwright function in `scripts/check-gameplay-soak.js` with `(page, {durationMs: 7200000, modes: ["flight"], report})`. For a water run use `modes: ["swim"]`. The optional report callback takes the game page and round metrics. For the Chrome heap samples use CDP Runtime.getHeapUsage and Memory.getDOMCounters on the game page between rounds. Keep the samples outside that page.

The game imported a synthetic 256-card identity. Each atlas response contained 1,000 records, with a subset near the player. All other API reads returned 503 and outside requests were blocked. The harness used the joystick, tried flight when available, asked four rotating questions, previewed and adjusted foundations, inspected prior stakes, minimized and restored the tray, bonded, switched Market tabs and returned. Flight and movement depend on in-game conditions. A confirmed plan counts when the placed-plan controls appear. This does not measure a paid build or public sync.

Callback times are rounded requestAnimationFrame intervals. They include frame scheduling, background load, other browser sessions and some overlapping test/build work. They do not measure actual GPU presentation. Heap values are decimal MB of used JS heap and exclude native, audio and GPU allocations. Audio timings run from sending text to the first 24 kHz Web Audio buffer start call. No physical speaker output, microphone input, external multiplayer, public persistence or iPhone thermals were tested in this pass.

### Deck replay and cost

Run `node scripts/prepare-gameplay-soak.mjs --edge` and pass `{modes:["edge"]}` to the same browser function. It delays only the adjoining frame's terrain worker request by five seconds and saves before, across and return images in `tmp/gameplay-deck-*.png`. The local mobile Chrome replay recorded X 805306367 → 805306370 → 805306367. The deck, explorer and companion were visible in all three images. The harness checks the actual coordinates and the delay. Review the images for visual continuity. A separate crossing without screenshot overhead measured 17 ms p95, 83 ms maximum on the way out and 33 ms maximum on return. These samples cannot rule out a missing intermediate frame.

A pre-cache alternation probe spent 4.007 ms at p95 rebuilding views over 80 lookups. The revised 432,000-query probe found the same original component on every query. The first visit to each frame took 17.83, 4.75, 2.25 and 1.86 ms. Subsequent lookups had a maximum of 0.156 ms, with no interval above 16 ms and a post-collection heap delta of −687,600 bytes. Cold validation can still exceed a frame budget. Under simultaneous compilation and tests a separate probe saw three warm outliers above 16 ms. The fixture isolates component indexing and omits mesh and shader work.

### Timing and audio controls

One pair of runs crossed macOS host sleep. The wall clock advanced while browser frames stopped, so neither counts as a continuous endurance pass. A separate control outside Wildz played a silent 100 ms buffer. After 2.3 seconds the default output reported a running context at 5 ms without an end event. A Chrome virtual output advanced normally. For the repeat runs, `durationMs` counts at most 250 ms per callback and records the full interval in the timing histogram. Set `virtualAudio:true` in Chromium to render Web Audio in real time without a physical output. The default behavior and shipped game use the normal output. A physical-device wake and speaker check is still needed.

Before the last recordings, a 12-minute WebKit water test finished 41 rounds with 41 audio starts. Median start was 121 ms and three exceeded 8 seconds. Two were exact public lines, and the third included quoted player speech. Only complete public clips qualify for the optional pack. Names and quotes still use live synthesis. The original six files are byte-identical. The new 24 optional files total 3,945,360 bytes on disk. The original conversation selection and signed memory paths do not depend on these files.

The longer Chrome run exposed a missing start for “I can hear you over the rain. Go on.” The final additional group covers that line and four related public responses. A separate local Chrome check passed the exact text through packedCallEnd and packedCallAudio and played all 30 combinations across the two voices and three blend settings to an end event. The six rain clips started in 10–25 ms from lookup. This excludes dialogue selection and does not establish a general speech deadline.

### Endurance results

These are separate local production runs in desktop Chrome with a 390 × 844 touch viewport at 2× pixel density. The first two ran for two hours each. The last two ran concurrently for one hour each on separate pages. The latter pair includes the extra weather recordings. All four precede the dense construction optimizations below. No WebGL context was lost during these runs.

| Scenario | Completed rounds | Frame callbacks | Gaps over 50 ms | Worst gap | JS heap early → late, peak (MB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Before releasing stale callbacks | 256/316 | 427,708 | 393 | 1,017 ms | 118 → 1,115, peak 1,180 |
| After releasing stale callbacks | 323/323 | 430,581 | 311 | 383 ms | 87 → 145, peak 190 |
| Walk, flight and build | 158/158 | 216,279 | 35 | 467 ms | 84 → 116, peak 129 |
| Water | 214/214 | 216,034 | 71 | 100 ms | 79 → 86, peak 105 |

Early and late heap figures are medians over the first and last 15 rounds. In the first run, 60 attempts timed out waiting for Rotate while the existing stake inspector was open. The revised script explicitly chooses Build another before rotating. The two runs also differ in audio output and timing controls. The retained-object snapshots above isolate the memory change more directly.

The second two-hour run processed 10,384 atlas updates, confirmed 54 placements and inspected prior plans 199 times. One of 323 responses had no completed audio. In the following pair, all 372 responses produced text and completed audio, including 17 plays of the missed rain line. Start times had an 88 ms median and 141 ms p95. Two personal replies quoting remembered speech took 6,399 and 8,963 ms. Frame callback p95 rounded to 17 ms in each phase. A long gap late in Build prompted the dense replay.

### Dense construction replay

After test compilation, run `node scripts/benchmark-construction-plans.mjs`. The fixture issues 54 actual placement attempts through WildsWorldService. It admits 47 plans, checks their contents against a detached projection, reopens the save, and rotates a preview at a clear and an occupied location. To exercise the mobile layout, use `node scripts/prepare-gameplay-soak.mjs --dense` and supply `modes: ["dense"]` to the same browser harness. The player initially stands away from the cluster. The direct benchmark also places the pointer inside it.

The records exceeded the 4 MiB serialized key budget. Scanning them in order could evict the next proof before every read. The existing bounded proof cache now gives deeply immutable construction data a weak lookup by object and validator. Each LRU token holds neither the source nor a serialized copy. Detached inputs still undergo their own checks. Owner projection now uses the same verified rows for ownership and receipt selection. Projecting the held 47-plan save fell from 521 ms to about 5 ms in a local probe. A detached copy still took 223 ms.

A browser CPU profile also showed repeated stage geometry checks in terrain and obstacle selection. Private JSON rows now receive the same immutable handling as worker transfers before normal admission. Only verified, unchanged components can reuse validation during rotation. A changed coordinate with the same head fails the cold restore test. In the 47-plan benchmark cold restore plus merge took 450 ms. Before reuse the occupied-site preview took 52–64 ms. With reuse, 19 warm rotations had a median of 1.14 ms and a maximum of 2.88 ms. The occupied spot still rejected every attempt. The clear location had a warm median of 0.54 ms.

### Final production browser checks

The offline deck run crossed from X 805306367 to 805306369 and returned to 805306367. Before, across and return captures showed the explorer and companion still on the deck. One derived terrain message was delayed five seconds. There were three callback gaps above 50 ms with PNG captures, worst 183 ms. A separate run with `modes: ["edge"], deckTrips: 10, deckScreenshots: false` confirmed all 20 crossings by HUD coordinate, with 10 delayed terrain messages. Of 2,076 intervals, p95 was 17 ms and one reached 67 ms. The automated check measures the route, worker delay, page errors and WebGL context loss. It does not inspect every rendered pixel.

The first 47-plan Chrome run had 68 Build gaps over 50 ms in 10 rounds, worst 1,383 ms. The intermediate 15-minute run with the owner-cache change had 171 such gaps in 34 rounds, worst 733 ms. On the final production build, the five-minute repeat completed 10 rounds, 933 atlas responses, four confirmed plan screens and 10 completed voice replies. None of the 18,236 callback intervals exceeded 33 ms. Peak sampled JS heap was 112 MB. These are repeated scenarios with different player paths and counts of successful placements. The final dense run is shorter than the preceding endurance passes.

Local production build, changed-file lint, Receiz conformance and architecture lock passed. The local test suite passed 5,371 tests with no failures. One v127 test requires a disposable offline seal directory and was skipped. The production bundler still reports circular chunk and dynamic dependency warnings. Public multiplayer and live release checks remain separate.

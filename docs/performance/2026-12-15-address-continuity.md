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

- The grid pass carries signed decimal tile identities through the existing v11 address conversion. Only bounded offsets enter local rendering. The original chart retains its keys. Short original-chart keys skip arbitrary-precision conversion. Obstacle generation reuses its terrain sample and biome calculation reuses the tile key. Construction retains one indexed view per immutable collection and replaces it on a frame change.
- `tests/wilds-addressed-grid.test.ts` exercises positive and negative 305-digit positions, independently generated animals, plants and discovery keys, restored discovery history, and resource and construction admission. Two positions 49,152 metres apart share local offsets. The test harvests materials, completes two shelters, rejects a true overlap and replays the journal against a checkpoint. A second placement path creates separate continuous construction projects and foundation components and checks each spatial view after replay.
- Crew gathering, delivery and building tests reject a worker in another frame even at identical local coordinates. Existing event validation rejects shared object references. A completed site and its structure now carry separate copies of the same address.
- Isolated iPhone Safari ran 100,000 synthetic coordinate steps across 10,000 animation callbacks in 166.663 seconds. No address mismatches or callback gaps over 40 ms were observed. The slowest ten-step batch measured 2 ms. The on-device lookup, harvest, discovery and placement probe took 21 ms and 29 ms on first runs at 41 and 305 digits, then 9 ms and 17 ms on repeat. The resulting identifiers matched Node.
- In a separate local test, iPhone Safari and Mac WebKit were half a metre apart at a 41-digit coordinate. Each received 25 responses, saw the other explorer and verified the other's synthetic construction site through a separate read, with zero reported errors. The server used the field presence implementation and an isolated in-memory transport for test builds.

## Qualification limits

The physical probes ran before the final local replay and continuous construction changes. They exclude production synchronization, GPU rendering of a full game, hours of thermal load and iPhone memory profiling. The tests cover distant independent construction and the earlier creation seam test. Continuous components are still indexed by the current frame, so visibility of a component across an adjacent frame edge remains unqualified. Public coordinate input has an 8,192-character combined budget and v11 offsets have micrometre resolution. Persisted legacy records keep their original meanings.

## Final local run

The suite passed 5,359 tests with zero failures. One offline sealing test requires an enrolled disposable test directory and was skipped. Changed-file lint, Receiz SDK conformance and the architecture lock passed. The production build succeeded with a circular chunk warning.

The 100,000-step mixed CPU benchmark recorded no steps above 16 ms. Maximum observed times were 1.32 ms walking, 2.09 ms flying, 0.36 ms swimming, 0.25 ms building, 2.22 ms in market and 15.71 ms for the conversation workload. Post-GC heap samples went from 45.47 to 46.67 MB while the benchmark retained timing arrays. The 64-explorer presence test with 32 roaming creatures per explorer took 0.0662 ms at p95. These are test workload timings and exclude network, speech synthesis and GPU time.

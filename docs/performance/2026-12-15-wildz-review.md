# Wildz performance and gameplay review, December 15

The strongest moment is asking a companion about the place you are exploring together. In the underwater test the creature answered “I can feel the water all around me. Shall we drift together?” The voice can land almost immediately when the game already has the right sounds. A new sentence can still interrupt that rhythm for seconds.

## Scorecard

Overall **B+** for the current experience. Grades are my judgment of the build, based on local runs, earlier qualification, the supplied gameplay examples and code review. Hardware and live-service coverage affect confidence. This is a product assessment, with no external player study.

| Area | Grade | Evidence and next check |
| --- | --- | --- |
| Companion identity and interaction | A | Different terrain produced relevant answers. Test long, unscripted exchanges for repetition and corrections. |
| World, weather and exploration | A− | Distinct surface and underwater scenes. Check distant silhouettes and weather transitions on a sustained climb. |
| Movement and camera | A− | Flight and water stayed responsive in the local sample. Repeat dense obstacle routes on a warm phone. |
| Bond, collection and progression | A− | Fast Bond callbacks and tests for capture, lineage, training and retirement. Validate discovery pacing with new players. |
| Battle and long-term challenge | B+ | Battle state and recovery have regression coverage. Difficulty and long-term balance need player data. |
| Building | B+ | Placement simulation and preview panel exercised. Large shared settlements still need a multi-device session. |
| Voice, calls and animation | B− | Exact clips start quickly. Generating unfamiliar speech dominates conversational delay. Verify mouth timing against actual speaker output. |
| HUD and accessibility | B+ | Keyboard, safe area and reduced motion checks passed. The mobile HUD is dense. Test larger text and one-handed use. |
| Market and commerce | B | Preview lookup scales well. Test a populated feed, interrupted checkout and delivery against a test account. |
| Identity, saves and continuity | A− | Exact offline history survived reopen. The earlier million-turn iPhone projection used a previously verified head. Full cold admission on that device remains open. |
| Mobile endurance and recovery | B+ | The accelerated session and desktop WebKit checks are encouraging. Measure peak memory, heat, audio interruption and background return on physical iOS. |
| Release confidence | B+ | Local suite and production build passed. Enrolled-device sealing, CI, deployment and production verification have separate evidence requirements. |

## What changed

Coherent revision `484d93c` tries the entire recording first and reuses shorter recordings only at natural pauses. Wildz now recognizes the existing field banks during calls and can match a previously spoken multi-sentence group inside a fresh reply. It checks coverage through the end before splitting. A changed name or punctuation still requires a matching clip or live rendering. The existing playback clock, mouth animation, six-clip session budget, proof voice, wording and owner boundary stay in place. No new model, persistent transcript, or speech library was added.

The gallery was searching every card and parsing the target owner again for every candidate on each preview read. It now searches only the asset bucket already used for listing display, with the same proof digest and owner check. A changed revision cannot supply the artwork. Admission, settlement and original evidence are unchanged.

## Measurements

- Desktop WebKit with compiled playback modules and real public Kokoro audio scheduled the first non-silent sample in **85 ms** for “There you are! I missed you. Right here.” and **37 ms** in the reverse order. Four clips finished across two replies with two file reads. This isolated check starts with the text already available.
- Local production WebKit, simulated recognition, new remembered sentence containing “My wren sang 44 times.” Dispatch took **2 ms**, the worker **8,060 ms**, first scheduled sound **8,111 ms**, completion **11,376 ms** from final transcript. The 500 ms target for entirely new material remains open. The number varies by run, so differences from earlier tests cannot establish a speedup. Speaker output and recognition time are outside these measurements.
- In 101 preview lookups across 5,000 synthetic cards, scan median and p95 were 0.4118 and 0.8748 ms. Reusing the asset index took 0.0007 and 0.0012 ms. This excludes building the shared index, image decoding and painting. A separate test checks the number of key evaluations with conflicting claims.
- In 100,000 mixed CPU steps, no operation exceeded 16 ms in this run. The slowest of 20 dialogue operations took 14.97 ms. The baseline had one 38.24 ms outlier. There are too few dialogue samples to attribute that difference to the patch. CPU steps exclude rendering and speech synthesis.
- Four simulated hours ran 320,000 ticks and verified 3,091 events after an offline reopen. The final retained JS heap after forced collection was 40.75 MB with a 4.13 MB serialized save. This excludes graphics, audio and OS memory.
- Two 256-card identity round trips took 63 and 12 ms to prepare, 12 and 10 ms to bind, 29 and 15 ms for file and binding checks, 207 and 193 ms to extract, then 4 and 2 ms to restore. Extraction remains the largest step.

## Browser observations

The production build ran in desktop WebKit at 390 × 844 with a 487 × 1054 world canvas, synthetic 256-card saves, a simulated 1,000-player Atlas and unavailable external services. The Market showed its offline empty state. Browser callback intervals include UI work and cannot establish display frame rate.

One round each of the flight and water routes recorded 2,880 intervals with no page errors or WebGL loss. Three intervals exceeded 50 ms, one during walking and two during Market. The Market phase included screenshot capture. Both in-game replies scheduled two clips, starting at 155 ms. A separate pass excluded screenshots.

The pass without screenshots recorded 2,817 intervals with no page errors or WebGL loss. There were six intervals over 50 ms. Both replies played two clips with first buffer starts at 118 and 135 ms. These are buffer starts from submission, a different measurement from the speech probes above.

| Activity | p95 interval in ms | Longest interval in ms |
| --- | ---: | ---: |
| Walk | 20 | 39 |
| Flight | 19 | 123 |
| Swim | 20 | 74 |
| Reply, flight route | 18 | 35 |
| Reply, water route | 20 | 354 |
| Build | 19 | 258 |
| Bond, worst route | 18 | 36 |
| Market, worst route | 33 | 41 |

These gaps deserve follow-up even though the simulation met its budget. A phase label alone cannot distinguish game work from WebKit scheduling or system load.

A third pass with input and animation callback timing recorded 2,826 intervals, with one 76 ms gap during water travel. The longest individually measured animation callback in that interval took 3 ms. The page stayed visible. Both replies completed with first buffers at 139 and 132 ms. The larger gaps in Build and Reply did not recur. Their cause remains unresolved. Next, capture a physical Safari timeline across water entry, Build and the first uncached reply, including tasks between callbacks, rendering and memory.

## Reproduce locally

Use Node 24. Run `pnpm test`, then `node --expose-gc scripts/benchmark-mixed-frames.mjs`, `node scripts/benchmark-market-discovery.mjs`, `node --expose-gc scripts/benchmark-long-session.mjs` and `node scripts/benchmark-identity-roundtrip.mjs 256`.

Use Playwright CLI with desktop WebKit from the repository root. Run `run-code --filename scripts/check-voice-reuse.js` for the isolated replay. For gameplay and new speech, run `node scripts/prepare-gameplay-soak.mjs`, build production and serve it on 127.0.0.1 port 3197. Use `scripts/check-voice-onset.js` starting on `about:blank#novel`. Run `scripts/check-gameplay-soak.js` for the full routes. For this review a temporary copy stopped after one round per route and logged canvas dimensions. The 10,000-interval release harness remains unchanged.

The local suite reported 5,259 passes, no failures and one skip for offline sealing on an enrolled device. Type checking, lint, the Receiz architecture lock, checks, conformance and secret scan passed. The production build completed with circular chunk and dynamic dependency warnings. See the [earlier physical Safari record](2026-12-14-companion-calls.md) for device-specific limits.

# Field speech and movement checks

## Scope and source

The held leader still chooses the exact line through `noticeField`. Its inputs, cadence, first-name eligibility, weather, memories and route decisions are unchanged. The audio renderer has no authority over a turn. Unavailable audio never gates the caption, proof or history. The existing Receiz voice lock still selects the timbre, rate, pitch, moment and breath. The existing source-filter instrument remains available for chat. Walking speech uses Kokoro. There is no operating-system voice or remote voice service.

- Source boundaries include the installed Receiz SDK, MCP server and AI skills at 129.5.0, the source and continuity laws, `docs/RECEIZ_V120_CREATURE_VOICE.md` and the offline acoustic renderer decision.
- The reference ledger covers Three.js audio workflows, gameplay workflows, physics engine selection, debug and profiling checklists, mobile input, scene debugging, performance profiling and Playwright. No physics engine, identity, asset history or settlement changes.
- Reproduction uses the local pinned model in `public/models/onnx-community/Kokoro-82M-v1.0-ONNX`, Node 24 and FFmpeg with libmp3lame. The requested local Kokoro renderer needs no ElevenLabs account or credentials.

## Audio matrix

| Trigger | Source and delivery | Lifetime |
| --- | --- | --- |
| Nearby reachable trail | `field-trail-lines.ts` and `field-trail-packs.json` in `src/features/play`. Run `node scripts/render-field-voice.mjs --trails`. The manifest lists the input for each clip, byte boundaries, SHA-256 and paths under the model's `field/` directory. | 50 clips per bank, mono MP3 at 24 kHz and 80 kbps, one on-demand bank per timbre. 12 places, 27 distances, 8 bearings, “right here” and two invitations. |
| Named public field sentence | Existing recorded public line plus local synthesis of the exact current address with its ending. Match the complete sentence before playing. | The active leader's in-memory phrase cache only. No name or route in the network request, persistent key or generated asset. |
| All neural phrases | Remove half the middle of sustained quiet at internal punctuation. Use a 3 ms crossfade in quiet samples. Leave gaps under 100 ms alone. Halve join padding to 30 ms for clauses and 45 ms for sentence boundaries. | One-shot playback through the existing voice graph. Original audio and delivery remain reusable. |

The two base voices are af_heart and am_michael with 5%, 11% and 17% alternate blends. The game applies the current voice rate and live delivery. The address uses the actual worker blend. No loops or additional audio contexts for playback. The current game gesture unlock, visibility cancellation, volume, mute, chat priority and waveform-driven mouth continue to apply. The optional banks fit in the existing service worker voice cache after first use. The initial install list is unchanged. A missing, slow or invalid bank falls back to local inference. An unprepared name can still take longer than 500 ms.

## Cadence measurement

Decode af_heart at 11% alternate from the checked-in moment bank with FFmpeg to 24 kHz float samples. Compare the longest internal run below .003 absolute amplitude before and after the playback edit, before voice conditioning. No silence at the start or end is counted.

| Original line | Before | After |
| --- | ---: | ---: |
| If I sit right here, we both get warm. | 179.8 ms | 89.9 ms |
| Even after a win, I like this part best. | 176.1 ms | 88.0 ms |
| This is where we met. I remember you. | 197.0 ms | 98.5 ms |
| Same roof, same little taps. I like being back. | 348.0 ms | 174.0 ms |

This measures audio gaps. Inference that outlasts the previous phrase can add separate waiting time. A short complete comma sentence now stays in one render. A partial stream can still start on the first clause.

## Local checks

Use the local production build with an isolated 440 × 956 guest browser, tap Jump, observe the caption, log the first 24 kHz Web Audio source scheduling call and wait for the end event. Timing excludes device output latency. The controlled fixture supplies the observation of an accessible unvisited canopy route 14 m west, or a prior meeting and the test address Ari. Nothing is written to a real player's account. Report individual runs, not percentile guarantees.

### Movement and weather

The single-cell obstacle path preserves stable order and falls back for unsorted entries or duplicate keys. A local Node 24 comparison against the prior Map and sort implementation produced identical results across 1,800 positions. Each batch used 60 passes over those positions with 512 simulated obstacles in 16 m cells. Median of five batches, 108,000 queries each, was 222 ms before and 145 ms after. The host was also building the game. These wall times describe a synthetic workload, not an end-to-end frame rate.

Only a soft recalled-place reaction triggers the glance back, blink and nod. It uses the existing companion confidence and motion setting. First discoveries retain their celebration. Exposed wet animals shake once when a shower clears, staggered with the existing variant. Shelter, attention, snow and resume paths have regression checks. These gestures change only presentation.

### Browser results

Local production build `X2tmLsnVKnSKvcZjYhUqn`. The trail fixture displayed “A path in the trees 14 m west. Want to peek?” and finished playback without starting the neural worker. The prior unmodified offline guest observation of this sentence was 6,184 ms. The fixtures and host workloads differ.

| Caption to first scheduled PCM | Chromium | WebKit |
| --- | ---: | ---: |
| Trail, fresh guest | 23 ms | 29 ms |
| Meeting with a cold private address | 3,326 ms | 4,304 ms |
| Meeting with an existing cooldown allowing preparation | unmeasured | 21 ms |

The prepared test seeded a 6.8 s remaining cooldown in the fixture only. Production cooldowns were unchanged. The cold test queued only “Ari.” on the worker. The earlier first pass rendered the entire line in 5,387 ms and 8,285 ms respectively. These are distinct randomized guest leaders. The final cold named buffers contained two quiet runs of 86 and 97 ms in Chromium and 99 and 95 ms in WebKit. The 500 ms target remains open for unseen names on a cold worker and arbitrary new lines.

For the trail, add 12 ms scheduling lead and roughly 8 ms or 87 ms of initial low-level samples respectively, plus actual hardware output latency. The walk sample after playback was 2.7 seconds with frame intervals at p50/p95 of 16.7/16.7 ms in Chromium and 16.7/17.7 ms in WebKit. This is a short desktop-hosted mobile viewport check. No physical iPhone, long-session thermal test or live deployment was exercised.

The requested file was found offline with a matching digest in both browsers and zero entries in the per-leader replay store. After explicit fixture downloads of all six banks (5,364,960 bytes total), both browsers decoded 300/300 clips with the network disabled. Production playback requests only one bank for the current timbre, 856–934 KB. Guest runs logged unavailable local wallet, profile and card endpoints (401, 503 and 404). The audio probes recorded no script errors.

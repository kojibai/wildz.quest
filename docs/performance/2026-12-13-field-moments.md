# Field voice on a familiar trail

The field observer still chooses every word, cue, tone and target. Only a complete, matching public sentence can use the new audio. An inserted player or companion name, a direction, a private story or even one changed character stays on the existing live path. No new replay entry records which creature visited a place or experienced a milestone. The current proof controls the delivery under the [voice contract](../RECEIZ_V120_CREATURE_VOICE.md). A cached file has no authority over the creature or its history.

## What changed

* The 33 installed lines are unchanged. Another 91 fixed sentences now cover shared places, care, battle outcomes, campfires, travel and world events. The new 546 recordings total 15,138,024 bytes across 102 optional files. The player requests a single file of at most 191,784 bytes for a match. The new audio files are excluded from the install list.
* The optional index, file read, digest and decode share the existing 250 ms budget before falling back to live synthesis. Both voice families use three approximate timbre blends. The existing tempo, pitch and expression processing runs on each playback. Cold personalized speech and a first encounter with missing audio can still take seconds.
* A preview can run before service worker activation. In that case the browser saves the verified public bytes directly in the existing voice cache. A controlled request uses the worker. The recording contains only the public line. Neither branch writes proof, memory or account state.
* Regenerate the separate banks with Node 24 and FFmpeg using `node scripts/render-field-voice.mjs --moments`. The generator checks the local model hashes, uses a temporary PCM file and checkpoints completed groups under ignored tmp. Rerendering the last group reproduced the same manifest digest.

## Local method

Serve `pnpm build` with `pnpm start -p 3196 -H 127.0.0.1`. A Playwright test fixture in an isolated guest browser supplies a quiet companion with one prior meeting at the current position, no name, no competing signal and no nearby events. It changes only the in-browser observation input. No real player's history is loaded or written. The scored sentence is “This is where we met. I remember you.” The probe taps Jump, times the first visible balloon to the first 24 kHz buffer scheduling call, waits for playback to end, then walks forward for 4.1 seconds. A 12 ms scheduling lead and physical audio output latency are outside the measurement. Guest identity and scene vary. Each run is a single observation.

Before this change the Chromium guest waited 5,706 ms after the caption, including 4,007 ms after the worker became ready. Walking p50 and p95 were 16.7 ms with 119 draws, 133,508 triangles and a 95 MiB heap snapshot. The first optimized run measured 20 ms in Chromium and 12 ms in WebKit. With concurrent tests, Chromium frame intervals reached 33.3 ms. Both browsers decoded all 546 optional clips offline after explicit test downloads. Neither browser retained the first optional file automatically in that first pass, prompting the activation correction.

## Final verification

Local production build `TdRAxgaWg3fDP3BJeqg7a`, 440 × 956 guest browsers, empty replay stores and a 440 × 956 drawing buffer. Both browsers finished the meeting line without a worker request. With networking then disabled, the single requested file was present and its digest matched in each browser. No per-creature replay key was written.

| Browser | Caption to scheduling | Frame p50 / p95 | Final draws / triangles |
| --- | ---: | ---: | ---: |
| Chromium | 35 ms | 33.3 / 33.3 ms | 125 / 112,358 |
| WebKit | 16 ms | 16.7 / 17.7 ms | 149 / 152,322 |

The Chromium guest used 99 MiB of JS heap. Encoded JS resources summed to 8,760 KiB versus 8,734 KiB in the baseline. Geometry and texture counts were unavailable in this build. The offline Chromium walk also measured 33.3 ms. A blank tab in the same session showed 33.3 / 33.4 ms on animation frames, so this run cannot establish a change in game frame rate.

The offline reopen without the observation fixture generated a real direction, “A path in the trees 14 m west. Want to peek?” via the existing live worker. It finished, but took 6,184 ms to schedule. This is the next measured voice bottleneck. Local guest wallet and profile/card endpoints returned 401, 503 and 404. Offline remote requests failed as expected. No voice error was observed. There is no measurement of physical iPhone audio output, CI, deployment or live traffic.

Local full suite before the final cache-write correction passed 5,109 tests with one skipped v127 offline seal test. After the correction, all 92 focused field, voice and PWA tests passed, as did production build, typecheck, scoped ESLint, Receiz architecture lock, check, conformance and secret scan. Build warnings concerned circular chunks and a dynamic dependency in web-worker.

## Reproduction notes

The modified modules are `field-voice-lines.ts`, `field-voice-cache.ts`, `field-voice-pack.ts`, the generated moment index and packs, the renderer script and `tests/wilds-field-voice-pack.test.ts`. The observer and its tests have no changes. Browser probes and the offline screenshot are local in `output/playwright/recall.js`, `mom-check.js`, `mom-real.js` and `field-moments-offline.png`.

The local Three.js debug profiler references used were all available. Each path below is relative to the skill folder.

| Read | Reference | Use |
| --- | --- | --- |
| Yes | references/debug-profile-checklists.md | Baseline, worker and audio paths |
| Yes | references/checklists/performance-profile.md | Frame timing, resource totals and draws |
| Yes | references/checklists/scene-debugging.md | Canvas, scene, screenshot and errors |
| Yes | references/checklists/mobile-input.md | Phone viewport and audio unlock |

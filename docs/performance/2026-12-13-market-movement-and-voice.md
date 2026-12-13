# Market, movement and voice · 13 December 2026

Baseline commit `e5d7b9b9`. All timings below are local. The game keeps its existing render quality, camera, gameplay timing, visible card fronts and voice model.

## Where time went

* Market discovery scanned the collection for every active listing even when the player had no filters. The gallery repeated that work while images decoded. The current collection now owns a lookup by asset ID. Each lookup still checks the seller coordinate in the original order. Search normalizes each candidate once. Exact integer prices are parsed once per candidate when needed. Phone entry starts in the correct column count. Two visibility observers serve all rows in a scroll root. First screen preparation stops after enough candidates to fill the requested rows.
* Overlapping public reads of the gallery share the same pending request. Its result or error is discarded on settlement. Offers, responses and purchase authorization retain their separate fresh reads. No changes to held proof, admission, history, identity, settlement or transfer. See the Receiz source authority invariants and proof object history continuity law.
* The service worker waited for full response bodies to reach Cache Storage before forwarding shell misses, static assets, audio, models and public card and sanitized profile reads. It now streams the original response and keeps the write alive with `waitUntil`. Existing admission checks, offline fallbacks and complete shell and model installation conditions remain in force.
* In alternating spatial queries, a single remembered cell range repeatedly fell out of use. Each static index now keeps four recent bounds with original candidate order, duplicates and oversized fallback. Exact contact tests still run for the current position.
* The field companion previously waited for the caption before starting the local acoustic worker. An audible nearby leader can now use the first observation period to start it. Only the existing proof voice renders the admitted line. The active leader reuses the same six-entry in-memory raw phrase cache as a conversation, scoped to the leader, owner and private address. Kai timing and emotional delivery are reapplied on playback. No spoken text or waveform is persisted.

## Reproduction

After `pnpm test`, run `node scripts/benchmark-market-discovery.mjs`, `node scripts/benchmark-movement-hot-paths.mjs` and `node scripts/benchmark-aerial-neighborhood.mjs`. The discovery benchmark uses 5,000 synthetic listings and 5,000 collection rows in reverse order. It excludes networking, artwork and React rendering. The movement benchmark uses 10,000 records and warmed batches of 2,000 queries. The measurements isolate CPU work.

## Profiling checklist

Three.js debug profiler references under `~/.codex/skills/threejs-debug-profiler/`

| Read | Reference | Checks | Read failures |
| --- | --- | --- | --- |
| Yes | `references/debug-profile-checklists.md` | Reproduction and baseline | None |
| Yes | `references/checklists/scene-debugging.md` | Visible world, camera, draw activity, browser errors | None |
| Yes | `references/checklists/performance-profile.md` | Frame intervals, CPU queries, resource requests, voice startup | None |
| Yes | `references/checklists/mobile-input.md` | Phone viewport, tap, movement and modal navigation | None |

## CPU results

| Median work | Before | After |
| --- | ---: | ---: |
| Featured selection | 51.38 ms | 0.08 ms |
| Two-term search | 50.52 ms | 2.55 ms |
| Ascending price | 54.20 ms | 2.17 ms |
| Single cell query | 0.101 µs | 0.032 µs |
| Alternating four neighborhoods | 5.865 µs | 0.046 µs |
| Ordinary movement without contacts | 3.38 µs | 3.57 µs |
| Aerial query batch, 1,000 samples | 0.85 ms | 0.82 ms |

Use the same machine without a simultaneous build for comparison. Ordinary movement without contacts stayed close to baseline. The improvement is concentrated in alternating spatial queries and catalogue selection. Snapshot filtering and UI updates still take time.

## Browser checks

Local production build with `pnpm start -p 3196 -H 127.0.0.1`. Playwright used a 440 × 956 Chromium guest, Jump to unlock audio, a reload and a 4.1 second forward walk. Instrumentation recorded WebGL draw calls, animation frames, the caption element and the game’s voice events. Vault → Open Market → Sell → Activity → Explore repeated twice stayed on the game route. A separate check disabled networking after installation and reloaded the game. Mobile WebKit used a touch gesture. Screenshots and browser probes are local in `output/playwright/perf-*`.

| Chromium sample | Before | After |
| --- | ---: | ---: |
| First WebGL draw on reload | 499 ms | 430 ms |
| Walking frame interval p50 / p95 | 33.3 / 33.3 ms | 16.7 / 16.7 ms |
| Final frame draw calls / triangles | 116 / 110,078 | 110 / 136,954 |
| JS heap snapshot | 144 MiB | 92 MiB |
| Encoded JS resource sum | 7,548 KiB | 7,550 KiB |
| Market open, click to second animation frame | 69 ms | 32 ms |
| Six tab switches, click to second animation frame | 63–66 ms | 31–33 ms |
| First field caption to audio scheduling | 4,972 ms | 5,744 ms |

Both market samples had 91 rows. Frame pacing differed across runs. Both tab timings were about two frames. Guest creatures, utterances, world contents, asset warmth and machine load varied. These observations do not establish a twofold FPS improvement or faster voice generation. JS totals include resources requested in the background. Production did not expose renderer geometry or texture counts. The local guest used blocked or unavailable external APIs, including card misses and wallet authorization errors. This check covers the UI and locally available content. It cannot qualify live settlement, authenticated services or a physical iPhone.

The network-disabled reopen drew at 433 ms and used `receiz-proof-neural-offline`. Another warm reload had the worker ready 171 ms after a longer caption, followed by 6,070 ms for synthesis and scheduling. WebKit showed a field line and scheduled the neural voice 5,830 ms later. A scheduled buffer does not measure audible speaker output. New phrase inference remains the main observed delay. Keep measuring identical phrases on target devices before changing the model or phrasing.

## Checks and files

The implementation lives in `public/sw.js`, the discovery, gallery, warmup, community and public browse modules in `src/features/market/`, and `PlayCampaign.tsx`, `WildsFieldCompanion.tsx`, `creature-voice-playback.ts` and `wilds-ordered-spatial-index.ts` in `src/features/play/`. Regression coverage lives in the PWA service worker, neighborhood performance, market community, discovery and gallery tests.

Run `pnpm typecheck`, `pnpm exec eslint . --ignore-pattern 'tmp/**'`, `pnpm receiz:architecture-lock`, `pnpm receiz:check`, `pnpm receiz:conformance`, `pnpm secret:scan`, `pnpm build` and `pnpm test` separately. Lint excluded an ignored scratch bundle. The build reported existing dynamic dependency and circular chunk warnings. Two timing assertions in wallet staging and profile rendering missed deadlines during concurrent compilation. Both files passed in isolation with their original thresholds. The complete lower-concurrency rerun used `node --test --test-concurrency=4 .test-build/tests/*.test.js` against the same compiled tests.

The final local run passed 5,101 tests with zero failures. The v127 offline seal test was skipped. Production build, type checking, lint with the exclusion above, Receiz checks and secret scanning passed. This record covers local qualification only.

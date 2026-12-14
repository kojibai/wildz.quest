# First spoken name on a cold launch

## Boundary

The local verified creature still determines the voice. The existing observation selects the actual line and when to show it. This work follows the [voice contract](../RECEIZ_V120_CREATURE_VOICE.md), [offline acoustic decision](../receiz-decisions/2026-08-17-offline-acoustic-renderer.md) and [previous timing check](2026-12-14-field-cadence.md). It changes no proof, custody, memory or synchronization path.

Previously the game waited for the exact private name to finish rendering before playing even a fully available public greeting. The CPU worker also loaded the larger JSEP runtime. Both CPU and JSEP pairs already ship in the offline install. The selected CPU WebAssembly binary is 11,133,407 bytes compared with 21,596,019 bytes. The one-thread Kokoro q8 graph, local voice vectors and proof-derived controls stay the same.

For a named explorer with an active field leader and audible settings, the game can prepare the worker as the world opens. It skips speculative startup for a hidden document, data saver or reported 2G connection. Preparation sends no name and opens no audio context. The voice can still start only with the existing game audio session. A matching public clip and exact suffix can overlap once the worker starts inference. A slow startup, long token sequence or short clip uses the complete join. An estimate can miss under load. The game still drops stale speech.

## Measurement

On an intermediate build, concurrent test workloads delayed one WebKit greeting to 2.9 seconds and a Chromium caption expired during startup. Across six subsequent isolated fresh launches one Chromium caption also expired, and one WebKit run had about 386 ms between audio buffers. That led to a bounded 1.5 second allowance for an active named caption and a render budget accounting for the voice's speech rate. This allowance never postpones showing the caption or playing available audio. The normal switch, visibility, cancellation and speaker checks still apply.

Local production build `KjN7arYezgDldEULc8gjc`. Each run opens a new isolated 440 × 956 browser context, enters as a guest and taps Jump. The browser fixture supplies the prior meeting observation and a synthetic first name. It leaves the production worker, Web Audio playback, reaction timing and cooldown untouched. Each guest can have a different voice. Measure from the first visible “This is where we met. I remember you, Ari.” caption to the first 24 kHz source scheduling call. The in-game stream metric alone omits preparation. Hardware output latency is excluded.

Prior measurements for Ari on `6cba7143` were 3,332 ms in Chromium and 4,203 ms in WebKit. The revised build also ran once in each browser alongside the test suite. Chromium scheduled the greeting at 2,449 ms and WebKit at 898 ms. Both scheduled the name 49 ms after the lead buffer, with approximately 224 and 186 ms of low-amplitude audio including both clip edges and that interval.

### Sequential launches after the suite

| Name | Browser | Caption to scheduling | Worker initialization | Name inference | Estimated quiet at join |
| --- | --- | ---: | ---: | ---: | ---: |
| Ari | Chromium | 4,371 ms | 4,070 ms | 2,073 ms | 102 ms in one buffer |
| Ari | WebKit | 393 ms | 1,597 ms | 2,407 ms | 216 ms |
| Mia | Chromium | 730 ms | 1,766 ms | 1,889 ms | 156 ms |
| Mia | WebKit | 1,047 ms | 2,072 ms | 2,423 ms | 135 ms |
| Sam | Chromium | 562 ms | 1,699 ms | 1,917 ms | 141 ms |
| Sam | WebKit | 4,252 ms | 3,261 ms | 2,822 ms | 60 ms in one buffer |

All six finished. The median caption-to-scheduling interval was 888.5 ms. Four launches overlapped generation and the public greeting. Each of those four scheduled the name at the intended 49 ms buffer interval. Quiet includes the low-amplitude samples at both edges below .003 absolute amplitude. For a single buffer the table uses the last internal run over 50 ms at the same threshold. Scheduling precedes the actual sound by a Web Audio lead of about 12 ms, the initial 15–26 ms of quiet samples in these runs and the hardware output delay.

Two launches exceeded the three-second worker startup threshold. They played a complete joined clip when it was ready. A slow load is an imperfect predictor of inference speed, but starting a greeting prematurely can leave an audible pause mid-sentence. These samples do not establish a 500 ms guarantee or a physical iPhone measurement.

### Reopen with the server unavailable

After the Sam run in each browser, wait for the installed service worker's local voice marker, remove fixture routes and shut down the local server. Reload the page, tap Jump and invoke a fresh production voice worker with the previously unused test name Nia. Both guest sessions returned with the same leader and a new field caption. Both workers produced 124,800 bytes of non-silent 24 kHz float audio. Both per-asset public replay caches had zero entries. This checks worker synthesis separately from the live greeting. The operating system remained online. Local wallet, profile and card services were unavailable on the guest runs, and offline reload logged failed API and uncached texture, branding and ambient audio requests. No real account, phone or deployed PWA was used.

Local production build, type check, changed-file lint, Receiz architecture lock, integration check, conformance and secret scan passed. The full suite passed 5,117 tests with one existing v127 offline sealing skip. Build warnings included a dynamic dependency and a circular chunk dependency.

## Follow-up on first-open preparation

The greeting could still miss its preview window. In a delayed-tap probe the first five WebKit observations all saw zero volume even though sound was enabled. The worker had finished loading, but the name was only submitted after the tap. Field volume now follows the player's settings. A locked output still supplies no audio context. Before unlock, only an exact named opening from the existing observation preview can use an already-started worker during the initial 1,200 ms. The live observation must still match the speaker, temperament and text. A different line discards the preview. The preview clock rounds up to avoid fractional subtraction putting the observation inside the initial quiet period. The actual decision clock is unchanged.

The model loader reads the existing service worker install cache and can fall back to an older Transformers cache. On a first open without service worker control it saves the public model files in the install cache without waiting for a second 92,361,116-byte model write. Control is sampled before fetching because a service worker can claim the page during a download. This path accepts only the four pinned model and tokenizer paths. Private names and generated audio stay outside it.

A download exceeding three seconds previously disabled overlapping the greeting and name even on fast CPUs. Where available, the new estimate uses the interval from the WASM resource response end to graph readiness. The original conservative estimate remains available when resource timing is absent. A busy WebKit run during the suite showed an 887 ms buffer gap after slow text processing. The worker now keeps the full join when text processing exceeds 55 ms. This is a scheduling heuristic. CPU contention can still slow synthesis after the greeting starts.

### Local production build BYoPuijSWrkl1LIN-wq4b

The delayed-tap check kept output locked until the caption appeared. Both browsers queued the single name before the caption, produced zero audio starts before the tap, and then played both buffers once. WebKit scheduled at 321 ms from the caption and Chromium at 156 ms. These checks overlapped the full test suite and are separate from the sequential runs below.

For the installed-model check, seed the four public model files in a separate same-origin page in the same isolated context, leave it open for the lifetime of that context, then block the model file request on the game page. The seed page prevents ephemeral WebKit storage from disappearing on navigation. Each launch uses a fresh worker and an unseen name. Use the same guest fixture and Web Audio method as above. Times are in milliseconds.

| Name | Browser | Caption to scheduling | Name inference | Estimated quiet at join |
| --- | --- | ---: | ---: | ---: |
| Ari | WebKit | 362 | 2502 | 115 |
| Ari | Chromium | 217 | 1996 | 116 |
| Mia | WebKit | 289 | 2100 | 129 |
| Mia | Chromium | 412 | 1753 | 123 |
| Sam | WebKit | 480 | 2227 | 119 |
| Sam | Chromium | 346 | 1787 | 118 |

Median scheduling delay was 354 ms. All six scheduled the suffix 49 ms after the lead. The worst run had about 22 ms of low-amplitude samples plus 12 ms scheduling lead, putting estimated onset past 500 ms before device latency. The new name itself still takes seconds to synthesize.

With an artificial 1,800 ms hold on the first model download, WebKit scheduled at 2,001 ms and Chromium at 2,505 ms. Both played both buffers, scheduled a 49 ms interval, and kept the model in the install cache without a second copy in the Transformers cache.

With only the older Transformers cache seeded and the model download blocked, both browsers played Mia. WebKit used the complete joined buffer at 2,735 ms. Chromium scheduled the lead at 588 ms. The old cache remained readable.

Fresh isolated launches with an empty cache and a local production server gave these results.

| Name | Browser | Caption to scheduling | Name inference | Estimated quiet at join |
| --- | --- | ---: | ---: | ---: |
| Mia | WebKit | 552 | 2577 | 139 |
| Mia | Chromium | 150 | 1990 | 138 |
| Sam | WebKit | 406 | 2298 | 128 |
| Sam | Chromium | 1141 | 2033 | 145 |
| Ari | WebKit | 458 | 2909 | 238 |
| Ari | Chromium | 686 | 1960 | 125 |

Median scheduling delay was 505 ms, down from 888.5 ms on the previous local build. Three of six were inside 500 ms. Both buffers played in every run. WebKit scheduled Ari with a 68 ms interval. The other five had 49 ms intervals. The model was present in the install cache alone in all six. These small samples use different guest voices and exclude real network and device output latency.

After the fresh Ari runs, the same server-off reload check retained the guest leaders Onyjeal and Feekohu. Both browsers showed a new field observation. A new production worker in each browser rendered the unused test name Nia into 124,800 bytes of non-silent 24 kHz PCM. Neither browser had a per-asset field replay entry. The local guest API failures and uncached resource requests on reload remain outside this voice check. The OS stayed online.

Local build, type check, changed-file lint, Receiz architecture lock, integration and conformance checks, and secret scan passed. The suite passed 5,119 tests with one existing v127 offline seal skip. The build retained its dynamic dependency and circular chunk warnings. This is local browser qualification only.

## Parallel worker startup

The local worker still renders the exact words from the existing field observation, using the same proof-derived voice, temperament, Kai playback controls, pinned Kokoro q8 graph and one CPU thread. Only the acoustic adapter and its scheduling change. No name is sent to a server or added to the public cache. The authoring, ownership, retrieval and history paths are unchanged.

On 51aceecc, a fresh WebKit worker trace showed five serial worker library requests before the graph. The graph response finished 4,251 ms into that worker's lifetime. The WASM binary request started at 4,416 ms. Chromium showed the same ordering at 2,145 ms and 2,249 ms. These diagnostic runs included timing instrumentation, and absolute times varied under load. Their purpose was to identify the dependency order.

The worker now looks up the installed graph while fetching the CPU binary and voice vectors. On a graph miss it starts the local request before importing the heavy libraries. The existing Transformers cache hook receives that response once. ONNX receives the binary via its wasmBinary option, with the original local URL available on download failure. The first uncontrolled graph request can save its response while the engine consumes the stream. A controlled fetch keeps the service worker as the cache writer.

In the first parallel build, WebKit started both large files at 39 ms and Chromium at 22 and 25 ms. The previous setup estimate then overstated render time because it included loading scripts and preparing the graph. A slow pack read also caused the opening preview to miss the public clip and put the whole sentence through inference. The resulting WebKit greeting took 8,119 ms to schedule in that run. This intermediate build was rejected.

The revised estimate uses the ONNX module's response end after the graph is available and the worker's elapsed time to phonemize the actual name. Very slow workers still wait for a complete buffer. With a 1,000 ms preview deadline and the extra 375 ms clip delay, one Chromium run still fell through to the full sentence at 8,626 ms. A busy WebKit run also had an 852 ms gap at the join. Those results prompted another change.

The worker now queues the exact private name as the public clip starts loading. Decoding time after inference starts counts toward the scheduling allowance. An opening preview can wait up to 2,200 ms for that clip while the name renders. A new live lookup still has a 250 ms clip deadline. Neither clock defers the actual observation or caption. The private name remains scoped to the same cancellable request and proof-derived voice.

Profiling checklist used for the worker load, gesture and offline checks — `threejs-debug-profiler/references/debug-profile-checklists.md`.

### Parallel startup results on QK-dqRkMt9a0e2WKyf0tS

Same isolated guest and meeting observation as the previous comparison. Sequential runs started after the test suite exited. All values below are milliseconds. Fresh runs use the local server with no model in Cache Storage. Installed runs block the model download on the game page. Each browser starts its own new worker.

| Cache | Name | Browser | Caption to scheduling | Name inference | Estimated quiet at join |
| --- | --- | --- | ---: | ---: | ---: |
| Fresh | Ari | WebKit | 146 | 2267 | 173 |
| Fresh | Ari | Chromium | 178 | 2041 | 122 |
| Fresh | Mia | WebKit | 43 | 2354 | 134 |
| Fresh | Mia | Chromium | 22 | 1707 | 146 |
| Fresh | Sam | WebKit | 209 | 2192 | 140 |
| Fresh | Sam | Chromium | 19 | 1822 | 124 |
| Installed | Ari | WebKit | 23 | 2470 | 207 |
| Installed | Ari | Chromium | 23 | 2004 | 121 |
| Installed | Mia | WebKit | 76 | 2254 | 142 |
| Installed | Mia | Chromium | 29 | 1786 | 125 |
| Installed | Sam | WebKit | 253 | 2241 | 127 |
| Installed | Sam | Chromium | 19 | 1898 | 142 |

Median scheduling was 94.5 ms for fresh runs and 26 ms for installed runs. All twelve played both buffers with a 49 ms interval. Estimated onset includes another 12 ms of scheduling lead and roughly 16–25 ms of low-amplitude samples before hardware output. Each run ended with a single model cache entry and no copy in the old Transformers cache. The slow-clip test with a 375 ms hold scheduled at 18 ms in WebKit and 22 ms in Chromium. Both rendered just the name.

After the fresh Ari runs, stop the local server and reload. Both guests retained their leaders, Groteov and Pyyfyyz. Each showed a fresh observation and produced non-silent Nia audio in a new worker (124,800 bytes at 24 kHz). Neither per-asset field replay cache had an entry. The OS stayed online. Local guest services and offline requests for uncached non-voice assets still logged errors.

An additional fresh name outside the original three, Jules, scheduled at 280 ms in WebKit and 301 ms in Chromium. Adding an artificial 1,800 ms hold to the model request for Ari gave 1,348 ms and 1,429 ms respectively, compared with 2,001 ms and 2,505 ms previously. All four runs scheduled the suffix 49 ms after the lead. The observations are small, depend on machine load and guest voice, and do not guarantee sub-500 ms playback on a slow connection or a physical iPhone. Raw new-name inference remains above 500 ms.

The local production build, type check, changed-file lint, Receiz architecture, integration and conformance checks and secret scan passed. The full suite passed 5,121 tests and skipped the existing v127 offline sealing test. Existing dynamic dependency and circular chunk warnings remain. No deployed build was measured.

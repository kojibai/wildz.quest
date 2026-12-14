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

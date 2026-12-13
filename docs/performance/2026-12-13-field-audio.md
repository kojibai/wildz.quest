# Field speech on reopen · 13 December 2026

## What was slow

On baseline `b4d6f12b` Chromium already had the acoustic payload installed. The active companion still asked Kokoro to generate the identical “It’s dark. Want a little light?” on each launch. The sample count was 40,542 at 24 kHz both times. The delay from the visible caption to scheduling the buffer was 3,677 ms and 4,690 ms. Generating audio took most of that time.

## Changes

* `wilds-field-reaction.ts` retains the scene decision. Only exact fixed lines from `field-voice-cache.ts` that fit a single existing phrase can be used for replay. The private conversation cache stays in memory. Names, chat, stories and directions are excluded from persistent audio.
* A device can retain up to eight raw performances, each at most 384,000 bytes. Cache keys hash the payload revision, asset ID, proof voice signature, worker delivery parameters and exact line. A replay needs the matching key, byte count, checksum, audible samples and valid levels. The checksum detects corruption. The local copy has no authority over the creature, memory or dialogue.
* `WildsFieldCompanion.tsx` uses an isolated copy of the attention state and its cooldown map to check for an upcoming opening during the existing observation interval. This is limited to a nearby audible leader with the game context running. The live call remains unchanged. A preview can only prepare a phrase on the local acoustic worker. It has no audio graph and cannot display a line, reserve a speaker or change conversation history. `creature-voice-playback.ts` rechecks the selected speaker, delivery and words before using it. The actual speaking moment and expression still shape each buffer. Cancellation, foreground, speaker availability, volume and unlocked context checks remain in force. A missing or blocked read gives way to normal rendering within a 32 ms lookup budget. The caption and game loop proceed independently.
* `public/sw.js` shares overlapping downloads of the same pinned public asset between the installer and local voice worker. Installation still requires a successful complete write. A foreground consumer present at header arrival takes the stream immediately. A consumer joining during storage reopens the completed asset. Partial requests remain outside this path.
* The boundary follows the existing Receiz source authority and proof object history continuity laws, the installed SDK voice projection, and the Wildz offline voice contract. No model changes, remote audio, proof writes or conversation changes.

## Timing and recovery

The Receiz Twin uses an early performance and a continuation handoff in `WorldProfileModule.tsx` and `localTwinFace.ts`. Wildz can reuse its exact local phrase promise on the same cancellation signal. A different live observation cancels the unused job. A finished first phrase is available in memory, using the existing six-entry bound. The worker and the game never wait for the forecast to become correct. No speech-selection rules, original wording, cooldowns or chat settings changed.

In a mobile WebKit guest with an injected four-second preparation delay, the caption disappeared at 5,546 ms. The model was ready at 6,073 ms, after the line had been discarded. Nothing played. The browser also lost a chance to speak if a visible PWA still had an interrupted audio context. The field speaker now follows restoration of the gesture-unlocked game context for that active line. No automatic resume or synthetic gesture was added.

When a real prepare is in progress, the caption can stay on screen for up to eight seconds while the model initializes. Explicit preparation failure releases that extension. Rendering uses the existing 15-second worker deadline instead of an independent eight-second cutoff. These are cancellation ceilings. Neither delays showing text nor waits to play available sound. A dismissed or hidden line cannot speak on resume.

On an intermediate recovery build, injecting four seconds before preparation and 2.8 seconds before dispatching rendering in WebKit resulted in playback of all 49,534 samples. On reopening the same guest with the same delays still present, scheduling took 17 ms, with no worker messages. A separate suspension test restored the audio context through Jump and completed a 48,634-sample snow reaction. These are fault-injection results on a desktop engine. The physical iPhone PWA was unavailable.

## Reproduction

Use a local production build, enable sound by tapping Jump on the same guest save, and keep the scene and speaker unchanged. Compare the field balloon, voice readiness event, worker prepare and render messages, AudioBufferSourceNode.start and its ended event. Repeat after applying a local update and after disabling networking. Use a clean browser context for a first encounter. Time the visible caption through buffer scheduling. The browser event proves scheduling and the ended event checks completion. Neither measures physical speaker latency.

Run `pnpm build`, `pnpm typecheck`, ESLint for changed sources, `pnpm receiz:architecture-lock`, `pnpm receiz:check`, `pnpm receiz:conformance` and `pnpm secret:scan`. The unit tests are in `wilds-field-voice-cache.test.ts`, `wilds-field-voice.test.ts` and `pwa-service-worker.test.ts`. Run the complete compiled test suite separately from the build.

## Measurements

Local production build `kvH6BFv_KfpNTfGBQKwNo`, viewport 440 × 956. Each pair has the same speaker, engine, words and PCM length. Times are caption to first audio scheduling. The AudioContext adds a 12 ms scheduling lead. All four runs emitted an ended event.

| Engine | Guest and line | New performance | Exact replay | Samples |
| --- | --- | ---: | ---: | ---: |
| WebKit with touch | Pyipyem, “I'll stay close. Shall we explore?” | 7,269 ms | 16 ms on reload | 54,172 |
| Chromium | Opuyceh, “Snow! Catch one before it melts.” | 4,201 ms offline | 16 ms after applying a local worker update | 47,296 |

Neither replay prepared or invoked the neural model. The Chromium guest also generated its first greeting in 4,607 ms from caption to scheduling. Unprepared inference is still above the requested 500 ms. The WebKit first-run model initialization ended 1,307 ms after the first balloon appeared.

The update measurement registered a different local service-worker release with the same compiled assets and used the normal Apply update button. Two earlier attempts replacing builds under the running guest timed out waiting for navigation with an installed worker still waiting. The cross-build update remains unqualified. Guest wallet, identity and unpublished card requests returned local 401, 503 and 404 responses, with network failures on the offline run. No page runtime errors were captured during these measurements. No account or transaction was used.

The profiler references are listed in [the earlier pass](./2026-12-13-market-movement-and-voice.md).

### Walking with an uncached direction

The same Chromium guest reopened with its snow line scheduled in 14 ms. With forward movement held, the creature noticed a cavern. The background worker began preparation at 34,514 ms, then rendered “A cavern 24 m northeast. Want to peek?” once at 35,776 ms. The live balloon appeared at 42,569 ms. The game scheduled the 75,311-sample buffer at 42,915 ms, **346 ms** after the caption. Playback ended at 46,197 ms. Applying the original local worker release again and reopening at that location produced the identical direction. Directions are intentionally session-only. It took 5,814 ms to schedule a fresh performance in that run. A matching prediction can meet the 500 ms budget when the existing pause is long enough. An unexpected observation and the first encounter after launch have less time to prepare.

To repeat the walking check, use the guest game in Chromium, tap Jump to unlock audio and hold W through the next observation. Compare worker render text and its count with the actual caption, PCM length and ended event. The map, time, traveler and available abilities determine what is noticed.

## Local qualification

The final production build, separate typecheck, ESLint for the changed code, architecture lock, Receiz project check, all 15 conformance cases and secret scan passed. The build retained SDK import and circular chunk warnings. The focused voice, field and PWA runs passed 82 tests. The full local run (`node --test --test-concurrency=4 .test-build/tests/*.test.js` after test compilation and import patching) passed 5,104, failed zero and skipped the v127 offline seals test. CI, deployment and live iPhone verification are separate and were not performed.

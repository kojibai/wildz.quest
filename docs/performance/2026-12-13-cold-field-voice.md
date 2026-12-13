# Cold field voice · December 13, 2026

## Scope

The target is less than 500 ms from the visible field balloon to Web Audio scheduling. The first stage of this work [measured 4.6 to 7.3 seconds for a first greeting](./2026-12-13-field-audio.md). Downloading Kokoro once doesn't remove the cost of running the model for new text.

This change covers 33 exact public lines, including greetings, weather, light, rest and wildlife. The consented optimization is to generate local audio in advance with the existing pinned Kokoro q8 model. The live observation still decides what to say and when to say it. No authored response, cue, mood, player name, cooldown, history event or proof input changes. A pre-rendered line cannot initiate a reaction.

## Playback

* Exact recordings from the active creature's original replay cache still take precedence. Otherwise an exact public line can use a bundled clip. Personalized text, directions, dialogue outside the list, and unavailable clips continue to use live generation. No remote speech provider or operating-system voice is used.
* Each of the two pinned base voices has three pre-rendered blends at 5%, 11% and 17% alternate share. The active speaker's real delivery selects the nearest one. The blend is approximate. Each clip has the same text, with its duration fitted locally to the speaker's rate by waveform similarity overlap-add. The existing proof pitch, filter, presence, moment cadence, breath, expression and mouth animation still run on the result.
* The 198 clips occupy 5,664,552 bytes across 24 content-addressed files. At most one file of up to 289,116 bytes is needed per lookup. The PWA saves the files in the existing local voice cache independently of the large model. The client checks length and SHA-256 against the shipped manifest before decoding. A slow read yields to live inference after 250 ms. A newly observed line can take seconds if no usable bundle or prior recording is available.
* The offline renderer rules in [the proof voice contract](../RECEIZ_V120_CREATURE_VOICE.md) and the Receiz source and history laws apply. The script reads only fixed words and pinned model files. The packed audio has no authority over card state or voice identity. For a deliberate regeneration use Node 24 and FFmpeg with libmp3lame, then run `node scripts/render-field-voice.mjs`. Review the updated manifest, worker list and binary files together.

## Checks

Use a production build, an empty guest profile and a 440 × 956 viewport. Start on the first navigation, tap Jump to unlock audio, and record the first balloon mutation, the 24 kHz buffer scheduled on the game context and its ended event. Check that the replay store is empty and that the voice worker receives no render command for a covered line. Check installed clips again with networking disabled. The scheduling lead is 12 ms. This test measures software scheduling, not physical sound from a phone speaker.

## Evidence from development

An initial 26-line set covered greetings but missed the first interaction on both clean guests. Each spotted a hare and live synthesis took 7,137 ms in WebKit and 6,290 ms in Chromium. The expanded set includes all seven existing wildlife lines. I divided the files into four interleaved groups per blend to reduce the largest individual download from over a megabyte to under 290 KB.

With those files, release `_FrfxXL8Oj5xbFsKRGp7E` scheduled the same hare line in 27 ms in WebKit and 21 ms in Chromium on new guest saves. The speaker varies between new guests. No replay entries or worker render messages were present. Both clips ended. With networking explicitly disabled the two browsers each decoded all 198 recordings from installed Cache Storage. Chromium reloaded and played its greeting in 17 ms. The WebKit offline switch caused an internal navigation error on reload. With the server stopped instead, the service worker reopened the game and scheduled the greeting in 19 ms.

Tapping only after the first caption appeared with no preview took 318 ms in WebKit and 310 ms in Chromium from just before the gesture to scheduling. That traced to the 300 ms field observation interval. The final pass checks a visible line for newly unlocked audio on the next animation frame, keeping scene observations on the existing interval.

For reproduction of the clips, the model files, vectors and runtime are identified by the upstream manifest in `public/models/onnx-community/Kokoro-82M-v1.0-ONNX/`. Bank hashes and clip boundaries live in `field-voice-packs.json`. Re-rendering encoded audio may produce new file hashes. Test the new set and retain any files still referenced by older supported releases.

## Final local verification

Build `R0Pe1H3JSUIlRCiNRM4Ha` ran on localhost with mobile browser profiles. Each cell is one observation in milliseconds. Timing ends when Web Audio schedules the buffer, with a further 12 ms lead before playback and device output latency unmeasured.

| Start of measurement | WebKit | Chromium |
| --- | ---: | ---: |
| First visible caption in a fresh guest game, audio unlocked | 11 | 21 |
| Gesture after the caption appeared on reload | 125 | 97 |
| First visible caption on offline reopen | 18 | 15 |

The fresh WebKit guest offered light and the Chromium guest spotted a hare. Both had empty replay caches. Both browsers reached the end of the sampled recordings without live synthesis. Chromium reopened with networking disabled and WebKit reopened under service worker control with the local server stopped. Both browsers separately decoded all 198 clips with networking disabled. Guest wallet requests returned 401 and 503 and guest profile and card reads returned 404. Offline network failures were also logged. These did not block the sampled lines.

The compiled test suite passed 5,108 tests with zero failures and one skipped v127 offline sealing test. Typecheck, scoped lint, Receiz architecture and conformance checks, secret scan and production build passed. The build warned about circular chunks and a dynamic dependency in web-worker. The field reaction module and its test have no changes. CI, deployment, live traffic and physical iPhone speaker timing remain unverified.

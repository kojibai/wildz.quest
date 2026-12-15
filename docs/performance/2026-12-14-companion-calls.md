# Companion calls on the trail

## Reproduce a long call

Use Node 24. Run `pnpm test` to compile the game and its test harness, then run `node scripts/test-voice-endurance.mjs`. The test uses the starter creature and an isolated save. It makes no network calls. It verifies the pinned local audio assets before loading Kokoro.

The call controller receives interim and final recognition events. Interim words can prepare audio privately. Only final words can be submitted or played. The test switches the panel's minimized state and toggles the microphone. Each turn must rearm listening, show text, schedule non-silent audio, and append the same reply to the held creature. The restored card must have the same 1,000 ordered turn digests. The log counts injected acoustic faults as failures. An unrecovered turn fails the process.

The fixture cycles through 21 questions under offline, rejected request, empty stream and HTTP 503 conditions. The test uses the game's local reply path. Recognition events stand in for a microphone. A CPU bridge renders Kokoro samples, reuses identical phrases with identical voice settings and signals audio completion immediately. This exercises the controller and audio scheduling. Use device measurements for actual speech timing, battery life and operating system interruptions.

On the first turn the explorer names a hidden garden. After turn 999 the test exports the card to a PNG, discards the panel and replaces the inventory from that PNG. The last question asks about the garden. Its spoken answer must contain the explorer’s original words. In a local run all 1,000 replies matched the scheduled speech, including recovery from 33 injected rendering failures. The test restored all 1,000 turn digests in order.

## Verify what the card carries

The card’s observer memory carries the words, their order and their digest chain. A conversation event with the exact local observer binding no longer spends the gameplay event budget. The old 4,096-turn limit is gone. Older clients may still reject long histories. Physical memory, serialization and transport limits still apply.

After compiling the tests, run these probes separately on a development machine.

- `node scripts/test-creature-memory.mjs` seeds a 4,096-turn checkpoint, records the next turn through gameplay, saves and restores the game, and sends only the exported card PNG to a fresh offline process. The importer must recover the card and recall the first exchange. The SDK prompt must include matching earlier words and exclude a different explorer’s words. A changed copy must fail verification. A stub supplies the model output so the test can inspect its actual input.
- `node scripts/test-creature-memory-scale.mjs` generates one million distinct linked turns spanning about 3.8 years. A separate process reads one observer memory object in pages, validates it, builds the temporary search index and checks the oldest, middle and newest turns. It exercises the SDK Merkle witnesses and Fibonacci checkpoints using recovered turn digests. This probe bypasses the outer card envelope and PNG parser.

For a browser run, start with an empty `tmp/creature-memory-scale` directory and run `node scripts/test-creature-memory-scale.mjs --prepare-webkit`. In Playwright WebKit, run `playwright-cli run-code --filename scripts/check-memory-pages.js`. Remove that generated directory after the test to reclaim about 595 MB. This benchmark uses a local synthetic File and blocks all network access.

Each complete 1,024-turn page uses a 2 KiB word filter held weakly by its final turn. The filter can skip a page. A candidate still needs the original owner, creature and phrase. Short explicit questions such as “What did I tell you about Moonfern?” can return an admitted quote. General conversation uses the Twin’s verified context. Only a small selection reaches the language model.

## Local measurements and remaining limits

The 4,097-turn test compared the paged export with the previous encoder byte for byte. Both produced the same 4,682,808-byte PNG. The test also compares the full manifest and brain digests against the original unsegmented encoding. A fresh process admitted the card, found the first turn in the PNG through the admitted head, recalled it in the creature’s reply and excluded another explorer’s words from SDK context.

The larger probe supplied a 588,777,858-byte file and the producer’s expected head to a fresh offline Node process with a 96 MiB old-space limit. It checked the chain and duplicate IDs across 977 pages and resolved 29 SDK Fibonacci checkpoints. Opening took 20.54 seconds. The oldest, middle and latest lookups took 15, 42 and 22 ms respectively. The process peaked at 264 MiB resident, down from about 1.24 GiB when it retained all turns. The heap setting does not limit the entire process.

In two 390 × 844 WebKit contexts, opening the million-turn file took 14.22–26.26 seconds. The largest requested slice was 603,135 bytes. Lookups took 9–18 ms for the oldest turn, 18–21 ms for the middle and 5–6 ms for the latest. A phrase belonging to another explorer returned no match in 15–20 ms. A read of the entire File as an ArrayBuffer fails the test.

The reader retains byte offsets, boundary digests and filters. It discards the temporary ID table and page witnesses. Its results cannot admit a card. The game still needs the existing full enclosing card for import, saving and SDK subject admission. The page test measures the observer memory section only. It does not qualify a million-turn save or a physical iPhone.

## Measuring the first spoken word

Run `node scripts/prepare-gameplay-soak.mjs` after compiling tests. Serve the production build at `http://127.0.0.1:3197` and run `playwright-cli run-code --filename scripts/check-voice-onset.js` in WebKit. Each case uses a fresh guest context, simulated recognition, unavailable API responses and the local voice worker. The clock starts with the final transcript. It includes the Web Audio schedule offset, reported base latency and leading quiet samples. Physical speaker output is unmeasured.

| New name | Recognition lead | Worker start relative to final transcript | First scheduled speech |
| --- | ---: | ---: | ---: |
| Ilaria | None | 22–27 ms after | 2,710–2,823 ms |
| Oriana | 4,300 ms | 3,979–3,983 ms before | 56 ms |
| Ari after correcting Anne | 360 ms | 42–43 ms before | 2,417–2,487 ms |

Across two runs only the long preview met 500 ms. The creature had already asked a question, so even the no-preview case could use a prepared graph. A fully cold model may take longer. No preview is allowed to speak or write a turn. The final reply uses a preparation only when words, voice signature and temperament match.

## Browser checks

In a fresh local guest session, check the portrait, name, handset, speaker and close button in that order at 320, 375, 390 and 430 CSS pixels wide and in landscape at 844 × 390. The handset should be a 44 × 44 target with its own center hit, restored after hangup. Start a held transmission, open chat during the reply, call, minimize, restore, hang up, dictate, call again, end while minimized, then return to hold and chat. Check that a draft stays private and only one recognizer is active.

After starting the soundtrack, suspend the audio context and focus the window. Repeat with a late suspension after visibility changes. Both cases resumed the original clock in Chromium. Closing the context required a new context. The document stayed mounted.

## Rendering

A warm 390 × 844 Chromium sample at device scale 1 counted 68,474 background world draws over 8.5 seconds before full call suspension and zero after. The call surface kept rendering. The minimized tile rendered about 30 frames per second while the world stayed active. These are workstation observations. They do not establish phone performance or a guaranteed latency.

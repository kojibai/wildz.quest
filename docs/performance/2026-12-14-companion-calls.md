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
- `node --max-old-space-size=2048 scripts/test-creature-memory-scale.mjs` generates one million distinct linked turns spanning about 3.8 years. A separate process reads one observer memory object in pages, validates it, builds the temporary search index and checks the oldest, middle and newest turns. It exercises the SDK Merkle witnesses and Fibonacci checkpoints using recovered turn digests. This probe bypasses the outer card envelope and PNG parser.

Each complete 1,024-turn page uses a 2 KiB word filter held weakly by its final turn. The filter can skip a page. A candidate still needs the original owner, creature and phrase. Short explicit questions such as “What did I tell you about Moonfern?” can return an admitted quote. General conversation uses the Twin’s verified context. Only a small selection reaches the language model.

## Local measurements and remaining limits

The offline 4,097-turn card imported in 401 ms. Its first direct recall took 1.5 ms. The broader SDK context took 1,422 ms on first use and 3 ms on repeat. These timings exclude speech synthesis.

In the million-turn probe the oldest lookup took 5.5 ms after indexing, down from 333 ms for a scan. The reader peaked near 1.24 GiB. Generating and reading the data took 16.5 seconds, validation took 8.2 seconds and indexing took 551 ms. The 589 MB ASCII fixture exceeds Node 24’s single-string limit. Wildz still encodes the full card append as a single JSON string and hashes complete projections. A million-turn production card export, cold import, continuous appends and physical iPhone memory use remain unqualified.

In a local mobile WebKit run with simulated recognition, scheduled speech began in 39–109 ms for prepared lines and a previously spoken name. A new name took 4.26 seconds. This misses the 500 ms cold voice target.

## Browser checks

In a fresh local guest session, check the portrait, name, handset, speaker and close button in that order at 320, 375, 390 and 430 CSS pixels wide and in landscape at 844 × 390. The handset should be a 44 × 44 target with its own center hit, restored after hangup. Start a held transmission, open chat during the reply, call, minimize, restore, hang up, dictate, call again, end while minimized, then return to hold and chat. Check that a draft stays private and only one recognizer is active.

After starting the soundtrack, suspend the audio context and focus the window. Repeat with a late suspension after visibility changes. Both cases resumed the original clock in Chromium. Closing the context required a new context. The document stayed mounted.

## Rendering

A warm 390 × 844 Chromium sample at device scale 1 counted 68,474 background world draws over 8.5 seconds before full call suspension and zero after. The call surface kept rendering. The minimized tile rendered about 30 frames per second while the world stayed active. These are workstation observations. They do not establish phone performance or a guaranteed latency.

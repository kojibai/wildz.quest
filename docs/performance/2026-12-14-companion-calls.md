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

## Offline PNG import and device checks

Use an empty path under `tmp`. Set `PROOF` to the first command’s printed digest before running the second. The first command generates a synthetic card with the starter creature and a single migration checkpoint containing one million linked turns. It uses the living card sealer, admission and standard v1 PNG append. The test covers the turns within one checkpoint. It does not simulate one million separate gameplay events. The second command runs the normal PNG extractor in a new offline process.

```sh
node --max-old-space-size=4096 scripts/prepare-long-card.mjs 1000000 tmp/long-card.png
node --max-old-space-size=4096 scripts/prepare-long-card.mjs 1000000 tmp/long-card.png "$PROOF"
```

The test PNG was 1,115,568,820 bytes. Its SHA-256 was `b929469fdb1571de73f1d906e54c99e6c6fe339d0516c024415f919953cc0953`. The desktop process admitted the original card with proof digest `sha256:b9cb6089ab7283efeb3eb83cd0837ac05eed16f1c6469957a1914909f8ba8cf8` and all one million turns in 37.10 seconds. Using that exact admitted card and original file, the reader built its page index in another 13.57 seconds. First, middle and final recall took 9.2, 17.9 and 4.4 ms respectively. The other owner’s memory stayed private. Peak resident memory across both steps was 2,614,976 KiB. The importer still materializes one complete array and holds the input bytes. This memory usage is unsuitable for a phone.

The independent page test with the updated reader took 21.82 seconds and peaked at 254,256 KiB resident on the Mac. The reader scanned 977 pages, resolved 29 checkpoints and returned the requested original turns in 7–24 ms. The bounded-read regression checks that indexing the fixture consumes exactly its byte length, including the header and closing delimiters. Later recall rechecks source pages.

The physical Safari test ran on an iPhone 17 Pro Max using an isolated local origin. The test staged the PNG in 2 MiB pieces, reopened the page and read the entire stored file back. SHA-256 matched in 96.75 seconds. The phone used the earlier page reader with the known projection byte range, count, asset ID and head from the fixture. It did not run the million-turn inventory importer. The checksum is a test comparison only and grants no admission.

The first session ended during dialogue verification. In a new automation session, a smaller 4,548,297-byte control went through the full PNG extractor in a worker with external reads disabled after the file transfer. It admitted the 4,097-turn card in 5.31 seconds. The admitted-card reader returned turns 0, 2,048 and 4,096 and excluded Starfern in 8.01 seconds total including admission. This measured the importer and recall functions in Safari, outside the running game.

### Physical Safari retry

The new session staged all 1,115,568,820 bytes in 74.11 seconds on the isolated origin. After reopening, hashing the complete retained PNG took 65.24 seconds. It matched the desktop file. With external reads disabled the updated reader then verified 1,000,000 linked turns from the projection at byte offsets [557786278, 1115564156). It used the known head from the desktop-admitted fixture. The scan took 557.96 seconds and returned 977 Merkle leaves and 29 Fibonacci checkpoints. The 4,258 indexing reads totaled exactly 557,777,878 bytes. The largest indexing request was 128 KiB. Process memory was unmeasured. Recall rereads candidate pages.

| Offline query | Result | Elapsed |
| --- | --- | ---: |
| Moonfern | turn 0 | 280 ms |
| trail 499999 | turn 499999 | 554 ms |
| trail 999999 | turn 999999 | 154 ms |
| Starfern | No match for this owner | 552 ms |

The test worker finished 624.74 seconds after reopening. The test database was deleted. A physical full-card admission at this scale, peak phone memory, and sustained gameplay during import remain unqualified. The indexed lookup measurements exclude cold verification time.

## Measuring the first spoken word

Run `node scripts/prepare-gameplay-soak.mjs` after compiling tests. Serve the production build at `http://127.0.0.1:3197` and run `playwright-cli run-code --filename scripts/check-voice-onset.js` in WebKit. Each case uses a fresh guest context, simulated recognition, unavailable API responses and the local voice worker. The clock starts with the final transcript. It includes the Web Audio schedule offset, reported base latency and leading quiet samples. Physical speaker output is unmeasured.

| New name | Recognition lead | Worker start relative to final transcript | First scheduled speech |
| --- | ---: | ---: | ---: |
| Ilaria | None | 22–27 ms after | 2,710–2,823 ms |
| Oriana | 4,300 ms | 3,979–3,983 ms before | 56 ms |
| Ari after correcting Anne | 360 ms | 42–43 ms before | 2,417–2,487 ms |

Across two runs only the long preview met 500 ms. The creature had already asked a question, so even the no-preview case could use a prepared graph. A fully cold model may take longer. No preview is allowed to speak or write a turn. The final reply uses a preparation only when words, voice signature and temperament match.

### Follow-up measurements

Names can now prepare an installed greeting alongside the private word. An actual submitted name can start worker setup while reading the greeting. A correction can reuse only the matching public greeting. Words, temperament and voice still have to match for the private render.

Two local production WebKit runs scheduled Ilaria with no recognition lead at 3,095 and 3,107 ms. The corrected name Ari took 2,881 and 2,739 ms. Oriana with 4,300 ms of recognition lead took 54 and 56 ms after the final transcript. This did not demonstrate an improvement in unanticipated speech. Only the prepared case met 500 ms.

The separate physical Safari probe sent two new names directly to the production worker after setup. It used the local q8 graph, af_heart, a 0.1 alternate blend and speed 1.12. Worker setup took 15.59 seconds including local transfer. The two requests took 68.72 and 69.89 seconds to return PCM. The direct probe bypassed the application's 15-second render deadline. These timings describe that automated session, not audible playback in a PWA. The pinned graph has one output, a complete waveform. The worker receives no partial audio to schedule while inference is running. The voice model and delivery rules were unchanged.

### Uncached full replies

Run the same onset script with the WebKit tab on `about:blank#novel` for just the full reply. The first turn introduces a new observation with a randomly chosen number and asks the creature its name. Then the caller asks about the observation with no interim transcript. The local brain must recall it. The test requires one new worker render of the entire expected quote after submission, a matching caption, the same voice signature, and a single non-silent Web Audio source that reaches its expected end. The result reports `within500` separately from those correctness checks.

The local production build gave these timings in desktop WebKit with simulated recognition and unavailable APIs. Dispatch, first sound and completion are relative to the final transcript. Worker duration runs from dispatch to receipt of the waveform.

| Recalled detail | Dispatch | Worker duration | First scheduled sound | Playback ended |
| --- | ---: | ---: | ---: | ---: |
| Wren sang 12 times | 2 ms | 7,629 ms | 7,678 ms | 10,750 ms |
| Wren sang 61 times | 4 ms | 9,345 ms | 9,399 ms | 12,719 ms |

Neither full reply reached 500 ms. In the same suite Ilaria took 2,822 ms without preview, Ari took 2,666 ms after a correction and Oriana took 62 ms with 4,300 ms of recognition lead. Sentence length and pronunciation vary across runs. These are timing samples, not estimates of a speedup.

Call and radio playback now stop scanning each 5 ms frame once it is known to contain speech. Pause edits go directly into the output channel. A comparison against the previous implementation matched 1,000 synthetic clips sample for sample. A four-second synthetic WebKit example with two pauses avoided one 355,296-byte scratch array. This saves playback work after synthesis. Physical iPhone memory and speaker onset remain unmeasured for this change.

### Recognition corrections during synthesis

Open `about:blank#revisions` in the Playwright WebKit session and run the onset script. This mode feeds Clara, Cara, Coral and finally Cora to one live call using synthetic recognition. It checks that a corrected name plays once through completion and the caption contains the final name. It rejects overlapping worker requests for these guesses.

With the original build all four versions produced waveforms. Speech began 12,115 ms after the final transcript. With revisions held in the opening until the running job returns, the worker received only Clara and Cora. Speech began at 3,518 ms. These two desktop observations show the eliminated work. The time saved depends on when the recognizer corrects itself. The original in-progress computation can still run to completion.

The follow-up run with no recognition lead rendered the full quote about 24 bird calls. Dispatch took 2 ms and the worker took 8,595 ms. Speech was scheduled at 8,646 ms and ended at 12,010 ms. A single new name took 3,165 ms. The prepared name took 59 ms after 4,300 ms of interim recognition. The correction change does not accelerate an individual inference.

### Model timing investigation

In a separate desktop WebKit diagnostic, cumulative timings for the same 61-token input were 314 ms through the encoder alignment, 766 ms at the waveform generator input, 2,727 ms through its second upsampling operation and 6,398 ms through its last convolution. These were separate runs of temporary graph prefixes with the same weights. They include phonemization and returning different intermediate tensors, so differences are approximate. None of these intermediate tensors is playable audio. The shipped graph, runtime and voice vectors are unchanged.

The unmodified one-thread renderer took 6,912 ms to return 3.7 seconds of sound for the full sentence. Splitting it after “You said,” took 2,395 ms to produce the first 1.35 seconds of audio and another 6,429 ms for the rest. Even without trimming, that would leave over five seconds of silence. Calls retain the original phrasing.

## Browser checks

In a fresh local guest session, check the portrait, name, handset, speaker and close button in that order at 320, 375, 390 and 430 CSS pixels wide and in landscape at 844 × 390. The handset should be a 44 × 44 target with its own center hit, restored after hangup. Start a held transmission, open chat during the reply, call, minimize, restore, hang up, dictate, call again, end while minimized, then return to hold and chat. Check that a draft stays private and only one recognizer is active.

After starting the soundtrack, suspend the audio context and focus the window. Repeat with a late suspension after visibility changes. Both cases resumed the original clock in Chromium. Closing the context required a new context. The document stayed mounted.

## Rendering

A warm 390 × 844 Chromium sample at device scale 1 counted 68,474 background world draws over 8.5 seconds before full call suspension and zero after. The call surface kept rendering. The minimized tile rendered about 30 frames per second while the world stayed active. These are workstation observations. They do not establish phone performance or a guaranteed latency.

# Companion calls on the trail

## Reproduce a long call

Use Node 24. Run `pnpm test` to compile the game and its test harness, then run `node scripts/test-voice-endurance.mjs`. The test uses the starter creature and an isolated save. It makes no network calls. It verifies the pinned local audio assets before loading Kokoro.

The call controller receives interim and final recognition events. Only final words should reach the conversation panel. The test switches the panel's minimized state and toggles the microphone. Each turn must rearm listening, show text, schedule non-silent audio, and append the same reply to the held creature. The restored card must have the same 1,000 ordered turn digests. The log counts injected acoustic faults as failures. An unrecovered turn fails the process.

The fixture cycles through 21 questions under offline, rejected request, empty stream and HTTP 503 conditions. The test uses the game's local reply path. Recognition events stand in for a microphone. A CPU bridge renders Kokoro samples, reuses identical phrases with identical voice settings and signals audio completion immediately. This exercises the controller and audio scheduling. Use device measurements for actual speech timing, battery life and operating system interruptions.

The current card accepts up to 1,024 observer turns. Clients enforcing the earlier limit of 256 need updating before importing longer histories. At capacity the current exchange remains available in conversation without overwriting retained turns.

## Browser checks

In a fresh local guest session, check the portrait, name, handset, speaker and close button in that order at 320, 375, 390 and 430 CSS pixels wide and in landscape at 844 × 390. The handset should be a 44 × 44 target with its own center hit, restored after hangup. Start a held transmission, open chat during the reply, call, minimize, restore, hang up, dictate, call again, end while minimized, then return to hold and chat. Check that a draft stays private and only one recognizer is active.

After starting the soundtrack, suspend the audio context and focus the window. Repeat with a late suspension after visibility changes. Both cases resumed the original clock in Chromium. Closing the context required a new context. The document stayed mounted.

## Rendering

A warm 390 × 844 Chromium sample at device scale 1 counted 68,474 background world draws over 8.5 seconds before full call suspension and zero after. The call surface kept rendering. The minimized tile rendered about 30 frames per second while the world stayed active. These are workstation observations. They do not establish phone performance or a guaranteed latency.

# Saving and resuming a Wildz player

The public profile displays a selection of the player's information. It cannot authenticate a save. A plain Receiz Identity Record can resume an existing world by opening the matching held source or an identity-bound player record. It cannot recreate unpublished progress from a different device. An unavailable or unverified delivery never displaces the local game.

## What changed

* On touch-first and standalone browsers, release the idle export worker after it transfers the complete bound bytes. The SDK sealer can then use the device without retaining the writer's inventory. Its worker also retires when the Vault request and all pending work finish. A subsequent changed snapshot will have to resend its full inventory. An unchanged snapshot reuses its exact verified File across both save actions.
* Read binding trailers without copying the entire PNG. Read both text namespaces in one pass while retaining CRC checks, signature verification, SDK sealing and independent reopening.
* A verified player record can now populate an empty login. A copy of an unchanged outer player object no longer blocks a newer signed ledger. Changed player fields, key changes, transfers and new restores still take precedence. Failed login reads have two bounded retries. No proof action is retried by this change.

## Qualification

The 1,000-card test uses the same updated `scripts/benchmark-identity-roundtrip.mjs` in both compiled trees. Run `node scripts/benchmark-identity-roundtrip.mjs 1000` after `pnpm test`. The sequence was reference, update, update, reference, reference, update. Each process makes a fresh test identity and repeats after movement. The reference is `292b3238`. Each row shows medians of three processes.

| Scenario | Prepare, bind and pack (ms) | Unpack, verify, extract and restore (ms) | Peak process RSS (KiB) |
| --- | --- | --- | --- |
| First export | 181 → 184 | 915 → 911 | 365824 → 365248 |
| Second export in same writer | 59 → 56 | 851 → 832 | 385920 → 391488 |

Each run checks byte equality after packing, verifies the identity binding and checks the restored position and all card IDs. These small changes do not establish a consistent speedup. The test isolates file construction and reopening. It does not use the phone's WebGL context, worker lifecycle, actual account media, enrolled offline seal or Files handoff.

In a local production Chrome touch session, we imported the 1,000-card fixture, tapped Save Game and confirmed the prompt. With external reads and signer enrollment unavailable, one enrollment request failed. In 1,231 ms the button reported an error and became available again. The document time origin stayed unchanged. Cold and service-worker offline reopens retained the fixture and movement. This tests failure handling only.

The physical phone lost its inspector connection while preparing on the prior production deployment. A WebKit CPU report during the same window recorded significant memory growth and no action taken. The termination reason is unresolved. The new build has not been tested on the phone. Check a successful native save, independent import on a disposable device, then plain identity login and offline reopen before declaring the issue resolved.

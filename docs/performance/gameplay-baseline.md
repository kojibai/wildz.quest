# Preserve responsive gameplay

Use `f7914bb4` as the reference for startup and gameplay with a mature save. `e75084ac` adds a test assertion and has identical game code. This baseline records a specific regression and its repair. It does not certify every device or memory target.

## Count input work across the entire action

In `031b15a8`, a 32 KiB destination looked economical. Each call to `encodeInto` received the entire remaining string. WebKit could convert that string to a Unicode scalar value string before filling just one page. A 32-page ASCII input could present 32 + 31 + … + 1 pages of text to WebKit. That is **528 pages of input for 32 pages of output**. A smaller scratch buffer made the repeated work worse. Correct hashes alone could never detect it.

On a large offline import and reopen replay, the encoder received 3,818,476,682 UTF-16 units before the repair and 510,622,032 after. Both runs consumed 510,622,032 units and recovered identical state. These counts measure text presented to the encoder across operations. They do not measure RAM, elapsed time or unique save size.

## Rules for every feature

1. Reuse the admitted, immutable source and existing owner-bound readers. Verify changed or unknown sources through their owning verifier. Never treat transport metadata as authority.
2. Append the change. Keep unchanged history, cards and media out of repeat verification and worker round trips. Keep quarantine evidence separate.
3. Use the existing digest functions. Within a required encoding, supply each input unit once. When paging proof JSON, use `encodeProofJson`, which slices the **input** first and preserves surrogate pairs. A page boundary must never truncate history.
4. Count background work through startup, idle, movement, panel close and offline reopen. A faster import that blocks first play fails the comparison. Measure peak process memory separately. Lower input work alone does not establish lower memory.

## Checks before release

`pnpm release:check` runs on pull requests and pushes to main through [CI](../../.github/workflows/ci.yml). It includes the following checks.

| Check | Regressions it catches |
| --- | --- |
| [ESLint](../../eslint.config.mjs) | New direct encoder calls outside the bounded proof JSON implementation, including literal bracket access and destructuring |
| [Encoding tests](../../tests/wildz-utf8-page.test.ts) | Repeated digest inputs, overlapping pages, altered canonical bytes, broken Unicode boundaries |
| [Worker tests](../../tests/wildz-durable-save-worker.test.ts) | Unchanged cards returned or resent, proof replay across twelve moves and offline reopen, invalid reuse after a change |

For a new data path, add a behavioral test at its owning boundary. Compare the same save, inputs and device with the baseline. Log cumulative input versus consumption, proof executions, transferred bodies, reads and writes, frame gaps and peak process memory. Include a growth event and a quiet movement sequence separately. Check recovered history, media, inventory and quarantine with external reads unavailable.

Run the installed iPhone PWA through startup, standing still, sustained running, camera movement and panel open/close. Record the build and separate device observations from desktop measurements. Investigate any freeze, reload or new stall before claiming a pass. Never commit a save, credential or device trace.

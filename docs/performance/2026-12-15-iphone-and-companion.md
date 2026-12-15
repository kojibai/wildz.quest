# Wildz field and continuity checks, December 15

## What can block a capture

The local discovery reducer seals and verifies the actual card. The reward used to wait on the gameplay publisher's flush after verification (3c9c5cff, December 9). A rejected write left the transition without a retry. A restored reveal without its corresponding inventory entry could draw the capsule while offering no reward actions. The checkpoint reader could also discard a pending inventory journal when an older movement checkpoint was read first.

Production logs show four iPhone player-state POSTs returning 413 from 00:47 to 00:55 Eastern, including a function invocation at 00:55:38. Request metadata cannot establish which player or creature was involved. The December 13 transport (d9b20207) could reject a compressed save above 8 MiB expanded before splitting the signed publication. An upload rejection does not explain a missing local card on its own.

The existing source boundary remains the verified, owner-bound inventory. The recovery checks cover stale movement reads, a committed prefix, missing custody, repeat capture and browser storage quota failures. Authenticated proof uploads and their sealed reader now allow up to 32 MiB expanded. Public gzip input retains the 8 MiB cap. The round trip uses a disposable signing identity, simulated delivery, real signatures, encrypted parts, failed publication before all parts arrive, and exact restoration including media. The deployment request limit and maximum of 40 extra parts still apply.

## Measured performance

| Exercise | Result | Scope |
| --- | --- | --- |
| Safari 27.2 on iPhone 17 Pro Max | 10,000 callback intervals, median and p95 17 ms, maximum 23 ms | Isolated foreground execution of compiled weather, swim pose and Market functions. No WebGL scene. |
| Same device, 5,000 listings | Search p95 8 to 3 ms, price sort p95 6 to 5 ms, featured p95 1 ms after changes | 3,000 intervals before and 10,000 after. Synthetic inputs. |
| Node mixed workload | 100,000 ticks, 20 restores. One talk sample over 16 ms at 19.83 ms | Simulation excludes render time and speech synthesis. |
| Node long session | 320,000 ticks over four simulated hours. Last sample used 40.8 MB heap. Exact offline history reopened. | Forced GC, no physical thermal or battery measurement. |
| Call endurance | 1,000 turns restored, 1,164 clips, 33 injected renderer failures | Local Kokoro with repeated audio cached and simulated recognition and output. |
| Desktop WebKit | Two exact greeting turns scheduled at 108 and 124 ms. One unfamiliar line took 7,847 ms. | Scheduled audio excludes speaker latency. The 500 ms novel speech target remains open. |

After compiling the tests, use scripts/check-ios-pressure.mjs with a disposable blank Safari session, scripts/benchmark-mixed-frames.mjs and scripts/benchmark-long-session.mjs with Node --expose-gc, and scripts/test-voice-endurance.mjs for accelerated voice checks. The phone run preceded the final capture and work changes.

## Companion audio

| Trigger | Source | Timing |
| --- | --- | --- |
| Quarry | Existing rock impacts | Strike index from the quarry animation |
| Tree | Existing wood samples | Forward stroke after arrival |
| Hay | Existing grass rustles | Forward stroke after arrival |
| Work limit | Five contextual lines, six pinned Kokoro blends | Existing field voice queue with repeat suppression |

The existing effects mixer handles contact volume. Each contact plays at most once, with no catch-up burst after a suspended frame. A high lifetime Bond score is retained on the card and capped only for the percentage consumed by the consent contract.

## Review trail

Reviewed the Receiz source authority and proof history continuity laws, installed SDK living subject runtime, MCP living subject operations, AI Skills live proof character, the Wildz voice and offline renderer decisions, and the architecture lock. Used the Three.js scene, mobile input, performance, gameplay, physics selection and audio checklists. No additional physics engine or independent custody store was introduced.

## Production bundle in desktop WebKit

Run node scripts/prepare-capture-recovery.mjs after test compilation, then use scripts/check-capture-recovery.js against the local production build. Four isolated mobile-sized browser contexts used disposable identity-bound Vaults with API requests answered locally with 503. The early close test exposed a reward that could remain open on the first tap. The close and Vault actions now share the Escape handler. Movement restore and same-player refresh retain dismissal for the matching discovery across changes to the inventory fingerprint.

| Starting save | Result after one close and a page reload |
| --- | --- |
| Capsule and 85 cards | One reward, 86 cards, controls available |
| Already sealed and 86 cards | One reward, 86 cards, controls available |
| Reveal without its card | No reward, 85 cards, controls available |
| Capsule and 85 cards with two forced quota exceptions on journal writes | One reward, 86 cards, controls available |

All four completed without page errors in the final run. This verifies the synthetic saves. It cannot establish which card bytes survived on the reporting iPhone.

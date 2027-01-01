# Wildz import, PNG routing and creation history

**The 500 MB whole-process target remains open.** No limits were added to history, media, cards, world size or memory. Results are offline desktop measurements. They cannot establish iPhone memory use, frame rate or crash behavior.

## Controlled comparison

Medians of three independent runs per configuration on the same Mac. [Individual runs](2026-12-31-import-scans.csv) are in execution order. The builds rotated across three rounds, reversing the order of storage tests in the middle round. Each full run used a fresh Node process with normal memory management, no forced collection and network fetches disabled. No release builds ran alongside these measurements.

| Storage | Build | Inspect peak | Activation peak | Full peak | Full time | Longest timer interval |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| raw | before | 627.8 MB | 745.2 MB | 823.3 MB | 7.006 s | 798 ms |
| raw | after | 629.2 MB | 744.1 MB | 818.4 MB | 6.614 s | 405 ms |
| raw | local | 514.2 MB | 786.3 MB | 812.4 MB | 6.508 s | 449 ms |
| idb | before | 681.1 MB | 709.6 MB | 709.6 MB | 6.911 s | 801 ms |
| idb | after | 681.1 MB | 705.6 MB | 705.6 MB | 6.452 s | 381 ms |
| idb | local | 510.6 MB | 627.7 MB | 728.8 MB | 6.483 s | 445 ms |

- **before** used Wildz 6daa9040 and the installed Receiz SDK 132.0.0.
- **after** used these changes with the same installed SDK.
- **local** used the updated Wildz with the compiled Receiz SDK from 5af4e14d3 in an isolated dependency tree. This diagnostic is separate from the pinned application build.
- **raw** used the existing continuity test database. It clones the owner record, then clones the whole database for the next write transaction. **idb** used the Wildz IndexedDB adapter over fake-indexeddb 6.2.5 with physical row segmentation. Neither adapter models the operating system’s browser process exactly.

As in the [previous comparison](2026-12-31-verifier-source.md), the workload opens a private 53,418,208-byte save, activates the player, creates the authorization artifact, indexes the Story and Vault, and performs repeated React server renders. Time starts at the file read. Process memory includes module loading. Each measurement is the cumulative peak resident set from process.resourceUsage().maxRSS multiplied by 1,024. One MB is 1,000,000 bytes. The longest interval is sampled by a 16.67 ms timer with phase markers. It includes synchronous server work.

With the published SDK, elapsed time fell by 5.6% on raw and 6.6% on idb. The longest sampled interval fell by 49% and 52% respectively. Full peak memory moved by less than 1% in both cases, within the run-to-run variation. The local SDK reduced inspection peaks, but its median full peak on idb was 23.2 MB higher than the updated application using the published SDK. No full run met the memory target.

## Why memory is still over budget

With the Wildz codec omitted, the published SDK alone reached 542,179,328, 541,884,416 and 507,330,560 bytes in three fresh processes. TextDecoder instrumentation counted two inputs of at least 50 million bytes per run. A follow-up stack trace located them in decodeReceizBundleEnvelope (53,418,208 bytes) and classifyReceizAssetContinuity (53,415,846 bytes). The latter coincided with a 539.5 MB resident peak in that diagnostic. The local source verifier handed off the verified basis once and performed neither large decode. The existing SDK version test requires the exact published package, excluding local patches and file overrides. The newer source avoids these conversions. Activation and rendering still exceed the target even with that source. The memory harness and the SDK integrity contract were left intact.

## Work removed

- A single validated PNG traversal locates the proof, optional legacy carrier, packed identity marker and image end. The private opener records retained spans for payload extraction. Unpacking uses the validated text locations and leaves every unrelated chunk intact. The SDK continues to verify the complete enclosing file. The importer compares the extracted payload against the SDK digest.
- Commerce reads only its own text values. One ZIP snapshot supplies both the root and restored files through the existing complete Merkle, shard and Fibonacci validation. This benefit is covered by a separate archive test. The private save is a PNG.
- The cooperative player reader can yield between creations. Action lookup indexes the first matching event once instead of scanning the whole event list for each command.
- An exact inventory match reuses the already normalized player, including its signed order. A different object or migration still takes the independent comparison path. The same save went from 674 to 563 admitted-cache hits. Each full run still performed 111 admissions and 121 card proof executions. The two panels performed no additional card checks.

## Integrity and qualification

Each build and storage combination also ran an independent fixed-clock integrity comparison. All six matched the canonical player, assets, quarantine and activated state including character and continuity. The Story contained 7,929 actions. The Vault kept 110 active cards and one quarantined card. The reopened original matched the complete input byte for byte. Carried and inventory memory restored with zero new card proof executions, including a new adapter instance for idb. Each run stored a 5,721,968-byte lossless original body, with 369 writes and either 206 (raw) or 211 (idb) high-level reads. These runs use local calls and no remote delivery or worker transport.

The local release command completed with 6,090 passing tests, zero failures and three skips for tests requiring an enrolled signer. Type checking, Receiz conformance, lint, the secret scan, the production build and verifier worker checks passed. The build reported circular chunk warnings. No SDK was published. No CI, deployment or on-device result is claimed.

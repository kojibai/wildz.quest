# Wildz sealed save import

**The 500 MB target remains open.** On a 53,418,208-byte private save, median peak process memory through local activation fell by 56.1%. The full run including panel rendering still peaked at 1,044 MB. The save, its identifiers and its content hashes stay outside the repository.

## Paired offline results

Medians of three fresh processes per build on the same Apple Silicon Mac running Node 24.15.0. MB uses 1,000,000 bytes. The attached [CSV](2026-12-31-import-memory.csv) preserves run order and individual high-water marks. Baseline is 3d63e5f2. Both builds used the official Receiz SDK 132.0.0.

| Measure | Baseline | Paged import | Reduction |
| --- | ---: | ---: | ---: |
| Peak through file inspection | 1,638 MB | 648 MB | 60.5% |
| Peak through local activation | 2,152 MB | 944 MB | 56.1% |
| Peak through authorization and panel renders | 2,152 MB | 1,044 MB | 51.5% |
| Time through inspection | 6.355 s | 5.707 s | 10.2% |
| Time through activation | 15.622 s | 8.303 s | 46.9% |
| Full elapsed time | 16.248 s | 8.736 s | 46.2% |
| Longest timer interval per run | 2,791 ms | 855 ms | 69.4% |
| Stored original document body | 53,418,208 B | 5,721,968 B | 89.3% |

## What changed

- Read private file bytes once, retain the complete signed original as a lossless gzip Blob where supported, and release private unpacking buffers after reading the sections. Old uncompressed records remain readable.
- Decode segmented history in pages. Share immutable strings and keep separate event objects even where their contents match. Sharing entire equal rows during development caused a visible creation to disappear. That implementation was discarded.
- Reuse only the exact immutable identity projection and checked player. Hash large inputs incrementally. Use the single-thread option of snarkjs for Groth16 verification to avoid the worker pool. The Receiz SDK is unchanged.
- Group device checkpoint writes after the owner transaction. Separate transaction traces counted eight write transactions before and four after. Both still wrote 369 records.

## Qualification and limitations

Each local run denied fetch, opened the same file through prepareWildzRestore and activated through restoreWildzArtifactForSurface on the card-vault surface. The harness used the repository's in-memory continuity database, reopened the local identity key for authorization, indexed all cards and story rows, then rendered both Story and Vault to static markup 72 times each for each of two panel revisions in alternating order. The baseline and candidate ran the same workload. Times start at the file read. Peak RSS uses process.resourceUsage().maxRSS in KiB multiplied by 1,024, including module loading. A 16.67 ms timer and stage boundaries sampled the event loop. These intervals include synchronous server rendering and do not measure phone frame rates. The test database clones every store for each write transaction, so it can amplify the cost of writes relative to browser IndexedDB.

A separate fixed-clock comparison matched canonical imported player, cards and quarantine, then matched activated play state, character and continuity. All eight creations, 16 creation events, 124 construction receipts, 110 held cards, one quarantined card and 7,929 story entries were preserved. Both runs had 111 inventory admission calls and 123 card verifier executions. Panel renders added zero verifications. Reopening stored inventory and carried cards from cloned records added zero card verifications. The prepared input and separately reopened sealed document each matched every byte of the original.

## Remaining allocation

With the codec loaded and the same input, calling only verifyReceizOfflineSealedFile peaked at 515,637,248, 517,537,792 and 517,390,336 bytes across three separate processes. That includes Node, loaded code and input. It precedes Wildz history expansion. The SDK's PNG verifier strips proof and provenance chunks, then reconstructs the basis again for continuity classification. Generic bundle and continuity readers also decode binary input as text. The next SDK optimization is to reuse the verified basis and avoid decoding known binary PNGs as JSON, preserving all native custody checks. Wildz still needs lower peak allocation in history materialization and owner storage even with that change. No iPhone memory or frame-rate result is implied.

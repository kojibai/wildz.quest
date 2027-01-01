# Wildz import and Receiz verifier

**The full import still exceeds 500 MB.** The same private 53,418,208-byte save was opened with network access disabled for the import. The source verifier eliminates two full binary-to-text conversions and hands off its checked payload once. Its isolated peak fell from 569 MB to 302 MB with the Wildz codec loaded. That number excludes game history, account activation and panel work.

## Results

| Median of three runs | Baseline | Updated Wildz, published SDK | Updated Wildz, local SDK |
| --- | ---: | ---: | ---: |
| Isolated verifier peak | 569 MB | 569 MB | 302 MB |
| Peak through inspection | 641 MB | 628 MB | 511 MB |
| Peak through activation | 941 MB | 757 MB | 797 MB |
| Full process peak | 1,066 MB | 822 MB | 814 MB |
| Inspection elapsed | 5.665 s | 5.708 s | 5.523 s |
| Activation elapsed | 8.231 s | 6.636 s | 6.425 s |
| Full elapsed | 8.703 s | 7.061 s | 6.899 s |
| Longest timer interval | 868 ms | 794 ms | 793 ms |

The published-SDK build reduced full peak memory by 22.9% and elapsed time by 18.9% versus baseline. Its inspection took 43 ms longer. With the local SDK, full peak memory fell 23.6% and elapsed time fell 20.7% versus baseline. The local SDK had a higher median activation peak than the published-SDK build. The individual full-run ranges overlap, so the 8 MB difference between updated builds is inconclusive. No run met the whole-process target.

[The CSV](2026-12-31-verifier-source.csv) records all nine full runs in rotating order. Each configuration also had three independent isolated verifier runs. The full runs used fresh Node processes on the same Mac with release tests stopped. Elapsed times start at the file read. Peak measurements are cumulative high-water marks within each fresh Node process, including module loading, measured with process.resourceUsage().maxRSS in KiB times 1,024. MB means 1,000,000 bytes. Each process used its normal heap, with no forced collection or memory limit.

- **Baseline** used Wildz 54d858ce with the published Receiz 132.0.0 distribution.
- **Updated Wildz** retains that exact published SDK. It shares the initialized BN128 verification engine, checks complete immutable worker cards for exact equality before sharing, and reads wardrobe heads together. The private import can yield at JSON value boundaries as it crosses pages. Synchronous readers drain the same parser. Each proof still supplies its own inputs and result. Matching names, coordinates and digests alone cannot reuse a card.
- **Local source** used the same Wildz changes with the emitted Receiz SDK from 5af4e14d3 in an isolated dependency tree. The SDK strips proof and provenance together while preserving separate text budgets, uses the existing incremental SHA-256 implementation for large private PNGs, and reuses the verified basis. Native ownership and continuity checks precede plain-document handoff. Older SDKs use the existing extraction and digest check. No registry version, live install or release pin was changed.

## Integrity and limits

The full run uses the [previous workload](2026-12-31-import-memory.md) with the same real preparation and activation paths, authorization, Story and Vault indexing and repeated server renders. All configurations returned verified identity binding, 110 held cards, one quarantined card and 7,929 actions. Separate fixed-clock comparisons matched the entire canonical imported history, quarantine, activated play state, character and continuity. Stored inventory and carried cards reopened offline with zero new card checks. The original and reopened sealed bytes were identical. A second offline comparison used the production IndexedDB adapter over fake-indexeddb 6.2.5 and reopened through a fresh adapter in the same process. The same checks passed in all three configurations. The stored compressed body remained 5,721,968 bytes.

Inventory admission calls stayed at 111. Executed card checks dropped from 123 to 121. The transaction trace counted 211 versus 206 reads and 369 writes in both cases. The in-memory continuity test database makes a private clone on owner storage and another whole-store copy at the next write transaction. The traces attributed roughly 110 MB of additional live JS heap to each of those two clones in the baseline. Browser IndexedDB uses a different physical layout. The full test still charges both copies. It exercises neither an iPhone nor live frame rendering. The 16.67 ms interval sampler includes synchronous server rendering and does not measure display FPS.

## Separate storage diagnostic

The [adapter diagnostic](2026-12-31-verifier-idb.csv) repeated the full workload with Wildz’s IndexedDB adapter and fake-indexeddb 6.2.5. It exercised the production row layout in Node. The build and other tests were running concurrently. These measurements are load-sensitive and cannot be compared directly with the controlled table above. The simulated database does not measure a browser storage process.

| Median of three concurrent-load runs | Baseline | Updated Wildz, published SDK | Updated Wildz, local SDK |
| --- | ---: | ---: | ---: |
| Full process peak | 619 MB | 546 MB | 566 MB |
| Full elapsed | 9.975 s | 8.316 s | 10.581 s |
| Longest timer interval | 987 ms | 1,220 ms | 897 ms |

The published-SDK timer gap and the local-SDK elapsed time regressed in this diagnostic. All nine runs exceeded 500 MB. A separate CPU trace showed work in PNG checksums and hashing before the Vault read and synchronous play-state normalization during activation. The measured intervals also include module startup and repeated React server renders. No signer, input file or private record is included here.

## Local checks

The Wildz local release check passed all 6,090 tests with no skips, type checks, lint, the secret scan, build and verifier-worker checks. The build reported circular chunk warnings. Offline qualification accepted a valid proof and rejected tampering without network calls. The disposable test signer was removed. Live API, checkout and webhooks require an environment that was outside this local check.

Receiz passed 109 focused tests across the source and emitted SDK, seven package-boundary tests and 63 account-entry checks. The broader authority run caught a pre-existing two-write assertion. A baseline reproduction confirmed the mismatch and a one-write diagnostic exposed missing stronger display facts. Receiz c7fbeae20 updated the projection and the contract. The 70 collection and annotation tests passed, including both formats, and the separate held-document run passed. The full source-authority command then passed all 283 tests and all 25 held-document checks with no skips.

The configured SDK build passed. An additional direct type check of the excluded parser source reported a pre-existing missing JSZipObject.internalStream declaration at line 1517 of canonicalSource.ts. No change was made to ZIP behavior or type exclusions.

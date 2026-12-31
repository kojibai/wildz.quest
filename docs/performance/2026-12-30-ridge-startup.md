# Wildz reopening, input and gathering at 60 Hz

Both local production previews ran in the same Chrome version on the same Mac with isolated test profiles. The reference is `5ec88787`. The candidate keeps a stable canvas across game updates, gives slow driver initialization a separate paint and omits empty construction projections. Durations are milliseconds. Each comparison reads reference → candidate.

## Startup

[Launch observations](2026-12-30-ridge-runs.csv) span the first measured animation callback through one second after controls appear. World and first movement are medians since navigation. First input is event delivery to a changed minimap crop followed by a WebGL draw submission. The stall count uses elapsed callback gaps strictly above 50 ms with unrounded samples. The estimates of missed intervals use successive browser animation timestamps rounded to the nearest 16.67 ms period. These measures do not establish physical screen presentation or finger-to-photon latency.

| Scenario | Pairs | World | First movement | First input | Worst input | Worst gap | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| new | 4 | 690.5 → 748 | 755 → 828 | 8.5 → 9 | 10 → 10 | 54.66 → 43.65 | 1 → 0 | 8 → 4 |
| cold | 4 | 728 → 855.5 | 790 → 919 | 9.5 → 9.5 | 10 → 12 | 40.41 → 44.72 | 0 → 0 | 0 → 4 |
| offline | 4 | 518 → 555 | 570 → 610.5 | 7.5 → 6.5 | 8 → 8 | 49.665 → 47.375 | 0 → 0 | 1 → 3 |
| no-head | 2 | 2003.5 → 1995.5 | 2084 → 2035.5 | 8 → 8.5 | 9 → 9 | 67.63 → 42.45 | 1 → 0 | 3 → 0 |
| all | 14 | 705.5 → 759.5 | 767.5 → 829.5 | 8.5 → 9 | 10 → 12 | 67.63 → 47.375 | 2 → 0 | 12 → 11 |

See the [previous run](2026-12-30-finish-startup.md) for historical observations. All baseline values here were measured again.

## Reopening offline

[Sequential offline reopens](2026-12-30-ridge-reopens.csv) required each new page to restore the last page’s moved position, retain the 1,000-card account, have a controlling worker and move again.

| Reopens per build | World | Movement | Touch | Worst callback | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 528.5 → 540 | 568 → 582.5 | 8 → 8 | 43 → 43 | 0 → 0 | 7 → 2 |

[Reverse-order reopens](2026-12-30-ridge-reverse.csv) ran a second full sequence with the candidate first. The validation checks and movement pattern were unchanged. A third [interleaved comparison](2026-12-30-ridge-interleaved.csv) kept a separate disposable profile for each build and ran one launch at a time, reversing the order for each successive pair. This reduces sensitivity to load changes across longer runs.

| Order | Reopens per build | World | Movement | Touch | Worst callback | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Candidate first | 10 | 523.5 → 544.5 | 568 → 587.5 | 7.5 → 7 | 40 → 41 | 0 → 0 | 0 → 1 |
| Both block orders | 20 | 524.5 → 543.5 | 568 → 582.5 | 8 → 8 | 43 → 43 | 0 → 0 | 7 → 3 |
| Interleaved | 10 | 513.5 → 554 | 545 → 600.5 | 8 → 8 | 42 → 43 | 0 → 0 | 0 → 3 |
| All reopens | 30 | 521.5 → 546 | 561 → 592 | 8 → 8 | 43 → 43 | 0 → 0 | 7 → 6 |

## Repeated inputs

[Individual press timings](2026-12-30-ridge-inputs.csv) include the first input and all direction reversals. The motion probe records whole milliseconds. Differences below one millisecond in group means should be treated as provisional.

| Device | Presses per build | Position | Draw median | Draw mean | Draw p95 | Draw max |
| --- | --- | --- | --- | --- | --- | --- |
| keyboard | 52 | 2 → 2 | 4.5 → 4 | 4.77 → 4.65 | 8 → 8 | 9 → 8 |
| mobile | 26 | 2 → 2 | 5 → 4 | 5.08 → 4.85 | 8 → 8 | 10 → 9 |
| desktop | 26 | 2 → 2 | 5 → 4 | 5.04 → 4.73 | 9 → 9 | 10 → 10 |

## Gathering and recovery

[Field action timings](2026-12-30-ridge-field.csv) use port 3272 for baseline and 3271 for candidate. The full tap timer begins before automation checks that the target is stable. The additional press timer begins on actual pointer delivery. Both end when the satchel reflects the new item. The motion test runs through the action and recovery, then verifies credit and bond after reopening.

| Action | Per build | Press to credit | Full tap | Movement input | Worst draw gap | Draw gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| timber | 3 | 38 → 33 | 95 → 85 | 6 → 6 | 34 → 31 | 0 → 0 | 0 → 0 |
| stone | 3 | 38 → 32 | 84 → 89 | 8 → 7 | 26 → 26 | 0 → 0 | 0 → 0 |
| hay | 3 | 22 → 23 | 83 → 78 | 7 → 6 | 31 → 38 | 0 → 0 | 0 → 0 |
| all gathers | 9 | 32 → 32 | 86 → 85 | 7 → 6 | 34 → 38 | 0 → 0 | 0 → 0 |
| bond | 9 | — | — | 5 → 4 | 28 → 27 | 0 → 0 | 0 → 0 |

## Scope and follow-up

This is the first performance build. It precedes the opening handoff adjustment, printed deck and resident changes. The full test run on this build passed 5,959 with three skipped. The opening path took longer even with fewer late frames. See the [integrated comparison](2026-12-30-glade-startup.md) for the separate retest.

[Trace samples](2026-12-30-ridge-traces.csv) and [additional hay and bonding checks](2026-12-30-ridge-diagnostic.csv) are diagnostic runs outside the main sample. Two extra hay gathers and two bonds per build check for recurrence of the previously observed 152 ms gap. A short run cannot rule out a rare stall.

The diagnostic file also retains an earlier baseline-only probe of hay and stone. Its two gather gaps reached 419 and 402 ms and its bond gaps reached 115 and 138 ms. In each of these four long frames Chrome reported no attributed script, zero blocking time, and rendering only in the last four milliseconds. This does not establish a cause. The second probe in the same file alternates builds and measures hay twice per build. Its worst bond gaps were 24 and 20 ms. Do not combine those unpaired outliers with the paired main results.

In the 14 paired launches, estimated missed intervals starting after the controls appeared fell from five to zero. The other eleven candidate misses occurred before or during that transition. The world took a median 54 ms longer to open. Across all 30 repeated offline reopens the candidate was 24.5 ms slower at the median. The interleaved subset regressed from zero to three missed intervals. This pass did not meet the zero-miss goal.

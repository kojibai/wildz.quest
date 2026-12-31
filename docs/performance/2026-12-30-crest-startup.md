# Wildz reopening, input and gathering at 60 Hz

The reference is the production build of `f06e8ad1`. The candidate is `79eeb646` including the performance changes in `c6ea6539`. It includes the opening scheduler, offscreen summary, scene, keyboard, action pad, work selection and trail race changes. The [intermediate comparison](2026-12-30-line-startup.md) predates the offscreen summary, terrain reuse and race changes. Pairs ran on the same Mac and the same browser with separate local profiles. All timings are milliseconds. The display rate is checked from actual callbacks in every measured run.

## Startup

[Launch observations](2026-12-30-crest-runs.csv) span the first measured animation callback through one second after controls appear. World and first movement are medians since navigation. First input is event delivery to a changed minimap crop followed by a WebGL draw submission. The stall count uses elapsed callback gaps strictly above 50 ms with unrounded samples. The estimates of missed intervals use successive browser animation timestamps rounded to the nearest 16.67 ms period. These measures do not establish physical screen presentation or finger-to-photon latency.

| Scenario | Pairs | World | First movement | First input | Worst input | Worst gap | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| new | 4 | 650.5 → 657 | 740.5 → 715 | 8.5 → 9 | 9 → 9 | 59.74 → 49.12 | 1 → 0 | 4 → 1 |
| cold | 4 | 739.5 → 781.5 | 804.5 → 853 | 10.5 → 11.5 | 11 → 12 | 43.175 → 44.21 | 0 → 0 | 2 → 1 |
| offline | 4 | 551 → 543 | 596 → 590 | 8 → 8 | 11 → 8 | 55.81 → 38.82 | 1 → 0 | 2 → 0 |
| no-head | 2 | 1958.5 → 1963 | 2010.5 → 2005 | 8 → 9.5 | 8 → 10 | 45.615 → 39.64 | 0 → 0 | 2 → 0 |
| all | 14 | 699.5 → 685.5 | 769.5 → 734 | 8.5 → 9 | 11 → 12 | 59.74 → 49.12 | 2 → 0 | 10 → 2 |

The three launch misses and two sequential offline misses from the [prior comparison](2026-12-30-flow-startup.md) are historical observations. The reference figures here come from a new run of that build.

## Reopening offline

[Sequential offline reopens](2026-12-30-crest-reopens.csv) required each new page to restore the last page’s moved position, retain the 1,000-card account, have a controlling worker and move again.

| Reopens per build | World | Movement | Touch | Worst callback | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 502 → 524.5 | 543 → 565 | 7 → 8 | 39 → 42 | 0 → 0 | 1 → 3 |

## Repeated inputs

[Individual press timings](2026-12-30-crest-inputs.csv) include the first input and all direction reversals. The motion probe records whole milliseconds. Differences below one millisecond in group means should be treated as provisional.

| Device | Presses per build | Position | Draw median | Draw mean | Draw p95 | Draw max |
| --- | --- | --- | --- | --- | --- | --- |
| keyboard | 52 | 2 → 2 | 4.5 → 5 | 4.75 → 5.08 | 8 → 7 | 9 → 8 |
| mobile | 26 | 2 → 2 | 4 → 4 | 4.5 → 4.23 | 8 → 8 | 9 → 8 |
| desktop | 26 | 2 → 2 | 4 → 4 | 4.42 → 4.46 | 8 → 8 | 8 → 9 |

## Gathering and recovery

[Field action timings](2026-12-30-crest-field.csv) use port 3272 for baseline and 3271 for candidate. The full tap timer begins before automation checks that the target is stable. The additional press timer begins on actual pointer delivery. Both end when the satchel reflects the new item. The motion test runs through the action and recovery, then verifies credit and bond after reopening.

| Action | Per build | Press to credit | Full tap | Movement input | Worst draw gap | Draw gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| timber | 3 | 34 → 33 | 92 → 86 | 8 → 6 | 35 → 32 | 0 → 0 | 0 → 0 |
| stone | 3 | 40 → 50 | 82 → 99 | 7 → 14 | 26 → 27 | 0 → 0 | 0 → 0 |
| hay | 3 | 23 → 29 | 77 → 85 | 6 → 7 | 33 → 32 | 0 → 0 | 0 → 0 |
| all gathers | 9 | 33 → 33 | 80 → 91 | 7 → 7 | 35 → 32 | 0 → 0 | 0 → 0 |
| bond | 9 | — | — | 4 → 4 | 26 → 27 | 0 → 0 | 0 → 0 |

## Observations

The sequential series reproduced an offline regression. The candidate's three misses all occurred between identity and owner-state readiness, 146–169 ms after navigation. A prior trace showed a roughly 26 ms native IndexedDB clone in that window. Timing alone cannot attribute every gap to it. Median identity readiness was 126.5 → 117 ms and canvas readiness was 301.5 → 302 ms. First draw regressed from 495 to 516.5 ms. The candidate allowed one extra frame at every late paint handoff, including shader compilation and inventory processing.

See the [following comparison](2026-12-30-finish-startup.md) for a dedicated entry-only retry. Host load rose substantially in the middle of the first launch comparisons. These results include the busy runs.

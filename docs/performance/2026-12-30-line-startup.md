# Wildz reopening, input and gathering at 60 Hz

The reference is the production build of `f06e8ad1`. The candidate changes the opening scheduler, keyboard direction tracking, action pad and live work-source selection. Pairs ran on the same Mac and the same browser with separate local profiles. All timings are milliseconds. The display rate is checked from actual callbacks in every measured run.

## Startup

[Launch observations](2026-12-30-line-runs.csv) span the first measured animation callback through one second after controls appear. World and first movement are medians since navigation. First input is event delivery to a changed minimap crop followed by a WebGL draw submission. The stall count uses elapsed callback gaps strictly above 50 ms with unrounded samples. The estimates of missed intervals use successive browser animation timestamps rounded to the nearest 16.67 ms period. These measures do not establish physical screen presentation or finger-to-photon latency.

| Scenario | Pairs | World | First movement | First input | Worst input | Worst gap | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| new | 4 | 629.5 → 616.5 | 688.5 → 679 | 8.5 → 8.5 | 9 → 9 | 73.255 → 39.645 | 1 → 0 | 8 → 0 |
| cold | 4 | 701.5 → 692 | 766.5 → 746.5 | 9.5 → 10 | 11 → 12 | 39.44 → 49.245 | 0 → 0 | 2 → 1 |
| offline | 4 | 503.5 → 510.5 | 561 → 546 | 7 → 8 | 8 → 8 | 37.06 → 41.52 | 0 → 0 | 0 → 1 |
| no-head | 2 | 1950.5 → 1969.5 | 2000 → 2009.5 | 8 → 9 | 8 → 9 | 38.435 → 40.77 | 0 → 0 | 1 → 0 |
| all | 14 | 663.5 → 646 | 728.5 → 704.5 | 8 → 9 | 11 → 12 | 73.255 → 49.245 | 1 → 0 | 11 → 2 |

The three launch misses and two sequential offline misses from the [prior comparison](2026-12-30-flow-startup.md) are historical observations. The reference figures here come from a new run of that build.

## Reopening offline

[Sequential offline reopens](2026-12-30-line-reopens.csv) required each new page to restore the last page’s moved position, retain the 1,000-card account, have a controlling worker and move again.

| Reopens per build | World | Movement | Touch | Worst callback | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 508 → 512.5 | 553.5 → 547 | 7 → 8 | 40 → 41 | 0 → 0 | 5 → 2 |

## Repeated inputs

[Individual press timings](2026-12-30-line-inputs.csv) include the first input and all direction reversals. The motion probe records whole milliseconds. Differences below one millisecond in group means should be treated as provisional.

| Device | Presses per build | Position | Draw median | Draw mean | Draw p95 | Draw max |
| --- | --- | --- | --- | --- | --- | --- |
| keyboard | 52 | 3 → 3 | 6 → 6 | 5.69 → 5.92 | 8 → 7 | 8 → 8 |
| mobile | 26 | 2 → 2 | 5 → 5 | 5.46 → 5.23 | 8 → 7 | 8 → 7 |
| desktop | 26 | 2 → 2 | 5 → 5 | 5.27 → 5.42 | 8 → 7 | 8 → 8 |

## Gathering and recovery

[Field action timings](2026-12-30-line-field.csv) use port 3272 for baseline and 3271 for candidate. The full tap timer begins before automation checks that the target is stable. The additional press timer begins on actual pointer delivery. Both end when the satchel reflects the new item. The motion test runs through the action and recovery, then verifies credit and bond after reopening.

| Action | Per build | Press to credit | Full tap | Movement input | Worst draw gap | Draw gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| timber | 3 | 50 → 39 | 97 → 104 | 14 → 8 | 27 → 29 | 0 → 0 | 0 → 0 |
| stone | 3 | 43 → 39 | 85 → 90 | 8 → 8 | 29 → 29 | 0 → 0 | 0 → 0 |
| hay | 3 | 23 → 37 | 84 → 91 | 7 → 7 | 34 → 33 | 0 → 0 | 0 → 0 |
| all gathers | 9 | 40 → 39 | 86 → 91 | 8 → 8 | 34 → 33 | 0 → 0 | 0 → 0 |
| bond | 9 | — | — | 5 → 5 | 27 → 28 | 0 → 0 | 0 → 0 |

## Interpretation

This was the intermediate build. The first new-account run contributed eight of the reference build’s eleven misses. Removing that run alone would leave three. The two remaining candidate misses were during restored owner-state loading. Sequential reopens still had two early misses. Keyboard median and maximum were unchanged, with a 0.23 ms higher mean. Hay press-to-credit rose by 14 ms while timber and stone improved. The last field runs coincided with elevated host load. The [final comparison](2026-12-30-crest-startup.md) repeats these checks with the following changes included.

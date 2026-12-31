# Wildz reopening, input and gathering at 60 Hz

Both local production previews ran in the same Chrome version on the same Mac with isolated test profiles. The reference is `5ec88787`. The candidate keeps a stable canvas across game updates, gives slow driver initialization a separate paint and omits empty construction projections. Durations are milliseconds. Each comparison reads reference → candidate.

## Startup

[Launch observations](2026-12-30-glade-runs.csv) span the first measured animation callback through one second after controls appear. World and first movement are medians since navigation. First input is event delivery to a changed minimap crop followed by a WebGL draw submission. The stall count uses elapsed callback gaps strictly above 50 ms with unrounded samples. The estimates of missed intervals use successive browser animation timestamps rounded to the nearest 16.67 ms period. These measures do not establish physical screen presentation or finger-to-photon latency.

| Scenario | Pairs | World | First movement | First input | Worst input | Worst gap | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| new | 3 | 646 → 655 | 718 → 711 | 9 → 8 | 10 → 10 | 57.34 → 41.52 | 1 → 0 | 7 → 1 |
| cold | 3 | 744 → 731 | 812 → 779 | 10 → 10 | 11 → 11 | 42.295 → 41.835 | 0 → 0 | 1 → 0 |
| offline | 3 | 502 → 520 | 532 → 573 | 8 → 7 | 8 → 10 | 41.535 → 40.955 | 0 → 0 | 1 → 0 |
| no-head | 1 | 2003 → 1999 | 2047 → 2036 | 9 → 8 | 9 → 8 | 41.84 → 42.72 | 0 → 0 | 1 → 0 |
| all | 10 | 693.5 → 663 | 752.5 → 724.5 | 9 → 8 | 11 → 11 | 57.34 → 42.72 | 1 → 0 | 10 → 1 |

See the [previous run](2026-12-30-finish-startup.md) for historical observations. All baseline values here were measured again.

## Reopening offline

[Sequential offline reopens](2026-12-30-glade-reopens.csv) required each new page to restore the last page’s moved position, retain the 1,000-card account, have a controlling worker and move again.

| Reopens per build | World | Movement | Touch | Worst callback | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 522.5 → 509.5 | 557 → 555 | 7.5 → 8 | 42 → 40 | 0 → 0 | 2 → 3 |

Order alternates by pair, with separate profiles.

## Repeated inputs

[Individual press timings](2026-12-30-glade-inputs.csv) include the first input and all direction reversals. The motion probe records whole milliseconds. Differences below one millisecond in group means should be treated as provisional.

| Device | Presses per build | Position | Draw median | Draw mean | Draw p95 | Draw max |
| --- | --- | --- | --- | --- | --- | --- |
| keyboard | 52 | 2 → 2 | 5 → 5 | 4.94 → 5.02 | 7 → 7 | 8 → 9 |
| mobile | 26 | 2 → 2 | 4 → 4 | 4.69 → 4.85 | 9 → 8 | 9 → 9 |
| desktop | 26 | 2 → 2 | 4 → 4 | 4.35 → 4.54 | 8 → 7 | 9 → 8 |

## Gathering and recovery

[Field action timings](2026-12-30-glade-field.csv) use port 3272 for baseline and 3271 for candidate. The full tap timer begins before automation checks that the target is stable. The additional press timer begins on actual pointer delivery. Both end when the satchel reflects the new item. The motion test runs through the action and recovery, then verifies credit and bond after reopening.

| Action | Per build | Press to credit | Full tap | Movement input | Worst draw gap | Draw gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| timber | 1 | 29 → 37 | 76 → 84 | 5 → 7 | 22 → 31 | 0 → 0 | 0 → 0 |
| stone | 3 | 49 → 38 | 109 → 85 | 8 → 7 | 37 → 25 | 0 → 0 | 0 → 0 |
| hay | 3 | 27 → 23 | 92 → 82 | 7 → 7 | 33 → 42 | 0 → 0 | 0 → 1 |
| all gathers | 7 | 38 → 33 | 98 → 84 | 8 → 7 | 37 → 42 | 0 → 0 | 0 → 1 |
| bond | 7 | — | — | 5 → 5 | 25 → 27 | 0 → 0 | 0 → 0 |

## Verification scope

The integrated candidate includes the startup adjustment, Lantern 21 print sheet and returning trainer changes. The [earlier test](2026-12-30-ridge-startup.md) ran separately. Its baseline-only diagnostic outliers are preserved there. The [worker traces](2026-12-30-glade-traces.csv) separate resource work and durable writes from the total wait for inventory credit.

For reproduction, use two production builds on the same machine on loopback ports 3272 (baseline) and 3271 (candidate). Use a disposable Chrome profile with GPU acceleration and verify a median animation interval near 16.67 ms in each run. The browser measured here is Chrome 159.0.8154.113 on macOS, with Energy Saver disabled in the synthetic test profile. These runs did not measure a physical phone. Use the fixture accounts only. The harness blocks external reads and exercises the real service worker on offline reopens. The input and gathering probes disable service workers to measure the foreground actions independently.

```sh
node scripts/prepare-gameplay-soak.mjs --gather
node scripts/benchmark-first-movement.cjs gladeFinal 3 --compare --fixed-hold
node scripts/benchmark-first-movement.cjs gladeNet 1 --compare --fixed-hold --no-head --cellular
node scripts/benchmark-motion-browser.cjs 4 --keyboard
node scripts/benchmark-motion-browser.cjs 2
node scripts/benchmark-first-movement.cjs gladeRestarts 1 --interleave --fixed-hold --repeat-offline --compare
node scripts/benchmark-field-actions.cjs --trace-field --compare
node scripts/benchmark-field-actions.cjs --trace-field --repeat-stone-hay
node scripts/benchmark-action-pad.cjs
node scripts/benchmark-plant-textures.cjs
```

## Results and limitations

This comparison is for commit `5a379394` before adding the counter staff and shop. In ten launches, misses after controls appeared fell from four to zero. The candidate's single missed interval occurred before mounting the canvas. Repeated offline reopens were 13 ms faster at the median with one extra missed interval. All three candidate misses in these reopens occurred between identity and owner-state callbacks, overlapping campaign evaluation and local restore. No long task was attributed in those windows. The fresh baseline also missed intervals here. It would be premature to blame a particular database read or the Kai clock.

No candidate bonding draw gap exceeded 27 ms across seven runs. The historical 152 ms gap did not recur in the paired baseline either. One hay run had a missed interval with a 42 ms draw gap and a separate browser long-animation-frame measurement of 55.575 ms. Chrome attributed 27.185 ms to the Fiber animation callback 2.784 s after the press, well after inventory credit. Keyboard median and p95 were unchanged and the maximum was 1 ms worse. The previous reference results of five startup and thirteen offline misses are historical observations, not the baseline for these samples.

All launch buffers were 487 × 1055. Cold restores matched at 93 draws and 135,528 triangles, offline at 95 draws and 146,392 triangles. Fresh scenes varied by account. Movement speed, gait, foliage, collision and shadow settings were unchanged. The action-pad probe and the four plant texture comparisons passed. The local production build passed with circular chunk warnings. The full test suite passed 5,961 tests and skipped three. The zero-miss target remains open.

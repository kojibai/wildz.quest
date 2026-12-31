# Wildz reopening, input and gathering at 60 Hz

Both local production previews ran in the same Chrome version on the same Mac with isolated test profiles. The reference is `5ec88787`. The integrated candidate is `2add04cc`. This final smoke test includes the hall staff, minigames, shop, building signs and world labels. The first two launches in each profile prepare the consecutive offline reopens. The offline rows in both tables are the same observations. Durations are milliseconds. Each comparison reads reference → candidate.

## Startup

[Launch observations](2026-12-30-hall-runs.csv) span the first measured animation callback through one second after controls appear. World and first movement are medians since navigation. First input is event delivery to a changed minimap crop followed by a WebGL draw submission. The stall count uses elapsed callback gaps strictly above 50 ms with unrounded samples. The estimates of missed intervals use successive browser animation timestamps rounded to the nearest 16.67 ms period. These measures do not establish physical screen presentation or finger-to-photon latency.

| Scenario | Pairs | World | First movement | First input | Worst input | Worst gap | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| new | 1 | 863 → 738 | 923 → 811 | 11 → 13 | 11 → 13 | 54.375 → 41.87 | 2 → 0 | 11 → 2 |
| cold | 1 | 742 → 771 | 803 → 854 | 11 → 10 | 11 → 10 | 42.245 → 42.095 | 0 → 0 | 0 → 0 |
| offline | 10 | 546 → 548.5 | 598.5 → 591.5 | 7 → 8 | 11 → 10 | 41.195 → 42.315 | 0 → 0 | 0 → 3 |
| all | 12 | 548.5 → 573 | 603.5 → 616.5 | 7 → 8.5 | 11 → 13 | 54.375 → 42.315 | 2 → 0 | 11 → 5 |

See [the larger paired test](2026-12-30-glade-startup.md) for the performance build before the hall and storefront additions. All baseline values here were measured again.

## Reopening offline

[Sequential offline reopens](2026-12-30-hall-reopens.csv) required each new page to restore the last page’s moved position, retain the 1,000-card account, have a controlling worker and move again.

| Reopens per build | World | Movement | Touch | Worst callback | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 546 → 548.5 | 598.5 → 591.5 | 7 → 8 | 41 → 42 | 0 → 0 | 0 → 3 |

Order alternates by pair, with separate profiles.

## Repeated inputs

[Individual press timings](2026-12-30-hall-inputs.csv) include the first input and all direction reversals. The motion probe records whole milliseconds. Differences below one millisecond in group means should be treated as provisional.

| Device | Presses per build | Position | Draw median | Draw mean | Draw p95 | Draw max |
| --- | --- | --- | --- | --- | --- | --- |
| keyboard | 26 | 2 → 2 | 4 → 4 | 4.46 → 4.62 | 8 → 8 | 9 → 9 |

## Gathering and recovery

[Field action timings](2026-12-30-hall-field.csv) use port 3272 for baseline and 3271 for candidate. The full tap timer begins before automation checks that the target is stable. The additional press timer begins on actual pointer delivery. Both end when the satchel reflects the new item. The motion test runs through the action and recovery, then verifies credit and bond after reopening.

| Action | Per build | Press to credit | Full tap | Movement input | Worst draw gap | Draw gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| timber | 1 | 32 → 45 | 79 → 91 | 6 → 10 | 26 → 24 | 0 → 0 | 0 → 0 |
| stone | 1 | 32 → 29 | 80 → 71 | 9 → 6 | 27 → 25 | 0 → 0 | 0 → 0 |
| hay | 1 | 21 → 23 | 83 → 78 | 7 → 6 | 30 → 32 | 0 → 0 | 0 → 0 |
| all gathers | 3 | 32 → 29 | 80 → 78 | 7 → 6 | 30 → 32 | 0 → 0 | 0 → 0 |
| bond | 3 | — | — | 4 → 5 | 27 → 23 | 0 → 0 | 0 → 0 |

## What remains

The final check is small. The fresh launch and cold restore were measured only once per build. The reference went first on the fresh launch. The updated build missed two intervals during the fresh launch. One came before the identity progress callback, another between canvas initialization and the first draw. Three of the ten offline reopens missed an interval each, one between the identity and owner-state callbacks, two after canvas initialization. No application step can be identified as the sole cause. The comparison does not certify zero freezes. No change lowers resolution, simulation speed or character quality.

## Local checks

- Chrome 159.0.8154.113 on macOS with a separate synthetic profile per build. All launch buffers measured 487 × 1055. Each animation series had a median interval near 16.67 ms. Disposable Energy Saver settings matched the preceding paired test. No physical phone or display was instrumented.
- The [same test method](2026-12-30-glade-startup.md) used `benchmark-first-movement.cjs hallRestarts 1 --interleave --fixed-hold --repeat-offline --compare`, `benchmark-motion-browser.cjs 2 --keyboard`, `benchmark-field-actions.cjs --trace-field --compare` and `benchmark-action-pad.cjs`.
- In the development fixture, the mobile viewport showed an exterior sign and one counter prompt. The dealer revealed the concealed card at hand end, and the print sheet uploaded once. Higher or Lower reached both a loss and a five-call win in separate sessions. Selecting a design and reopening it consumed no materials. The seller view showed only the current seller’s active listing. All sellers restored the other listing.
- The two tool recipes were tested with a reconstructed workbench and actual harvested material proofs. The browser checks did not confirm a final tool exchange at an owned workbench, an authenticated purchase, or real funds. The main performance sequence measures restored exploration, not the cost of a crowded shop.
- The production build passed with circular chunk warnings. Changed TypeScript files passed ESLint. The full local suite passed 5,967 tests with three skipped. Separate concurrent profile and identity edits are outside this comparison.

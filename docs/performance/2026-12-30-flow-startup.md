# Wildz launch, field movement and manual updates at 60 Hz

The baseline is the local production build of `d1fd5ea4`. The candidate includes the terrain and controls changes, removal of actor floor rings, and explicit update consent. Each arrow compares the baseline with the candidate on the same Mac. Times are in milliseconds. This report covers local Chrome only.

## Startup

[Launch observations](2026-12-30-flow-runs.csv) span the first measured animation callback through one second after controls appear. World and first movement are medians since navigation. First input is event delivery to a changed minimap crop followed by a WebGL draw submission. The stall count uses elapsed callback gaps strictly above 50 ms with unrounded samples. The estimates of missed intervals use successive browser animation timestamps rounded to the nearest 16.67 ms period. These measures do not establish physical screen presentation or finger-to-photon latency.

| Scenario | Pairs | World | First movement | First input | Worst input | Worst gap | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| new | 4 | 623 → 607 | 690 → 670 | 10 → 9.5 | 11 → 10 | 39.065 → 39.315 | 0 → 0 | 2 → 0 |
| cold | 4 | 696 → 693.5 | 750 → 735.5 | 10 → 11 | 11 → 12 | 39.61 → 40.23 | 0 → 0 | 1 → 0 |
| offline | 4 | 504 → 501.5 | 536.5 → 541.5 | 7.5 → 7.5 | 8 → 8 | 37.135 → 41.035 | 0 → 0 | 1 → 3 |
| no-head | 2 | 1953 → 1953.5 | 2000.5 → 2007 | 8 → 7.5 | 9 → 8 | 46.8 → 38.67 | 0 → 0 | 2 → 0 |
| all | 14 | 630 → 620.5 | 695 → 677.5 | 9 → 8 | 11 → 12 | 46.8 → 41.035 | 0 → 0 | 6 → 3 |

The earlier seven stalls and 66 ms maximum came from a different run with a 33.3 ms callback interval. Comparing that against a 60 Hz run would confound browser cadence and code changes.

## Reopening offline

[Sequential offline reopens](2026-12-30-flow-reopens.csv) required each new page to restore the last page’s moved position, retain the 1,000-card account, have a controlling worker and move again.

| Reopens per build | World | Movement | Touch | Worst callback | Gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- |
| 10 | 516.5 → 509.5 | 552 → 549.5 | 8 → 7.5 | 38 → 42 | 0 → 0 | 1 → 2 |

## Repeated inputs

[Individual press timings](2026-12-30-flow-inputs.csv) include the first input and all direction reversals. The motion probe records whole milliseconds. Differences below one millisecond in group means should be treated as provisional.

| Device | Presses per build | Position | Draw median | Draw mean | Draw p95 | Draw max |
| --- | --- | --- | --- | --- | --- | --- |
| keyboard | 52 | 2 → 3 | 5 → 6 | 5.62 → 5.58 | 8 → 7 | 8 → 7 |
| mobile | 26 | 2 → 2 | 5 → 5 | 5.08 → 5.15 | 8 → 8 | 9 → 8 |
| desktop | 26 | 2 → 2 | 5 → 5 | 5.38 → 5.0 | 7 → 8 | 8 → 8 |

## Gathering and recovery

[Field action timings](2026-12-30-flow-field.csv) use port 3272 for baseline and 3271 for candidate. The full tap timer begins before automation checks that the target is stable. The additional press timer begins on actual pointer delivery. Both end when the satchel reflects the new item. The motion test runs through the action and recovery, then verifies credit and bond after reopening.

| Action | Per build | Press to credit | Full tap | Movement input | Worst draw gap | Draw gaps >50 ms | Estimated misses |
| --- | --- | --- | --- | --- | --- | --- | --- |
| timber | 3 | 49 → 53 | 100 → 97 | 9 → 8 | 26 → 33 | 0 → 0 | 0 → 0 |
| stone | 3 | 32 → 37 | 90 → 93 | 7 → 7 | 32 → 34 | 0 → 0 | 0 → 0 |
| hay | 3 | 30 → 22 | 75 → 83 | 6 → 6 | 37 → 33 | 0 → 0 | 0 → 0 |
| all gathers | 9 | 32 → 35 | 90 → 86 | 7 → 7 | 37 → 34 | 0 → 0 | 0 → 0 |
| bond | 9 | — | — | 5 → 5 | 27 → 26 | 0 → 0 | 0 → 0 |

## What remains

Across the 14 primary pairs, estimated missed intervals fell from six to three. The three baseline misses after controls appeared fell to zero. All three candidate misses were on offline launch. The separate ten-reopen series had one estimated miss on the baseline and two on the candidate. Each of those five candidate intervals began 42–64 ms after navigation, before the first identity progress milestone and before the canvas. The measured callback gaps at those intervals were 12–24 ms. Browser timestamps and JavaScript delivery gaps are separate measurements. The largest offline gap in the stress series rose from 38 to 42 ms, even as the worst gap after canvas creation fell from 38 to 30 ms. A separate diagnostic on the baseline showed a roughly 26 ms synchronous IndexedDB result read. These observations do not establish that read as the cause of the earlier misses.

Cold first input rose 10 → 11 ms. Repeated keyboard median rose 5 → 6 ms and its worst case improved 8 → 7 ms. Touch median stayed 5 ms. Small sample counts and integer timings limit interpretation. These results do not support a claim of zero latency or uniformly faster input.

## Update test

The former controller could auto-apply within five seconds of opening the home page. The test observed one unrequested navigation on an untouched baseline launch and zero on the candidate. With a waiting update, the candidate showed **Apply update** in the existing position, including offline. It kept playing until tapped, dispatched the existing checkpoint and presentation events once, navigated once, and cleared the offer. The original coordinates and 1,000-card inventory survived. The browser can still activate a prepared worker normally after all old windows close.

| Update scenario | Tap to navigation response | Tap to controls | First input |
| --- | --- | --- | --- |
| Online | 1,084 → 1,093 | 1,559 → 1,564 | 8 → 8 |
| Candidate after untouched launch, offline | 1,115 | 1,587 | 8 |

One tap per scenario. This verifies consent and continuity. No measurable update speedup was established. The test used two worker generations of each local production build, without pushing a release. Context-wide request interception in an initial diagnostic repeatedly restarted the same worker. The recorded comparison blocked external hosts and API requests without intercepting the worker.

## Fidelity

The candidate removes persistent foot rings from the creature rig, walking party, opponent, trainers, visiting players and selected wildlife. It keeps the natural models, shadows, animal picking, sound and contact, body animation, capture and special action feedback. The scene has fewer decorative triangles. Movement, physics, resolution settings, weather, shader quality, inventory checks and Kai progression are unchanged.

The same ordered projection of 60,000 terrain samples, 1,731 animals with poses and 11,295 plants matched across builds. A trial noise cache cost more CPU and was discarded. Sampling now skips unneeded region and traversal calculations for obstacles and wildlife. Route and landmark rejection retains exact checks near boundaries. Unchanged movement controls and satchel icons reuse their React renders.

## Test conditions

Chrome 159.0.8154.113 on macOS with GPU enabled. The test used fresh isolated profiles with Chrome Energy Saver disabled only for these runs. Power settings for the Mac and user browser were unchanged. Mobile emulation used a 390 × 844 viewport at 2×, desktop 1366 × 768 at 1×. The reference and candidate ran on separate loopback origins. Paired launches alternated order. External services were unavailable. No-head trials held the Kai head request pending under simulated cellular conditions. This is a local qualification, without CI, deployment or live verification.

The benchmark entry points are `scripts/benchmark-first-movement.cjs` with `--compare --fixed-hold`, its `--repeat-offline` and `--no-head --cellular` variants, `scripts/benchmark-motion-browser.cjs` with and without `--keyboard`, `scripts/benchmark-field-actions.cjs --compare` and `scripts/benchmark-pwa-consent.cjs --compare`.

## Local checks and limits

The final local release check reported 5,952 passes, three skips and no failures. The skipped tests cover offline SDK journal sealing and re-share, keepsake media and v127 offline sealing. The build reported circular chunk warnings. The local doctor reported that live API, checkout and webhook configuration still require an environment. No CI or deployment was started.

The two-thumb chain, steering, release, stance and guided-hand cancellation checks passed. All 262,144 plant texture bytes matched in the three upload paths. With a simulated permanently pending GPU completion flag the scene recovered, drew 155,557 triangles and accepted movement in 9 ms. All 36 field observations had zero estimated misses, zero long tasks and zero draw gaps above 50 ms. Median press to satchel credit rose from 32 to 35 ms overall, even though the full automation window shortened. Median movement during collection held at 7 ms and the worst movement sample improved from 14 to 9 ms. These are separate from persistence and server settlement.

The Mac was discharging on AC and reached 4% by the end of testing. The measured browser callback interval was 16.7 ms in blank-page checks before and after testing and near 16.67 ms in every recorded launch, movement and field sample. The remaining startup misses and slower input cases are open. No further power-intensive profiling was run at this charge.

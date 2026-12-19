# Loading through the first step

## Current comparison with early GPU linking

The game reached the first movement redraw sooner in all four scenarios. The requested startup budgets remain unmet. The [72 individual launches](first-movement-three-builds.csv) use local production builds of the original game (639facf0), the previous version (45dd2230) and the candidate in this commit. Each scenario ran six times per build in Chrome 159.0.8154.110 on the same Mac with a 390 × 844 mobile viewport, DPR 2 and touch emulation. The six rounds cover all six build orders. System load varied, so use figures from this comparison together. Earlier batches below ran under different conditions.

| Median navigation to movement redraw, ms | Original | Previous | Candidate | Saved vs previous | Goal |
| --- | ---: | ---: | ---: | ---: | ---: |
| Empty profile, public Kai read | 937.5 | 901 | 830.5 | 70.5 | <650 |
| First game open, test receipt | 1,082 | 955.5 | 877.5 | 78 | <650 |
| Cold shell, 1,000 cards | 1,086.5 | 1,044.5 | 952.5 | 92 | <650 |
| Offline reopen, 1,000 cards | 766.5 | 688 | 677 | 11 | <400 |

| Median touch to movement redraw, ms | Original | Previous | Candidate |
| --- | ---: | ---: | ---: |
| Empty profile, public Kai read | 74 | 11 | 13.5 |
| First game open, test receipt | 73 | 12 | 15.5 |
| Cold shell, 1,000 cards | 38 | 14.5 | 14 |
| Offline reopen, 1,000 cards | 12 | 12.5 | 9.5 |

Only three of 24 candidate touches beat 10 ms. The slowest touch took 137 → 22 → 17 ms. Median first-visit touch response regressed against the previous version. The separate 1,000-card import took 1,288.5 → 1,302 → 1,318.5 ms. The fixture has 1,000 distinct encounters, mostly the same form. The cold and offline tests followed a successful import through Profile. All vault runs verified the on-screen count, and all offline runs resumed the previous tab's final coordinates. The visitor runs required an HTTP 200 from the public time endpoint. The other runs used a signed fixture with API reads unavailable.

| Frame measurements across 24 launches | Original | Previous | Candidate |
| --- | ---: | ---: | ---: |
| Intervals over 50 ms before movement | 88 | 73 | 54 |
| Intervals over 100 ms | 44 | 0 | 0 |
| Worst interval in ms | 282 | 67 | 65 |
| Total excess above 50 ms in ms | 5,287 | 407 | 283 |
| Intervals over 50 ms starting in the first playable second | 3 | 0 | 0 |

The 54 remaining slow intervals include 19 on empty profiles, 18 on first game opens, 15 on cold Vault opens and two offline. The previous build had one offline. No trial was discarded. A busy machine and the delay before Playwright dispatches touch affect the wall-clock measurements. The benchmark records controls, input, continuous movement projection, the next WebGL submission and rounded coordinates separately. It does not measure hardware display latency.

### Where time changed

The renderer starts linking common outdoor shaders in short tasks during scene assembly using the existing material factories and ordinary Three.js program matching. It makes no early draw. Unused program references are released before polling the live scene. The game still waits for the complete scene draw. No changes were made to the Vault reader, verification or movement simulation in this pass.

Cold median time from canvas creation to the first shader link fell from 198 to 59 ms. Canvas to first draw fell from 378 to 289.5 ms. Offline canvas to draw fell from 287.5 to 235 ms. Earlier startup stages varied and offset some of that benefit. The cold Vault still submitted 102 draws, 147,974 triangles, 23 texture allocations and 50 program links at 487 × 1055. The cold script sample increased by 3,342 decoded bytes. The cold heap sample rose from 88.5 to 91.5 MB and the offline sample rose from 84 to 99.5 MB. These are individual heap snapshots, not retained memory measurements.

### Reproduction and checks

Use the commands under Reproduce below, with the original production build on port 3272 and the previous production build on 3273. The visitor command allows the public signed Kai observation. The comparison script prints budgets and saves raw samples locally.

```sh
node scripts/benchmark-first-movement.cjs race 6 --three
node scripts/benchmark-first-movement.cjs racevisitor 6 --three --visitor
```

The CSV uses new for the signed fixture and visitor for empty storage. The other columns follow the definitions below, with playableOver50 counting intervals above 50 ms in the first playable second. Build labels identify the running code. All medians are computed from individual runs before rounding.

In a separate three-round diagnostic with Chrome blocking external URLs and API reads directly, median movement times were 774, 883 and 594 ms for the signed fixture, cold Vault and offline Vault. System load also changed. These figures cannot isolate routing overhead. A desktop check during the suite had two first-open intervals over 100 ms. A repeat after the suite showed 896, 842 and 592 ms to movement with a 49 ms first touch and a worst interval of 64 ms. The mobile comparison excludes desktop checks.

The production build, typecheck, lint, Receiz architecture lock, integration and conformance checks, and secret scan passed. The clean suite rerun passed 5,518 tests with one device sealing test skipped. The first run exposed a missing factory in the isolated meadow test harness and a voice cache failure under load. The harness now uses the extracted factory. The unchanged voice test passed separately and in the full rerun. The local doctor reports missing live API, checkout and webhook configuration. No hosted game deployment, physical device or live game qualification is implied.

## Historical paired production runs through 45dd2230

Startup stalls got shorter. The time from navigation to movement improved in only one of four scenarios. The earlier improvements across all three fixture cases were specific to the first commit. These historical measurements describe the build before early GPU linking.

| Scenario | Controls in ms | Touch to redraw in ms | Navigation to redraw in ms | Change | Navigation to rounded movement in ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| First Wildz open, signed time fixture | 697.5 → 702.5 | 13 → 11 | 792.5 → 761.5 | 31 ms faster | 859 → 852 |
| Cold shell, 1,000 held cards | 772.5 → 813.5 | 14 → 12.5 | 835.5 → 865.5 | 30 ms slower | 889.5 → 909.5 |
| Offline reopen, 1,000 held cards | 556.5 → 567.5 | 7 → 8 | 611 → 624.5 | 13.5 ms slower | 663.5 → 675.5 |
| Empty browser, public Kai read | 738 → 842 | 13 → 14 | 802 → 901 | 99 ms slower | 891 → 989 |

Times are medians for each column independently. Driver delay varied between builds. The improvement in the first row includes a shorter wait for automated touch delivery. All six public reads returned HTTP 200. The empty-browser runs took 1,381, 802 and 801 ms originally and 986, 901 and 837 ms after the change. This small sample includes a slower first network response on the original build.

| Scenario | Gaps over 50 ms | Over 100 ms | Worst gap in ms | Total time above 50 ms in ms |
| --- | ---: | ---: | ---: | ---: |
| First Wildz open, signed time fixture | 25 → 14 | 13 → 0 | 165 → 65 | 1,401 → 111 |
| Cold shell | 20 → 6 | 12 → 0 | 170 → 60 | 1,132 → 18 |
| Offline reopen | 14 → 0 | 5 → 0 | 119 → 44 | 368 → 0 |
| Empty browser, public Kai read | 13 → 14 | 7 → 0 | 212 → 71 | 903 → 114 |

Across the 18 fixture launches per build, excess time above 50 ms fell from 2,901 to 129 ms (95.6%). None of the 21 updated mobile runs had an interval above 50 ms starting in the first second after controls appeared. In separate checks, the first desktop touch took 52 ms and a short mobile tap took 53 ms to redraw. Both had a changed minimap projection within 6 ms. Audio was running on the default output after the short taps. The desktop Vault runs took 13 and 9 ms from input to redraw.

The cold Vault spent 125 → 120 ms on owner state. The delay appeared during scene assembly. The median canvas timestamp rose by 3.5 ms, but shader linking started 43.5 ms later. The initial scene still submitted 102 draws, 147,974 triangles and 23 texture allocations. Cold heap samples fell from 91.5 to 85.5 MB, while offline heap rose from 86 to 94 MB. The separate file import took 1,100 → 1,113 ms. In a diagnostic run that mounted the scene synchronously, four intervals over 100 ms returned across six openings. The follow-up keeps concurrent mounting to limit those stalls.

The [paired measurements](first-movement-paired.csv) compare 639facf0 and the updated game. Each pair ran on the same machine in the same Chrome process with independent profiles. The builds alternated which one ran first. The first six pairs used a signed test receipt and unavailable API reads. Three more pairs started with completely empty storage and allowed only the public signed Kai head request alongside local assets. Network timing varies. These tests do not measure hosted game delivery.

## Separate runs during development

Local production Chrome 159.0.8154.110, seven runs per row per build. The following tables show baseline → first commit (5bf823f2) medians in milliseconds and interval counts. The [63 measurements](first-movement.csv) include these two builds and the follow-up build.

| Scenario | Controls visible | Touch to movement redraw | Navigation to movement redraw | Saved | Navigation to rounded position change |
| --- | ---: | ---: | ---: | ---: | ---: |
| First Wildz opening with signed Kai fixture | 695 → 671 | 61 → 13 | 813 → 732 | 81 | 854 → 817 |
| Cold shell with 1,000 held cards | 764 → 712 | 12 → 12 | 824 → 775 | 49 | 866 → 830 |
| Offline reopen with 1,000 held cards | 560 → 545 | 8 → 7 | 635 → 604 | 31 | 672 → 650 |

Cold owner-state work took 125 → 117 ms, and offline owner-state work took 120 → 120 ms. Cold first draw started at 736 → 684 ms. Both cold builds submitted 102 draw calls, 147,494 triangles and 23 texture allocations before the controls appeared. The mobile drawing buffer remained 487 × 1055. Fresh local identity readiness took longer, 272 → 303 ms, and the cold Vault heap sample rose from 92 to 99 MB.

| Scenario | Gaps over 50 ms | Gaps over 100 ms | Worst gap in ms | Median long-task blocking time in ms |
| --- | ---: | ---: | ---: | ---: |
| First opening | 28 → 32 | 15 → 8 | 180 → 146 | 199 → 131 |
| Cold shell | 23 → 29 | 14 → 7 | 162 → 127 | 172 → 108 |
| Offline reopen | 15 → 8 | 6 → 5 | 109 → 109 | 47 → 45 |

Splitting startup work left more intervals just above 50 ms. Across all 21 openings per build, the count over 50 ms increased from 66 to 69. The sum of time above 50 ms per such interval fell from 3,363 to 2,395 ms. Initial scene assembly is still expensive. Across the 14 updated Vault runs there were no gaps over 50 ms starting in the first second after controls appeared. One updated new-player run had a 66 ms gap in that window.

In a separate clean profile with no stored receipt, the public Kai read returned HTTP 200. Controls appeared at 665 ms, touch arrived at 805 ms, and the first movement redraw occurred at 1,058 ms. That 253 ms response illustrates the remaining first-visit risk. The game still requires a verified coordinate to move. This one run has no matched baseline. A separate 1366 × 768 desktop smoke test passed all three scenarios. Quick touch tests showed a running audio clock on the default output in each scenario. Physical speaker output was not measured.

The later follow-up run on its own took 874, 920 and 623 ms to reach movement in the same three scenarios. The first two regressed against the earlier baseline. The worst interval fell to 74 ms, with 34 intervals over 50 ms, zero over 100 ms and 155 ms of combined excess over 50 ms. These separate batches varied enough to warrant the alternating comparison above.

## What changed

- The game entry starts SDK Kai preparation and preconnects to the existing service. It continues local startup without waiting on the network. The shell, renderer and campaign execute in separate tasks from the same offline bundle.
- React can yield while mounting the initial scene. Shader submission works in small batches targeting four milliseconds, checking the live visible scene between batches. The next batch can start without waiting a display interval. The full draw still determines when the controls appear.
- The 1,000-card expedition restore still checks all trips. Absent records release their protection immediately. They skip a React revision when no scheduled care or queued travel growth needs one. This avoids up to a thousand state updates for an empty trip history.

- A test fixture requested the whole Receiz SDK namespace. Using its named identity constructor lets the production build remove unused exports. Next's first-load JavaScript estimate for / fell from 2.29 MB to 2.16 MB.
- The shell starts the existing local bootstrap and evaluates the bundled campaign in a separate browser task while IndexedDB opens. The inventory reader still pins each complete card, hashes the same bytes in order and checks the authenticated local head. The change avoids a second freeze check and repeated hex formatting. A mismatch still invokes full admission.
- A ready shader probe can now use the same animation frame for the first draw through the existing Fiber root. Suspended, unsupported and lost contexts keep their normal paths. The original after-render callback controls visibility.
- A trace showed React calculating movement and then withholding the commit while the optional Crew and Journey styles loaded. Those styles and the welcome styles now travel with the shell. Their components still load separately.
- On Chrome a cold native audio constructor took 211 ms in one CPU profile. Browsers supporting asynchronous output selection now open the default output separately from graph creation. Unlock still resumes the context within the gesture and waits for the output. Other browsers get a quiet interval for automatic preparation. A real gesture can still incur native startup costs.

## Measurement

The separate runs used seven isolated Chrome profiles per build on the same Mac, mobile touch emulation at 390 × 844, DPR 2, and localhost. Each profile ran three consecutive scenarios.

1. Open / with no Wildz data, move using the trackpad, then import the disposable signed 1,000-card PNG in Profile. The fixture uses distinct encounters, mostly the same form. Confirm the imported handle.
2. Close the tab and remove only the disposable worker and shell cache. Playwright routing disables the HTTP cache. Open / again with the held Vault, verify the count and move.
3. Close the tab, disable networking and reopen the installed shell. Verify all 1,000 cards are counted, the starting coordinates match the previous tab's final coordinates and another move succeeds.

The trials with the signed fixture supply the repository's signed counterless Kai test receipt so they can measure traversal with external reads unavailable. They exclude browser process startup, downloading a first Kai receipt and the separate manual file selection and import. They measure desktop Chrome under mobile emulation. Physical iPhone timing and live delivery remain unmeasured.

The first movement metric starts at navigation and ends at the first WebGL draw call after the minimap projects a changed position. A second check confirms the rounded HUD coordinates change. The end-to-end time includes Playwright's delay in sending input once the controls appear. Touch response starts at the trusted pointer event. These are browser observations, not a display scanout measurement.

## Reproduce

Run the following with the project's dependencies, Chrome and Playwright available. Set NODE_PATH to the directory containing the Playwright package if it is installed separately.

```sh
pnpm test
node scripts/prepare-gameplay-soak.mjs --startup
pnpm build
pnpm start -p 3271 -H 127.0.0.1
# In another terminal
node scripts/benchmark-first-movement.cjs mobile 7
node scripts/benchmark-first-movement.cjs desktop 1
# With a separate production preview of 639facf0 listening on port 3272
node scripts/benchmark-first-movement.cjs paired 6 --compare
```

The comparison option alternates the two local previews with the fixture. The separate visitor check used a local probe without the fixture and allowed GET requests to https://receiz.com/api/kai/head. The runner writes local screenshots and raw timings under output/playwright/first-move. It uses the same scenario as the instrumented comparison with additional assertions. The comparison CSV records each trial. Times are milliseconds except for heap in decimal MB and decoded scripts in bytes. Identity, canvas, link, draw, world, redraw and rounded are navigation timestamps. Owner spans the identity and owner state progress markers. Driver spans controls to touch. Projection and response start at touch. Gaps counts animation callback intervals over 50 ms starting before the movement redraw. After and p95 use the first second from the controls appearing. BlockMs sums the portion above 50 ms of each long task starting before movement redraw. Graphics counters cover WebGL calls before the controls appear, including extra passes. VAOs are vertex array objects. In the paired CSV, over100 counts intervals above 100 ms and excess sums the portion beyond 50 ms of every interval longer than 50 ms. ImportMs measures selecting the prepared file through the imported handle appearing. KaiStart and kaiEnd mark the public observation request in the separate visitor trials.

## Previous local checks

The production build, typecheck, changed-file lint, secret scan, Receiz architecture lock, integration check and conformance passed. The test suite passed 5,516 tests, including ordered cards, history and media on offline PNG reopen. The separate offline device sealing test skipped because WILDZ_TEST_SEAL_DIRECTORY was unset. The build emitted existing circular chunk and dependency warnings.

The Three.js debug profiler references read were `references/debug-profile-checklists.md` and the scene-debugging, performance-profile and mobile-input checklists under `references/checklists/`. The QA release references read were `references/qa-release-checklists.md` and the visual-verification, playtest-qa and release checklists under `references/checklists/`. Checks covered the opening loop, first touch, release, console, nonblank canvas, screenshots, script size and graphics counters. No reference read failed. This is a local startup qualification only.

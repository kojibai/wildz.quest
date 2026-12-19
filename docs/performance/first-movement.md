# Loading through the first step

## Results

Local production Chrome 159.0.8154.110, seven runs per row per build. Values show baseline → updated medians in milliseconds. The [42 measurements](first-movement.csv) include the individual runs.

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

## What changed

- A test fixture requested the whole Receiz SDK namespace. Using its named identity constructor lets the production build remove unused exports. Next's first-load JavaScript estimate for / fell from 2.29 MB to 2.16 MB.
- The shell starts the existing local bootstrap and evaluates the bundled campaign in a separate browser task while IndexedDB opens. The inventory reader still pins each complete card, hashes the same bytes in order and checks the authenticated local head. The change avoids a second freeze check and repeated hex formatting. A mismatch still invokes full admission.
- A ready shader probe can now use the same animation frame for the first draw through the existing Fiber root. Suspended, unsupported and lost contexts keep their normal paths. The original after-render callback controls visibility.
- A trace showed React calculating movement and then withholding the commit while the optional Crew and Journey styles loaded. Those styles and the welcome styles now travel with the shell. Their components still load separately.
- On Chrome a cold native audio constructor took 211 ms in one CPU profile. Browsers supporting asynchronous output selection now open the default output separately from graph creation. Unlock still resumes the context within the gesture and waits for the output. Other browsers get a quiet interval for automatic preparation. A real gesture can still incur native startup costs.

## Measurement

Compare a production build of 639facf0 with the updated build on the same Mac. Each used seven isolated Chrome profiles, mobile touch emulation at 390 × 844, DPR 2, and localhost. Each profile ran three consecutive scenarios.

1. Open / with no Wildz data, move using the trackpad, then import the disposable signed 1,000-card PNG in Profile. The fixture uses distinct encounters, mostly the same form. Confirm the imported handle.
2. Close the tab and remove only the disposable worker and shell cache. Playwright routing disables the HTTP cache. Open / again with the held Vault, verify the count and move.
3. Close the tab, disable networking and reopen the installed shell. Verify all 1,000 cards are counted, the starting coordinates match the previous tab's final coordinates and another move succeeds.

The timed trials supply the repository's signed counterless Kai test receipt so they can measure traversal with external reads unavailable. They exclude browser process startup, downloading a first Kai receipt and the separate manual file selection and import. They measure desktop Chrome under mobile emulation. Physical iPhone timing and live delivery remain unmeasured.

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
```

The runner writes local screenshots and raw timings under output/playwright/first-move. It uses the same scenario as the instrumented comparison with additional assertions. The comparison CSV records each trial. Times are milliseconds except for heap in decimal MB and decoded scripts in bytes. Identity, canvas, link, draw, world, redraw and rounded are navigation timestamps. Owner spans the identity and owner state progress markers. Driver spans controls to touch. Projection and response start at touch. Gaps counts animation callback intervals over 50 ms starting before the movement redraw. After and p95 use the first second from the controls appearing. BlockMs sums the portion above 50 ms of each long task starting before movement redraw. Graphics counters cover WebGL calls before the controls appear, including extra passes. VAOs are vertex array objects.

## Local checks

The production build, typecheck, changed-file lint, secret scan, Receiz architecture lock, integration check and conformance passed. The test suite passed 5,514 tests, including ordered cards, history and media on offline PNG reopen. The separate offline device sealing test skipped because WILDZ_TEST_SEAL_DIRECTORY was unset. The build emitted existing circular chunk and dependency warnings.

The Three.js debug profiler references read were `references/debug-profile-checklists.md` and the scene-debugging, performance-profile and mobile-input checklists under `references/checklists/`. The QA release references read were `references/qa-release-checklists.md` and the visual-verification, playtest-qa and release checklists under `references/checklists/`. Checks covered the opening loop, first touch, release, console, nonblank canvas, screenshots, script size and graphics counters. No reference read failed. This is a local startup qualification only.

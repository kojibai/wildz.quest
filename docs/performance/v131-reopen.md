# Reopening and travel with Receiz v131

A held SDK reading can drive the existing game immediately. The game entry opens the local database and only starts SDK preparation if the execution reader is unavailable. The campaign samples the visible display clock once and subscribes for recovery. Direct Market entry still prepares its own SDK reader.

The save, the SDK execution reader and its elapsed interval have separate lifetimes. A cold process can have the complete Vault and a verified predecessor without a continuous interval. The v131 SDK owns receipt validation and any independent refresh. Wildz never uses a service worker, wall clock or saved body coordinate to authorize time. Local owner restoration still uses the existing inventory, custody, history, media and checkpoint readers. Remote-only identity reconciliation is unchanged.

When the SDK has no usable reading, physical travel keeps the existing collision, capability and effort checks. The game records no invented time, travel growth or recovery for those steps and does not replay them. Clock-dependent actions still require their normal authority. Tests cover movement while disconnected, a later reading, rejection of a regression and an admitted cave exit.

## Local measurements

The [18 launches](v131-reopen.csv) compare 620d98ce and the updated worktree in Chrome 159.0.8154.113 on localhost. Each build ran three times per scenario at 390 × 844 with touch and a device scale factor of two. Build order alternated. Medians include the browser driver delay before the first touch. Machine load varied substantially, especially on the first pair.

| Scenario | Navigation to first movement redraw, ms | Touch to redraw, ms |
| --- | ---: | ---: |
| New game with a signed fixture | 898 → 838 | 15 → 16 |
| Cold app shell with 1,000 cards | 1,036 → 887 | 17 → 13 |
| Offline reopen with 1,000 cards | 710 → 603 | 12 → 9 |

The app kept the 1,000 cards and the last position across the offline reopen. Every populated run went from 1,000 individual expedition reads to one owner key range and zero individual reads for this roster without trips. A matching trip still goes through the exact head reader. Truncation, an unsupported range or a failed query falls back to the windowed reads.

The fastest and slowest updated new-game redraws took 795 and 1,637 ms. The previous 650 ms cold and 400 ms offline targets remain unmet. The input sample measures the first WebGL draw after the minimap's fractional terrain crop changes. The script independently checks movement through the accessible coordinate and tests offline position continuity. It cannot measure the physical display or a particular phone.

The CSV reports navigation times for world controls and redraw, touch-relative times for position and redraw, the identity-to-owner stage and canvas-to-draw duration in milliseconds. The remaining fields count initial links, expedition requests and frame intervals over 50 ms in the first playable second. The signed test receipt is counterless. It exercises SDK resumption without an available remote response. A separate empty profile moved with the head request left unanswered.

## Cave and underwater checks

Three enter/leave cycles on the cave save linked three programs per exit on the original build and zero per exit on the updated build. Exit buffer creations fell from 47 to 31 per trip. The six-second joystick sample after the last exit recorded 362 frame intervals, a 17 ms 95th percentile and an 18 ms maximum. These observations cover one route. The app still builds new geometry when needed.

The underwater caption cleared the camera and top instruments in the tested 320 × 568, 390 × 844, 844 × 390 and 1024 × 768 layouts. Its swimming-only background uses no backdrop blur. Land positioning is unchanged.

## Reproduction

Use the production builds and 1,000-card fixture from [the first movement benchmark](first-movement.md). Serve the updated build on port 3271 and the baseline on 3272.

```sh
node scripts/benchmark-first-movement.cjs paired131 3 --compare
node scripts/benchmark-first-movement.cjs nohead 1 --no-head
```

The first command blocks external and API reads. The second leaves the head request pending and supplies no receipt. The cave and swim checks used disposable profiles, the cave and bubbles gameplay fixtures, blocked service workers, unavailable external reads and the in-game Vault import. The local results do not establish device, CI or deployment status.

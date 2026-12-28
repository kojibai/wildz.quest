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

## Follow-up on first movement

The first pass measured 887 ms cold and 603 ms offline. Both clocks started at navigation and included the time for Chrome automation to dispatch the first touch. The values are medians from a specific sample. The comparison below reran that commit alongside the follow-up on the same machine.

The client was waiting for a ResizeObserver notification even with zero debounce. Fiber then set the canvas size at 1×, changed the pixel ratio (which resizes again in Three), and set the final size a second time. The patched browser renderer measures the mounted world or atlas on its first layout and publishes the initial dimensions and pixel ratio together. It still observes subsequent changes. A zero-sized mount waits for valid bounds. The normal scene, shadows, completion checks and first full draw still precede the controls.

The inventory reader now reuses the text encoder and tracks shallow object ancestry without per-node hash table insertions and deletions. At depth 32 it carries the complete path into a weak set. It still checks every own descriptor, pins descendants, compares every ordered card to the device-authenticated memory, and falls back to the existing verifier on a miss. Nothing was queued for the first playable frames.

Two experiments were discarded. Combining script chunks saved no decoded bytes, and starting a detached renderer before the UI caused resizes to compete with shader linking.

### Local results against c53338e5

The [36 launches](v131-first-buffer.csv) used six alternating pairs per scenario, Chrome 159.0.8154.113, the same mobile viewport and the same signed fixture and offline method as above. All values are medians in milliseconds. The range of populated redraws on the new build was 780–904 cold and 574–632 offline. This sample does not demonstrate an absolute improvement over the earlier 603 ms offline result or meet the 650/400 ms targets.

| Scenario | Controls ready | First movement redraw | Touch to redraw |
| --- | ---: | ---: | ---: |
| New game | 786 → 715 | 843.5 → 788.5 | 12 → 11 |
| Cold, 1,000 cards | 820 → 794.5 | 876.5 → 854.5 | 11.5 → 14 |
| Offline, 1,000 cards | 592 → 555.5 | 644.5 → 616 | 9.5 → 10 |

The cold and offline runs reached local identity at 295 and 134 ms. Owner restoration took another 120 and 121 ms. The checkpoint and first UI commit took 93 and 64 ms. The observed canvas insertion to first draw fell from 300 to 255 ms cold and from 263 to 217 ms offline. The test driver took 51.5 and 45.5 ms to dispatch the first touch after the controls appeared. Medians for individual intervals do not sum to the median total. The canvas timestamp comes from a DOM mutation observer, so the synchronous context request can now precede the observer by several milliseconds. The earlier layout moves some cost into the initial commit.

Every measured launch used one context. The width and height writes fell from three pairs to one, at the same final 487 × 1055 pixels. The populated cold runs retained 53 links, 102 draws and 139,746 triangles. The production game route still has about 7.67 MB of decoded JavaScript. The new build used 67 initial scripts versus 66 previously. No assets or work were deferred to gameplay.

Both builds recorded zero intervals above 50 ms in the first playable second of the paired runs. The pooled 95th percentile was 18 ms for both, and the maximum was 48 → 34 ms. Before the movement redraw, intervals above 50 ms rose from 20 to 23 across all 18 launches per build. All occurred on online starts. The longest rose from 63 to 66 ms. The cold touch median also rose 2.5 ms, with the position responding in 6.5 → 6 ms. These small samples leave uncertainty about input latency.

The CSV uses navigation-relative times for identity, canvas observation, context acquisition, first link, first draw, controls and movement redraw. Owner, checkpoint, canvasToDraw and touch are durations. The last three fields are the 95th percentile, maximum and count over 50 ms for intervals starting in the first playable second.

Three cave exits linked no new programs. The following six-second walk recorded 363 intervals, a 17 ms 95th percentile and an 18 ms maximum. The world and atlas matched their containers after rotating to 844 × 390 and returning to portrait. Travel also resumed after a forced WebGL context loss and restoration.

With no receipt and an unanswered Kai head request, a separate cold launch had a 61 ms interval after controls appeared and before the driver touched them. Five more alternating pairs reached movement in 893 → 842 ms at the median. One baseline launch had a 56 ms interval in the first playable second. The five follow-up launches had a maximum of 26 ms there. The isolated gap remains unexplained. All of these runs moved without a response.

To repeat with the ports and fixture above, use the patched lockfile for the candidate and the original lockfile for c53338e5.

```sh
node scripts/benchmark-first-movement.cjs sized 6 --compare
node scripts/benchmark-first-movement.cjs sizednohead 1 --no-head
node scripts/benchmark-first-movement.cjs recoverysized 5 --no-head --compare
```

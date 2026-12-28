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

## Movement, companion voices and music after 0c6aa633

The candidate replaces eleven scans of each shader with one pass across the same light tokens. The scenery update uses the same deferred center for terrain and plants. It no longer runs the actor and camera components a second time when that center catches up. Each adjacent edge crossing reuses 20 of 25 tiles. Construction, harvested sources, terrain, and actual collision sweeps still use their live inputs.

### Walking with and without audio

A fresh Chrome touch profile opened the production game, released the pad to unlock sound and held the next movement for four seconds. Only local resources were available. A separate route handler returned 503 for audio and model files, left them unanswered, or blocked the tempo worker. This test measures movement through the second touch and frame intervals from controls appearing to the end of the walk. Each row is one run per build.

| Audio case | Touch to draw, ms | Updated frame p95 / max, ms | Updated intervals over 50 ms |
| --- | ---: | ---: | ---: |
| Local recordings | 19 → 21 | 17 / 23 | 0 |
| HTTP 503 | 18 → 21 | 17 / 23 | 0 |
| Requests unanswered | 17 → 24 | 17 / 26 | 0 |
| Tempo worker blocked on candidate | 19 → 18 | 18 / 22 | 0 |

When files failed, requests for the two music tracks and forest ambience fell from 28 + 65 + 93 to 1 + 1 + 2. The runtime shares an outstanding program load and waits four seconds before another scene can retry a failed online asset. There is no retry timer. Voice playback started with the normal tempo worker and with the worker blocked. The fallback retains the same sample processing in cooperative windows. A timeout or failed audio file still means a particular spoken line can be silent. These measurements do not identify the cause of a particular device incident.

### Catch and reopen

The large fixture from `scripts/prepare-capture-recovery.mjs` starts with a saved capsule and 1,001 cards. A clean reload with the signed test receipt and unavailable external reads isolated reward processing from the previous profile's WebGL teardown. Both builds displayed one reward, reached 1,002 cards and retained the count and dismissal after another reload. Touch to redraw after dismissal was 16 ms on both. Over six seconds of held movement the updated build recorded 391 frame intervals, p95 of 17 ms and maximum of 24 ms. No long task was observed after dismissal. This covers a restored capsule, not a full battle or every roster.

A separate profile switch during import produced a 450 ms interval on the baseline. The CPU trace included forced WebGL context loss from the previous profile. The clean reload numbers exclude that switch. An import without a usable Kai receipt and with the head unavailable did not reach reward presentation. Traversal and capture admission are separate checks. The changes do not issue an unverified reward.

### Traversal and graphics

On a synthetic 12% incline, the old companion lookahead put the companion directly behind the player. It compared the rock footprint several strides uphill with the present shoulder height. The revised preview uses the local ground and keeps the same limit on the slope. Companions in formation no longer count as fixed obstacles several steps ahead. Actual landings still test every swept body. The fix changes no movement speed or saved trip.

On the swim fixture the player moved from (4996, 4932) to (4988, 4924). The 202 intervals during movement and stopping measured 17 ms at p95 and 18 ms maximum. The stroke now integrates the existing acceleration and release over each frame. Knees and elbows ease through neutral before taking the next load. The deterministic pose tests compare the same motion at 30, 60 and 120 Hz. The 320 × 568 view showed the complete underwater caption below the top controls.

Three cave exits linked zero programs and had maximum frame gaps of 18, 26 and 19 ms. The following walk recorded 363 intervals, 17 ms at p95 and 18 ms maximum. The world and atlas matched the display bounds after rotation. The player continued moving after a real WebGL context loss and restore. The populated shader traces shared all 93 distinct shader strings in both cold and offline launches. An independent comparison of the old and new Three light substitutions matched for all 2,130 inputs.

### Startup and first touch

The [72 individual launches](v131-movement-audio.csv) use Chrome 159.0.8154.113, the signed counterless receipt and the mobile profile described above. Each build ran 12 times per scenario. The first six pairs alternated starting with 0c6aa633, the next six alternated starting with the candidate. The first batch used `node scripts/benchmark-first-movement.cjs stage4 6 --compare`. The second used the same script with the two pair orders reversed. Both builds ran locally, with external and API reads blocked. Launch times include the browser, local server and automation overhead.

| Scenario | Median controls, ms | Median navigation to movement, ms | Median paired change in movement, ms | Median touch to redraw, ms |
| --- | ---: | ---: | ---: | ---: |
| New game | 755 → 708.5 | 820.5 → 778.5 | −25 | 12 → 12 |
| Cold shell, 1,000 cards | 835 → 788 | 899.5 → 854 | −8 | 12.5 → 14 |
| Offline, 1,000 cards | 571 → 529.5 | 634.5 → 585.5 | −30.5 | 12 → 9.5 |

The paired figure is the median of the 12 differences within each scenario. Cold movement was faster in 7 of 12 pairs. The first batch medians were 822.5 → 838.5 ms and the second 970 → 944 ms. Different launch conditions across the batches make the difference of pooled medians a poor estimate of the gain a particular player will see. The earlier 854.5 and 616 ms measurements came from a different run.

| Candidate stage, independent medians in ms | Cold | Offline |
| --- | ---: | ---: |
| Navigation through local identity, including application scripts | 313.5 | 134.5 |
| Owner state | 125 | 116 |
| Local snapshot through first UI commit | 95.5 | 63 |
| Canvas observation through first WebGL draw | 253 | 209 |
| Controls appearing to automation input | 52 | 43.5 |
| Accepted position observed after touch | 6.5 | 3 |
| Position to WebGL redraw | 6 | 6 |

The CSV's driver column measures the gap from controls to the test touch. Position uses the first fractional movement in the minimap crop. Redraw measures the following WebGL submission, not hardware display time. Separate medians need not sum to total time. The cold touch result remains above 10 ms and 1.5 ms slower than the matched baseline. The traces put the remaining delay on both sides of the position update. There is no evidence of an external Kai wait in these samples. With a missing receipt and the head request held unanswered, two separate new games moved with 34 and 22 ms touch times.

The 24 updated populated launches had zero frame intervals over 50 ms in the first playable second, p95 of 18 ms and a maximum of 30 ms. Each build had one longer interval on a new game, 80 ms before and 52 ms after. That candidate touch took 50 ms, with the position already updated at 6 ms. The cold and offline navigation goals remain unmet. Neither these local runs nor the movement tests establish zero stalls on a physical device.

Local release checks passed with existing circular chunk warnings. The final suite including the two additional swim tests passed 5,889 tests with three skips requiring an enrolled disposable seal directory. CI, deployment and live qualification are separate.

## Gathering and Bond

The action checks below ran after the 72-launch comparison. On the earlier build, the first timber, stone and hay actions each linked a new instanced transparent material. In one timber run a WebGL program status query took 82 ms, and two frame intervals reached 98 and 106 ms. A separate 247 ms gap occurred after movement stopped in a stone profile's Bond check. That gap had no new program link, so its cause remains unconfirmed.

The effect now draws the same 24 octahedra with one indexed mesh using the scene's transparent program. Its color uses the world's tone mapping. No extra program is compiled at startup. The active companion reuses the exact card and vault membership result already held by the campaign. A different work partner still requires its own lookup. Hay retains its hand-gathered source and skips the roster scan. The closest source and destination share a single search. Award feedback reads the prior snapshot directly. Neither saving nor presenting the companion's return owns movement.

Each row is one local Chrome mobile emulation run against a production build. A 1,000-card profile reopened using the signed test receipt. All API and external requests returned 503. The test tapped the action, touched the pad, held it for 960 ms and measured another 2.3 seconds after release. Touch timing starts at the pad event. Frame measurements include the original action tap.

| Action | Touch to redraw (ms) | Frame p95 / max (ms) | Frame intervals | New shader links |
| --- | ---: | ---: | ---: | ---: |
| Timber | 10 | 18 / 32 | 204 | 0 |
| Bond after timber | 15 | 17 / 19 | 205 | 0 |
| Stone | 16 | 17 / 23 | 204 | 0 |
| Bond after stone | 14 | 17 / 22 | 205 | 0 |
| Hay | 13 | 17 / 32 | 204 | 0 |
| Bond after hay | 14 | 17 / 24 | 205 | 0 |

The three profiles each retained one material and one new bond point after a further reload. Bond moved from 69 to 70, 66 to 67 and 69 to 70 respectively. None of the 1,227 measured intervals exceeded 50 ms. There were still frames above 16.7 ms. These measurements do not establish a device-independent frame rate.

To reproduce, run `pnpm test` and `node scripts/prepare-gameplay-soak.mjs --gather`. With the production preview listening on 127.0.0.1 port 3271 and Playwright available to Node, run `node scripts/benchmark-field-actions.cjs`. The production build and targeted lint passed. The updated full suite passed 5,892 tests with the same three native sealing skips.

A separate keyboard run held A through the timber and stone taps. Both produced 24 position changes through release, compared with two before the focus change. After hay and after each Bond, the 960 ms key hold produced 22 position changes. The keyboard still yields to dialogs, text entry and window blur. A CPU sampling run on timber recorded one 33 ms interval around 446 ms after the tap. More than half the samples in that interval showed an idle main thread. The trace does not identify a single blocking JavaScript operation there.

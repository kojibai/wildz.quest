# Gameplay and creature continuity · December 12, 2026

Local work based on `e589f173`. Measurements use generated data with no player account, remote APIs or funds. The server and device checks in the [release checklist](../release/2026-12-12-wildz-readiness.md) remain separate.

## Reproduction

After `pnpm test`, run the following commands from the project root.

```sh
node scripts/benchmark-trail-attention.mjs
node scripts/benchmark-roster-reopen.mjs 10001
node scripts/benchmark-roster-reopen.mjs 150 --family
```

| Local measurement | Earlier | Revised |
| --- | ---: | ---: |
| Nearest event among 10,000 HUD markers | 4.534 ms | 0.166 ms |
| First restore of 10,001 sealed cards | 11.16 s | 10.96 s |
| Median repeat restore, five runs | 2.27 s | 1.68 s |
| Median of the longest timer gap on each repeat | 772 ms | 564 ms |

The HUD comparison runs the sort and scan in the same process. The scan keeps the first marker in a tie. The restore comparison used separate runs with different background loads, including a build during the earlier measurement. Treat the restore results as indicative. The timer includes synchronous cloning by the in-memory database. It does not measure browser frame times. A half-second stall is still material.

The first load ran 10,001 card verifications. All five repeat reads matched the ordered proof digests and player position without replaying those verifications. The reader snapshots the sequence, freezes and checks each card before hashing it in batches and requires the entire digest to match the existing authenticated memory head. An invalid match falls back to normal verification. No save format changed.

The family run combined the last two reserves in a restored 150-card collection. The child gained three bond events. Two successive reopens retained the selected child, both parent records, ordered proof digests and projected growth. Retrying the same breeding action created no extra child or Spark debit. This used synthetic, shallow card histories. Device storage, imported media and long-lived collections with many saved buildings still need profiling.

## Changes to watch during play

- Switch leaders and return to the first companion. Recent speakers remember their cooldowns for this session. Check that each reacts to the current weather, recent landing, energy and familiar locations. The game shares repeated in-flight voice work only within the same cancellable utterance.
- Check the approach to the arena in both directions. Foreground spectators and arches that cross the sight line should disappear and return in their original positions.
- Open Crew, search by stage, drag the grip a short distance, release and close. Test movement with focus back on Crew. Text fields and open dialogs should keep keyboard priority.
- Reconnect with the roster open. Check the room snapshot in the heartbeat and confirm the HUD reports a reconnect while presence is unavailable. Test real peers separately.
- Check repeated taps during an offer and retry after an interrupted request. The UI guards an in-flight attempt. Settlement and receipt checks still belong to the existing Market service.

## Phone and tablet rotation

Run a production preview on loopback with `pnpm start -H 127.0.0.1 -p 3217`. With an isolated Playwright CLI tab open, run the check below.

```sh
playwright-cli run-code --filename scripts/check-gameplay-hud.js
```

The check creates a fresh touch context and blocks service workers, external requests and API calls. It rotates the same running game through phone, tablet and short window sizes. It checks the viewport boundary and center hit target of 19 regular controls plus available companion actions and world events. It opens and closes sound with touch at each size. A layout can have no overflow and still fail this test if the action pad intercepts the map or share button.

The compact rules change the resting HUD and short speech bubbles. They do not resize the WebGL canvas or add a scroll surface. The browser dimensions are CSS pixels. Physical safe areas, browser chrome changes, installed mode and audio output need separate device checks.

Wallet and Messages stay below Kai by default. On a compact screen a resize observer compares the ability tray with the original two-row instrument grid. Only a collision moves the two buttons across. The empty row stays reserved so moving the controls cannot cause a repeated switch. The check expands and contracts the tray in the same 568 × 320 viewport to exercise both directions.

The 844 × 390 capture showed that the lower edges of Share and player count fell behind the action pad even when both centers accepted taps. The check now includes a three-pixel minimum gap between these controls and the full action pad.

The rebuilt local preview passed all 38 viewport cases with 19 standard controls per case, sound open and close, and the left → right → left return check. The tall tray in the latter case used synthetic spacing in an isolated tab. This exercises layout without changing a player's available abilities.

## Arena footing

At X −2, Z −1 the visible deck was 0.53 units above the level terrain used for foot placement. The outer tier at X 6, Z −8 was 0.36 units above terrain. Both meshes and the actor ground projection now read the same radii and heights. The central seal and decorative rings sit flush with the walking surface. Each companion samples its own position. Higher supports take precedence and interiors keep their existing coordinates. No arena height is added to stored travel positions.

The floor regression covers the original spawn, separate tiers, the bevels, an elevated support, interior coordinates and the descent across 1,200 radial intervals. The local suite after the arena change reported 4,998 passes, zero failures and one skipped offline sealing test.

In the local production preview at 844 × 390 the explorer's boots and the companion's full body were visible at X −2, Z −1. The gap from the social controls to the action pad measured 21.4 CSS pixels. Walked across the outer edge at X −7, Z −9, continued outside to X −12, Z −16, then returned to X −3, Z −2. Rotating to portrait and back and reopening with API and external requests blocked retained the same coordinates. No page errors or failed local assets were recorded. Local captures are under `output/playwright/alive/arena-*.png`.

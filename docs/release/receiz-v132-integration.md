# Wildz and Receiz 132.0.0

The SDK, full MCP server and AI skills use the exact published 132.0.0 packages. Wildz keeps the v127 constitutional ruleset and the same 60 operations. The [application contract test](../../tests/receiz-v123-app-contract.test.ts) compiles the v130 and v131 matrices with their original targets and compares their authorizations to v132.

| Contract | Installed value |
| --- | --- |
| Ruleset | 127.0.0 |
| Registry | `8d0b5b839d02d9efbd4306cc99410595a183705c2670b76d2567eaaaade99065` |
| Matrix | `8549b94cb105dee2f160673755b5efe74f721726a413e26fd4c057add1dc293d` |
| Compatible SDK | `>=132.0.0 <133.0.0` |
| 725 public functions | `29ec134dc93e23a08ffe8441a0f5a7628ac2216b7b101a76882ba5fbb2b0f242` |
| Full inventory | 440 client methods, 367 MCP tools, 43 skills |
| Marketplace nonfinancial profile | 195 tools |

## Runtime boundaries

- Profiles, previews, the body readout and market prices observe Kai without issuing ticks. The shell can start recovery once. Views subscribe to SDK availability changes. A locally held reading remains available during a refresh. Actions still use the SDK execution reader.
- Exact bearer, trade and wardrobe comparisons reuse a private byte copy across each comparison. Original export and verification still use the complete sealed bytes. Existing history, media and custody stores survive the upgrade.
- Creature dialogue keeps its complete reply admission before public speech. The packaged Twin example exercises interruption and duplicate delivery in isolation. It supplies no new creature identity or permission.
- The [13 market tool descriptors](receiz-v132-mcp-market-tools.json) match the installed full runtime. [Held material guidance](../MCP.md#held-material-in-v132) covers private handles and cleanup. The browser has no dependency on the MCP server.
- The first-movement benchmark aggregates recorded frame, long task and input durations through the SDK testing entry after each page closes. Measurements stay local. No startup timer, telemetry upload or gameplay observer is added to the shipping application.

## Qualification

Run `pnpm release:check` and both installed SDK examples in `handbook/examples`. Use the production preview for the [first-movement checks](../performance/first-movement.md) and field actions. Use a disposable enrolled signer for `pnpm receiz:offline-qualification`. Record deployment and live verification independently.

### Local evidence

The default run passed 5,894 tests with three signer-dependent cases skipped. The three cases passed separately in an isolated process using a disposable fixture issuer with transport disabled. They cover cold journal verification, exact re-sharing, narrated media, cards, Vaults, identities and maps. The same isolated MCP sealing check verified the original, rejected a tampered copy and recorded zero network requests. Production signer enrollment was outside this exercise.

Both shipped examples passed offline. A separate MCP exercise used a fixture opening port to check ten metadata reads from one selection, explicit payload return, handle isolation, scope rotation and release. Root verification is covered independently of this handle exercise.

`pnpm release:check` passed, including architecture, type checking, repository integration, 15 offline conformance checks, lint, secret scanning, production build, verifier worker and local doctor. Webpack retained the circular chunk warnings recorded for v131.

### Local browser checks

The production preview ran on loopback with application APIs unavailable. These observations use disposable test profiles. The WebKit check used the installed browser revision 2413 with mobile emulation. Chrome 159 used a 390 × 844 touch viewport for movement. The computer was under heavy load during qualification.

- Both Chrome and WebKit restored the pre-upgrade 1,000-card profile with the service worker offline. Chrome retained the last position. WebKit retained the signed receipt and restored the same profile on reconnect. Chrome also moved with an unanswered head request and no receipt.
- Wood, stone and hay collection and companion bonding persisted through reload. The capture recovery case reopened with 1,002 cards and no duplicate reward.
- Three cave exits linked zero new shaders. One exit had a 63 ms frame. The swim test moved the player underwater and showed the companion bubble clear of the top HUD in portrait. Two swim frames exceeded 50 ms, with a maximum of 192 ms.
- Movement continued during normal audio loading, failure, an unanswered request and a worker error. This check does not measure speech quality or time to the first audible reply.

These checks cover local behavior. Live signing, provider services, financial settlement, CI and deployment require separate qualification.

### Performance limits

The first-movement harness ran two pairs of independent Chrome profiles. Each profile covers a first game, a cold reopening with 1,000 cards and an offline reopening. The first two columns of timings retain every sample in run order. A redraw is the first observed WebGL draw after position changes. The measurement ends before presentation to the display.

| Scenario | Navigation to redraw (ms) | Touch to redraw (ms) | Median navigation (ms) | Median touch (ms) |
| --- | --- | --- | ---: | ---: |
| First game with signed receipt | 2846, 2016, 1456, 1102 | 325, 43, 83, 15 | 1736 | 63 |
| Cold reopening | 1210, 1400, 1168, 1233 | 26, 16, 12, 14 | 1221.5 | 15 |
| Offline reopening | 1170, 859, 1135, 996 | 15, 11, 14, 12 | 1065.5 | 13 |

The 650 ms cold and 400 ms offline startup goals remain unmet. No populated launch had a frame gap over 50 ms starting in the first playable second. The 325 ms first touch included 8 ms to change position and another 317 ms before draw. No corresponding long task identified a cause. There was no matched v131 control under this load, so these numbers cannot establish a speedup or attribute a regression to the SDK.

Across two runs, the six field actions each time required zero new shader links and touch-to-redraw ranged from 8 to 24 ms. The initial timber run had a 623 ms frame gap. Its diagnostic repeat peaked at 38 ms. The second hay run recorded a 58 ms frame during the Bond click. The capture recovery run had a 190 ms maximum frame interval. These intermittent delays remain unresolved.

The preview logged `receiz_wallet_application_required` for wallet authority. The local doctor also reported missing live configuration for API, checkout and webhooks. No live financial action was attempted.

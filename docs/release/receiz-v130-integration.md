# Wildz and Receiz 130.1.0

Wildz pins the public npm releases of `@receiz/sdk`, `@receiz/mcp-server` and `@receiz/ai-skills` to 130.1.0. The SDK and the full MCP package both resolve the same skills. The full MCP package resolves the application SDK. The published SDK now includes local Kai projection. Its Kai reader and recovery modules match the implementation Wildz previously patched into 130.0.0. Wildz uses the unmodified SDK. The 129.5.0 patch supplied identity projection verification, replay sealing, grant derivation and challenge binding now provided by the published SDK. Wildz consumes the public replay capture and its challenge callback.

| Contract | Installed value |
| --- | --- |
| Ruleset | 127.0.0 |
| Registry | `8d0b5b839d02d9efbd4306cc99410595a183705c2670b76d2567eaaaade99065` |
| 60 application operations | `90335baab542a0bcba812f1229effdde8245e0e63db3b69436055b2a794027a0` |
| SDK compatibility | `>=130.0.0 <131.0.0` |
| 715 public functions | `98f97191e2abcec23be498dcb40aad9fa478a4e22d51767cf452a8bb0817308c` |
| Full inventory | 437 client methods, 366 MCP tools, 43 skills |
| Marketplace nonfinancial profile | 195 tools |

[Thirteen actual checkout, custody and valuation schemas](receiz-v130-mcp-market-tools.json) come from the installed full MCP library. A desktop host has its own tool inventory. This upgrade applies to the Wildz repository. The original V123, V124, V125, V128 and V129 protocol identifiers and historical release records remain unchanged.

## Runtime

- A fresh synchronous reader can throw `KAI_RECONNECT_REQUIRED`. Wildz calls the public `prepareReceizKai()` for the active runtime. The SDK shares pending recovery, verifies a signed head and manages browser resumption. A missing or invalid observation may require reconnect. Never write an inferred timestamp or move a stored checkpoint to repair a clock.
- For a sampled V3 receipt whose reader was lost, the SDK checks the signature, challenge, receipt, interval and regression marker. The optional `receizKaiNow({ scope: "local" })` projection can resume from that verified predecessor without counting time between launches. Wildz uses this for local traversal, wake, rest and display only. For both sampled and counterless receipts, the SDK marks an unobserved interval only on the scoped read. If the body has already advanced beyond that observation, movement can spend effort at the existing checkpoint without earning elapsed recovery. A surviving Receiz controller can witness its own captures. The Wildz service worker caches the app and supplies no time coordinate. An actual counter regression still requires recovery. Keep the default reader for execution.
- Live challenges, quotes, claims and source authorship require the SDK reading. The offline sealer retains the identity and binds a prepared replay to its own capture. The supplied verifier resources have the same hashes as before.
- Profile and Vault presentation can keep verified cards, images and carried values while the current valuation is unavailable. A paid Studio lookup can inspect settlement without a new quote. Only the verified, matching source enters custody. A payment record alone cannot create a wearable original.
- The tests restore a public, counterless SDK receipt in isolated processes. The test fixture contains no private key or player information. Production code never imports it. The cold test starts with no installed head, rejects a changed receipt, opens the profile without network access and recovers from the original receipt.

Run `pnpm receiz:architecture-lock`, `pnpm receiz:check`, `pnpm receiz:conformance` and `pnpm release:check`. The [release evidence](v13.0.0-qualification.md) separates these checks from hosted behavior.

## Interrupted submissions

The 130.1.0 offline sealing guide documents local drafts for Receiz Record, Seal and Offline Studio. Custom Wildz screens remain responsible for their own drafts. The upgrade does not retry uncertain writes or turn local dialogue into verified history. A pending invitation can inform the next spoken answer only while it is visible to the same player at the same conversation head.

## Disposable offline sealing

The public enrollment route originally returned only the certificate. Receiz 130 also returns a signed `enrollmentKai` bound to that certificate. The route and previous-device reader preserve both. The installed SDK validates the pair against its own pinned roots. No external account metadata is forwarded.

An initial direct disposable enrollment produced `offline_seal_certificate_invalid`. A retry with SDK Kai preparation succeeded. The direct attempt bypassed the Wildz route, so its failure cannot be attributed to the route. A local replay of the real public certificate and signed observation through the route preserved both exactly. The SDK reported ready with networking disabled and the packaged Wildz resources.

For a local release run, point `WILDZ_TEST_SEAL_DIRECTORY` to a private, disposable device already enrolled by the official SDK. Keep this directory outside the repository. Run `pnpm release:check` and `pnpm receiz:offline-qualification` in that environment. The offline tests perform no enrollment. The MCP test independently verified its output, rejected modified bytes and observed zero network calls.

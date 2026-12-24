# Wildz and Receiz 131.0.0

Wildz pins the unmodified public npm releases of `@receiz/sdk`, `@receiz/mcp-server` and `@receiz/ai-skills` to 131.0.0. Both tools resolve the same SDK and skills versions as the application. Existing signed files, identity custody, history and wire formats stay intact. Wildz continues to use the SDK's public replay capture and challenge callback.

| Contract | Installed value |
| --- | --- |
| Ruleset | 127.0.0 |
| Registry | `8d0b5b839d02d9efbd4306cc99410595a183705c2670b76d2567eaaaade99065` |
| 60 application operations | `d39e89ace12441865135ff4395e5d0e10497b3218b323cf1385cdb7f83f8f56c` |
| SDK compatibility | `>=131.0.0 <132.0.0` |
| 715 public functions | `6ad3e87c8add454be8e0ab134ae72837fa7cf1b044830d7b8ef7adaed7341d68` |
| Full inventory | 437 client methods, 366 MCP tools, 43 skills |
| Marketplace nonfinancial profile | 195 tools |

## Compatibility

The v131 compiler emits the same 60 operations with an updated SDK range. When explicitly targeting 130.2.0, it retains the [v130 matrix and digest](receiz-v130-integration.md). The Next.js manifest comes from the installed compiler. Wildz keeps its registered app ID, scopes, storage, history and custody. It requires no player migration.

The [13 market tool descriptors](receiz-v131-mcp-market-tools.json) come from the installed MCP library. The runtime uses the SDK. Enabling native service features requires a separately qualified deployment.

## Offline recovery

Read the complete signed Original and its verified history from device custody. A failed external read leaves that source available. Only a matching delivery receipt for the same version, destination and actor covers a retry. A saved unsigned draft still needs its original signer. Recheck its owner and predecessor before signing, and resolve an uncertain result before retrying.

Run the local release checks with a disposable enrolled signer. Reopen a file produced by the previous SDK in a fresh process with the network unavailable. Check content, history, alteration rejection and device continuity. Run the journal recovery check in two isolated tabs.

## Local upgrade checks

- The local release check passed all 5,712 tests and 15 Receiz conformance checks. Type checking, lint, secret scanning and the production build passed. The bundler warned about circular chunks and dynamic worker imports. Review of the SDK scanner's ambiguous imports found no compiler-only symbols imported through the runtime.
- The v131 offline reader verified a document sealed with 130.2.0 and rejected an altered copy. The same disposable signer sealed a new document offline. Journal recovery passed in two tabs in WebKit and Chromium.
- In mobile WebKit against the local production build, the browser blocked external requests and returned 503 for app APIs. Importing a 130.2.0 test identity and reopening it in a fresh page preserved all 256 card IDs and proof digests across those pages. Mission, Crew, Map and Profile opened in both sessions without page errors or failed Next.js assets.

These results cover local browser emulation. Remote CI, deployment, physical devices, live API access, checkout and webhooks require separate verification.

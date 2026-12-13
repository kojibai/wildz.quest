# Wildz official release readiness · December 12, 2026

**Release remains open.** The first local pass was based on `5a0ddfa3`. The [gameplay follow-up](../performance/2026-12-12-gameplay-pass.md) builds on `e589f173`. No CI result, deployment or public tag has been verified for this follow-up. The previous public tag is `v11.0.0`.

## Nine goals

| Area | Evidence in this pass | Remaining work |
| --- | --- | --- |
| Performance | [Earlier measurements](../performance/2026-12-12-trail-attention.md) and [repeat restore and HUD lookup](../performance/2026-12-12-gameplay-pass.md) | Resolve long frames and measure input and speech on real devices. Profile the 2.05 MB reported first-load JS for the game and Market. |
| Creature intelligence | A follower recalled a real carried encounter, preferred rest while injured and looked back during idle moments. | Test more personalities, long sessions, rapid switching, spoken timing and lip movement. |
| Progression and families | Checked two parents, a child, training and replay across two offline reopens in the 150-card simulator. | Play through training, healing, breeding, inheritance and evolution on a restored account. Check card, gameplay and export together. |
| Living world | Verified movement and reactions to animals, shelter and tracked routes. The camera cleared the foreground posts at X 6, Z -8 in the landscape replay. | Review additional angles, cliff descent, water, fire, weather and different lighting on devices. |
| Large collections | 25,000-row party benchmark, 50,000-row idle queue and 10,001 sealed cards reopened offline in memory. | Test tens of thousands of distinct, historically deep cards together with saved structures on limited-memory devices. |
| Economy | Pending offers stop at the first matching current row. Read-only OIDC check below. | Qualify two test accounts, deposit and webhook credit, exact approvals, payment, proceeds, delivery, custody and recovery. Wardrobe sales, breeding shortfalls and house buying require their outstanding settlement work. |
| Cooperative play | The local browser reported World reconnecting with remote traffic blocked. Reconnecting uses the heartbeat room snapshot. | Test two live accounts, inbox, disconnects, rejoining and shared progress. |
| Mobile | Chromium layouts, Crew search, rotation, movement and reload. | Physical iOS Safari and installed PWA, Android, audio unlock, low power, thermal load, touch cancel and safe areas. |
| Release | Local tests, production build and loopback preview. | Qualify an enrolled test device, run the release check on the final commit, verify the live environment, review visual evidence, complete CI and verify the staged candidate. |

## Identity and permissions

The strict diagnostic validates the environment of its own process. Use `pnpm receiz:check-env` in the configured release environment to report absent and invalid settings by name without a network request. Even a passing configuration-only result reports `liveVerified: false`. Only the strict diagnostic runs the separate authenticated checks. Keep the operator token out of application runtime. Do not substitute the app's Connect token, a player's session or an agent credential for that purpose.

The signed-in Vercel project showed all 13 application variable names for both Production and Preview. Values were hidden. The UI loads rows as it scrolls. A duplicate add was rejected and the unsaved form was discarded. No change or deployment was confirmed. The separate release-only credential was unavailable locally.

The production sign-in redirect matched the public client ending in `Cz-d` in [the integration record](receiz-v129-integration.md), the canonical callback, S256 and all 38 SDK scopes. A cookie-free authorize check with `prompt=none` returned the requested state and `login_required` without a code. The issuer checks the client, callback and scope subset before that response. This does not verify a user grant, credentials, funding or settlement. The client registry confirmed that @wildz owns the active production registration ending in `Cz-d`. The separate registration ending in `kmVK` belongs to @receiz. Both allow all 38 requested scopes and both MCP scopes. A registration's allowed scopes do not establish a particular token's grants.

The previous @wildz MCP credential expired on October 11. After replacement, a fresh Codex MCP process still received HTTP 401. The newly configured credential was valid for the device endpoint. Its authenticated read-only ping returned HTTP 200. The SDK granted-scopes endpoint returned HTTP 401 with `audience_mismatch` for the same credential. Its claims included all 38 requested app scopes. A device ping gives no evidence of SDK access or settlement.

For the local SDK scope check, use the @wildz client ending in `Cz-d` and a separate delegated access token. Select only `openid` and leave refresh disabled for this one check. Selecting either `mcp:device` or `mcp:execute` on the token targets the device endpoint. Leave the client's allowed scopes unchanged. The SDK scope check requires the client ID as audience. Separate operations still require their own permissions. The ordinary MCP bearer path reads `RECEIZ_ACCESS_TOKEN` at startup. The separate device relay refresh path does not establish automatic renewal for that bearer. No change to Vercel's `RECEIZ_CONNECT_ACCESS_TOKEN` follows from the MCP result. Its validity remains unverified.

## Follow-up on the local production build

The local release check passed with 4,997 tests passing and one skipped offline sealing test. Live API, checkout and webhook checks still require a configured environment. The first follow-up browser run moved from X 6, Z -8 to X 0, Z -16 using W while Crew retained focus. The same run reopened at X -33, Z -55 with API and external traffic blocked. A shorter viewport exposed a separate overlap between actions and map controls. See the gameplay follow-up for the subsequent layout check.

## Earlier local preview and release process

- Used Node 24, pnpm, the project TypeScript checks, Node test suite, ESLint, secret scan, Receiz architecture lock, SDK integration check, conformance, local doctor and `pnpm build`. Build warnings include circular worker chunks and dynamic dependency resolution. ESLint reported six unused directive warnings in temporary compiled test copies. Changed-file lint was clean.
- Ran `pnpm start -H 127.0.0.1 -p 3217`. The test fixture returned 404 in production. The real root rendered at 390 × 844, 844 × 390, 1280 × 720 and 1440 × 900 with no horizontal overflow. External and API traffic was blocked, service workers disabled. The 125-second run used the directional pad, opened Crew, searched for stage 1, rotated and reloaded at the same coordinates. No uncaught page errors or failed local assets occurred in that run. The W key alone did not show a position change in the resize samples. Verify keyboard focus independently.
- Local captures are under `output/playwright/alive/candidate-*.png`. The canvas sampling check found 266 and 216 color buckets on phone and desktop respectively. The 844 × 390 capture near X 6, Z -8 shows foreground posts obscuring the player. Visual quality remains unqualified. The test did not demonstrate a complete objective, loss and retry cycle.
- Review the deployed asset waterfall separately. Local public assets include an 88 MB quantized voice model and 31 MB of ONNX runtime files. File sizes alone do not show startup network costs.
- At release, align the application version and installed worker release, preserve held saves across upgrade and rollback, prepare the notes and commit ledger, and require `pnpm release:check` in CI. Run the strict check using the configured release runner. Verify a staged Vercel build, then publish and promote the exact approved commit only after the remaining work is complete. Check the live game, installed update, recovery and transaction receipts separately.

## Reference ledger

Reviewed the project Wildz release skill and the Receiz 129.5 registered native runtime guide. Read the Three.js QA release references `qa-release-checklists.md`, `checklists/visual-verification.md`, `checklists/playtest-qa.md` and `checklists/release.md`, plus the graphics references `checklists/aaa-game-quality-gate.md`, `checklists/aaa-visual-scorecard.md` and `visual-scorecard.md`. Used the bundled inspector's pixel sampling method on the local canvas captures. Gameplay, mobile, visual and release checks remain partial as listed above.

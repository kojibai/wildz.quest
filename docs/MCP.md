# Wildz Receiz SDK, MCP, and AI-skills contract

Wildz pins `@receiz/sdk@132.0.0` as the application/runtime boundary and `@receiz/mcp-server@132.0.0` plus `@receiz/ai-skills@132.0.0` as development tooling. All three exact packages resolve from the public npm registry, and `pnpm-lock.yaml` pins their published SHA-512 integrity values. The release adopts the coordinated v132 registry digest `8d0b5b839d02d9efbd4306cc99410595a183705c2670b76d2567eaaaade99065` and operation-matrix digest `8549b94cb105dee2f160673755b5efe74f721726a413e26fd4c057add1dc293d`. No fork, package patch, third-party database, or external database is introduced.

The packaged MCP runtime remains operator tooling, and the packaged AI skills remain doctrine for builders and agents. Neither outranks verified artifact continuity or server admission.

The repository-wide [Receiz-first engineering law](RECEIZ_FIRST_ENGINEERING.md) is mandatory: inspect exact SDK primitives first, matching MCP tools/schemas second, applicable AI skills third, and the existing proof path fourth before designing the smallest native composition. Custom infrastructure is blocked unless an approved capability-gap record proves the installed coordinated release cannot supply the result. `pnpm receiz:architecture-lock` enforces this process and its runtime boundaries inside every release check.

Run MCP from an agent host with `pnpm exec receiz-mcp`. Public reads need no bearer token. Delegated writes require a Receiz-issued Connect/OIDC token supplied to the MCP process as `RECEIZ_ACCESS_TOKEN` or `RECEIZ_CONNECT_ACCESS_TOKEN`. Keep MCP imports out of `app/`, `src/`, client components, and browser bundles.

V132 aligns complete source custody, first-seal ownership, deterministic coordinates, and verified append continuity. It retains the V125 lawful-action and edge-value tools with their original protocol names. Wildz retains the existing V124 runtime methods under the V132 package; historical proofs require no byte migration. Declaring an operation in the contract does not activate a new gameplay payout or authorize a database migration.

### Offline Kai in a separate MCP host

A standalone host can set `RECEIZ_KAI_LEDGER_ORIGINAL` to the absolute path of a held public Ledger Original before launch. Explicit signer or identity configuration takes precedence. Call `receiz_offline_kai_proof` with `{}` for the first proof and pass its full coordinate as `previousCoordinate` to continue. The host selects the file. The model cannot supply a path, clock, endpoint or trust root. Keep this local proof separate from the live game and wallet.

### Checking the installed release

Run `pnpm receiz:doctor` to compare the requested and installed SDK, MCP and AI skills with the exact Wildz release. Wallet displays the SDK version in use. The package check covers the workspace. A desktop agent can launch a separate copy from its plugin directory.

For a desktop update, use the coordinated Receiz distribution from the intended source revision. Verify the archive with its matching `scripts/test_receiz_codex_plugin.mjs`, then check the launcher and marketplace cache against the distribution hashes. Start a fresh connection and inspect MCP `initialize` for the server version and `receiz_capabilities` in describe mode for its supported range. An open connection can keep serving the earlier release. Keep existing device custody and execution profiles intact.

The project uses the published npm packages. Desktop plugin installations are managed independently.

## v132 application contract, registry, and checker

`receiz.app.json` defines Wildz with the stable `receiz.app.contract.v1` schema and selects `artifact-first` authority with `allowDatabaseAuthority: false`. The installed v132 compiler/checker binds the repository to registry digest `8d0b5b839d02d9efbd4306cc99410595a183705c2670b76d2567eaaaade99065` and operation-matrix digest `8549b94cb105dee2f160673755b5efe74f721726a413e26fd4c057add1dc293d`.

V132 coordinates the SDK, MCP, AI manifests, ruleset, registry, operation matrix, compatible package range, and packed runtime as one release identity. It preserves lawful-action admission, value-head derivation, and edge value custody alongside V124 canonical Kai time, challenge construction, authority sessions, runtime qualification, authenticated domain replay, durable execution, and public recipient resolution.

V124 remains source-first and non-breaking for Wildz: sealed proof objects remain authority, projections only accelerate distribution and restoration, and weaker partial projections cannot erase stronger verified fields.

Run `pnpm receiz:check` to invoke the official v132 repository checker against package target `132.0.0` and verify the coordinated release, `127.0.0` ruleset, registry digest, 60-operation matrix, protocol limits, and authority flags. The command is also part of the release gate. A clean checker result confirms that the declared repository integration requirements have evidence; it is not a substitute for artifact verification, strict-live qualification, or remote mutation evidence.

The command runs `scripts/receiz-v132-check.mjs`. The current matrix range is `>=132.0.0 <133.0.0`. V124/V125/V128 protocol schemas and historical application coordinates remain unchanged.

## V132 native purchase and local valuation tools

The installed full library contains 367 tools, 440 SDK client methods and 725 public SDK functions. Native calls use the exact public registered OIDC client ID as application/audience, preserving case and the `rc_` prefix. The stable Wildz product/world namespace and subject identity are separate coordinates. Read the installed SDK `docs/registered-native-runtime.md`, MCP `docs/capability-execution-coverage.md`, and AI `receiz-commerce-skill/examples/create-no-db-store.md` before composing the grant, current subject publication, authority session and runtime qualification sequence.

`receiz_connect_checkout`, `receiz_connect_checkout_session`, `receiz_commerce_one_click_checkout`, retained V123 Settlement/Reserve execution/recovery, and `receiz_bearer_artifact_claim` compose distinct purchase stages. Checkout creates a card session; verify admitted wallet credit, approved payment, seller proceeds, complete delivery, canonical claim and buyer custody separately. Canonical bearer claim takes a digest-bound private `artifactReference` and exact single-use confirmation, retaining the SDK-issued sealed artifact rather than accepting a detached owner or card. Historical HTTP adapters require an explicitly configured compatible host. Package presence and fixture forwarding do not qualify the deployed server/database or payment provider.

`receiz_proof_value_inspect` takes `artifactReference` and explicit decimal `valuationKaiUPulse`; `receiz_proof_value_sample` takes the same source and 1–256 `valuationKaiUPulses`; `receiz_proof_value_replay_verify` takes `replayReference`. These strict local readers verify complete sources, preserve SDK admission, and perform zero network/file/custody/payment/approval writes. Intrinsic value, market reference, asking price and completed sale remain distinct; USD is a pinned display conversion. Optional `includeReplay` returns public replay bytes only when supported by the actual source/privacy checks. Missing legacy origin/history yields the SDK's explicit unavailable boundary.

The reviewed Marketplace nonfinancial profile retains its exact 195-tool allowlist and does not expose these checkout, claim or valuation adapters. Consult the current host's actual inventory. The [v132 integration record](release/receiz-v132-integration.md) records exact required schema fields and the separately untested deployed stages.

The checked-in historical migration checkpoint remains forward-only evidence: no sealed artifact, receipt, or proof head was rewritten. Historical sealed bytes remain eligible for current verification, but historical admissions, actors, plans, capabilities, stores, confirmations, or receipts cannot authorize a current receiver. A queued proposal is not a global commitment.

## v121 artifact operation boundary

The v121 operation matrix contains the prior artifact/global rails and retains `profile-showcase.genesis.plan`, `profile-showcase.append.plan`, `economy-showcase.genesis.plan`, `economy-showcase.append.plan`, and `economy-showcase.merge.plan`. Profile showcases use the literal `profile-showcase:<owner>` identity—not a payload digest—and successor history travels in the sealed bytes without introducing a new signer, issuer, or head authority. Economy merges require verified sibling heads. Admission is eligibility, never operation authority. Planning performs zero writes and binds the v121 registry and operation matrix, runtime-custodied actor/history evidence, literal identity, canonical body/event, expected head, idempotency identity, and named commit domain. Only a verified plan-bound capability may seal; staging stores immutable candidate bytes without advancing a head; commit independently resolves and reverifies the staged bytes before atomic acceptance. Receipts are report-only and cannot re-enter an authority-bearing API.

V121 also retains the v115 native-capture and PBI-authorship laws: native capture attests only a dedicated camera ceremony, authorship requires the canonical verified enclosing predecessor, does not transfer ownership or alter media truth, and appends in verified order. Offline settlement does not wait for global publication.

V121 exposes direct bearer transfer instruments, but a bearer instrument is not the Wildz marketplace's separate conditional listing/payment/settlement append. The market adapter reports missing capability and fails closed when that append is unavailable. MCP must not synthesize it, and IndexedDB or process memory must not be presented as durable market authority.

## v121 native proof objects

New card and Vault exports use the SDK v121 native Record → Seal operation. Wildz supplies only the artifact type and exact payload bytes. The authenticated Receiz service resolves owner, claim, verification path, and native continuity; application code does not author ownership, namespace, provenance, settlement, or prior-head authority.

An export is accepted only when all of these agree:

- the authenticated Wildz player and SDK-returned Receiz owner;
- `continuity.carrier === "native-record-seal"`;
- a non-empty claim and `/v/` verification path;
- the claim and path in the SDK verification bundle; and
- successful SDK verification with no integrity errors.

The SDK-returned native artifact is the final download. Its bytes and MIME type are preserved exactly; Wildz never wraps a new v121 artifact in a legacy portable-asset envelope. The `wildz-v120` idempotency namespace binds retries to the exact payload digest. Verification obeys the published v121 protocol limits and fails closed when the local runtime cannot safely materialize an otherwise protocol-valid artifact.

## Legacy v102 read compatibility

Existing `receiz.portable_asset.v1` artifacts remain importable only after v121 `artifacts.verifyAndOpen` returns `verified-legacy-read`. Wildz may parse the returned `verifiedPayload.bytes`; it never parses the enclosing artifact itself. Compatibility is read-only and isolated from all current proof creation.

Cryptographic authority comes from complete-artifact `artifacts.verifyAndOpen`. Local decoding, filenames, visual previews, MCP inspection, and model output cannot authenticate an artifact.

An offline Identity-Seal Vault is a separate supported authority path. It retains the official Receiz Identity Seal plus the Wildz signed V3 binding. Protected keys request their passphrase for that export operation only; the passphrase is neither persisted nor written to the artifact.

## MCP v121 living-subject surface

The v121 package retains 37 typed living-subject tools in five coherent groups:

- subject resolution and projections: resolve, state, history, memory query, relationships, inventory;
- Twin: profile, message, portable-mind export, and mind-import plan;
- mandates: get, plan, activate, pause, and revoke;
- deterministic world/runtime: additions, command plan/validate/execute, transaction plan/execute, receipt, replay, job enqueue/status/cancel, and conformance;
- proof brain and custody: brain head/search/resolve/stream plus bearer transfer preview, instrument issue/inspect/claim, cancel, and status.

Wildz uses the official subject Twin at the application observer boundary. The Twin receives exact proof references and may return speech, performance, and proposed intents. Speech is an observation; an intent is zero-write until a separate world command validates and executes. Factual memory must cite admitted event objects. Multi-subject effects commit atomically, failed decisions write zero—including zero Kai—and active mandates are reverified at execution.

Creature conversation admits the exact proof object into the SDK's v121 living-subject runtime and uses its local `runtime.subjects.twin.message` projection first. The exact card proof object remains authority; the route/server is only verifier, observer, transport, and optional enrichment. The existing deterministic conversation append to the exact live proof head remains independent of voice playback. MCP validates and audits this contract but is not imported into runtime code. The local neural renderer is an integrity-pinned acoustic payload, never an intelligence or identity rail. Future acoustic-inspection tooling may inspect payload integrity, readiness, proof-derived profiles, and render conformance without moving those tools into the browser runtime.

Bearer tools preserve the subject identity and proof brain while changing custody. Claim revokes former-owner authority immediately. Transfer preview, an issued instrument, inspection output, status, or a local projection is not custody by itself; claim must return exact evidence that the receiver independently verifies.

## MCP authority boundary

MCP may inspect capabilities, resolve public proof/app-state records, and prepare delegated operations. The current artifact inventory remains exactly nine tools: `receiz_artifact_verify`, `receiz_artifact_admit`, `receiz_artifact_append_plan`, `receiz_artifact_transition_seal_and_stage`, `receiz_artifact_transition_commit`, `receiz_artifact_global_resolve`, `receiz_artifact_reconcile_plan`, `receiz_artifact_reconcile_stage`, and `receiz_artifact_reconcile_commit`. The 37 living-subject tools are an additional typed surface, not replacement proof authority. Bearer ownership uses complete artifact bytes. MCP never reconstructs a smaller local claim.

Global means acceptance by the named `receiz.com/global/v1` coordination domain, not universal consensus. Known artifact truth paints before remote startup. Returned bytes are independently reverified, structural divergence is preserved for explicit resolution, and accepted-head status is reported separately from effect delivery. A Connect token coordinates a request but is not artifact, identity, or operation authority.

Identity signatures, native proof-object admission, ownership heads, settlement, player confirmation, and release authority remain SDK/artifact/server concerns. Never place credentials or passphrases in prompts, logs, examples, browser storage, generated proof metadata, or MCP resources. Canonical mutations are command-only and require actor and tenant binding, scoped capability, expected revision/head, causal parents, registry digest, idempotency, bounded effects, and exact permit-digest confirmation for listing, offer, trade, payment, transfer, publication, or release actions.

## Competitive operator and reviewer surface

Use MCP as a read-only audit surface first. An operator may inspect current capabilities and sanitized public/app-state records to compare tournament health, season participation, admission failures, ruleset distribution, replay commitments, disconnects, settlement latency, and unresolved publication states. A replay review must start from the exact Arena definition, signed admission envelope, pinned fighter revisions, Kai root, input transcript, checkpoints, and terminal digest; MCP output can organize that evidence but cannot make a replay valid. Creature review likewise begins with an SDK-verified card or Vault and then checks exact asset identity, parent linkage, event and projection digests, Kai chronology, bounded effects, and terminal life state.

Do not invent a tournament or balance tool when the installed v121 inventory does not expose one. Use the installed nine artifact and 37 living-subject tools only for their documented operations, SDK verification for enclosing artifacts, and repository/server audit adapters for product-specific projections. If a required read, audit, or conditional command is unavailable, report the capability as unavailable and leave the operation pending.

Balance analysis and coaching may consume sanitized, already-admitted replays to produce simulations, matchup aggregates, counterfactuals, or recommendations. Those outputs are advisory: they do not alter matchmaking, ratings, cards, season standings, or proofs. AI and MCP never sign a covenant or admission envelope, never admit a match or creature event, and never choose a hidden live-player action.

Commands remain a separate, explicit-confirmation path. Publication, tournament administration, season closure, settlement, release, and deployment require the exact reviewed command/permit digest, a verified actor and scoped capability, current expected head/revision, and a fresh human confirmation immediately before execution. Read-only audit permission is never mutation permission. Record plan, attempt, admission, and effect-delivery status separately; a receipt or successful attempt is not proof of publication or effect delivery.

This documentation records the supported operating boundary; it is not evidence that MCP, authenticated tournament reads, remote publication, or any mutation was exercised in this release. Those claims require saved, sanitized release evidence from the actual run.

## v132 packaged offline sealing

The public `@receiz/sdk/offline` and `@receiz/sdk/offline/node` exports supply
canonical file sealing with the enrolled V4 device, packaged Groth16 resources
and the canonical offline verifier. Wildz uses the browser entry point in a
worker; it does not copy the Receiz main application.

The installed MCP server additionally exposes `receiz_offline_seal_status`,
`receiz_offline_seal_enroll`, `receiz_offline_seal_file`,
`receiz_offline_verify_file`, and `receiz_offline_kai_proof`. Configure private
`RECEIZ_OFFLINE_SEAL_DIRECTORY` and `RECEIZ_OFFLINE_WORKSPACE`; enrollment is
explicit and one-time. Sealing and verification do not enroll implicitly.
AI skills describe these operations; they do not supply identity ownership.

Use `pnpm receiz:offline-qualification` with an already-enrolled private
`WILDZ_TEST_SEAL_DIRECTORY` for the independent blocked-network MCP check.
The [v132 integration record](release/receiz-v132-integration.md) records package identity, actual tool schemas and observed checks separately from untested live stages.
Historical HTTP compatibility remains disabled without a real explicitly
configured compatibility host; no default Receiz route is invented.

Receiz package release 132.0.0 retains constitutional ruleset 127.0.0; package and ruleset versions are deliberately distinct.

## Held material in v132

The full MCP runtime provides `receiz_held_material_read`. The marketplace allowlist stays at 195 tools. Send the complete sealed file with its filename and MIME type for the first read. The default response contains metadata. Request `returnBytes` only for an explicit payload or proof export. The payload and sealed Original have different digests and purposes.

An embedded runtime can supply `heldArtifactScope` for one private selection. Reuse a handle only inside that unchanged scope. Release it when the selection closes, rotate scope on a custody or source change, and drop handles on reconnect. Reopen the exact Original at the next custody boundary. Admission, checkout, claims and settlement keep their existing verification and confirmation requirements.

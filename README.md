# <picture><source media="(prefers-color-scheme: dark)" srcset="public/brand/wildz-wordmark.svg"><img src="public/brand/wildz-mark.svg" alt="Wildz" height="50"></picture>

**Wildz 14 · Worldmakers**

**A world with no last region. A front door you can measure. All in a browser.**

Find a creature that remembers you. Dive together, fight in the open, fly over the falls. Pick a spot and tell your crew what home looks like. Wildz turns one sentence into a stone cabin with a covered porch, a working doorway and two planters. Take the drawings with you.

[**Play free**](https://wildz.quest/) · [**Watch Why Here?** · 81 s](https://wildz.quest/guide/wildz-14#trailer) · [**Try the Builder**](https://wildz.quest/guide/wildz-14#lab) · [**PDF press kit**](public/releases/v14/Wildz-14-Press-Kit.pdf)

[![Wildz 14 Worldmakers. An unbounded world inside a browser.](public/social/wildz-14.jpg)](https://wildz.quest/guide/wildz-14)

[Launch materials & film](public/releases/v14/README.md) · [Full release](docs/release/v14.0.0.md) · [Engineering](docs/release/v14.0.0-qualification.md) · [Machine-readable facts](public/releases/v14/release.json) · [Explorer’s guide](https://wildz.quest/guide) · [History](CHANGELOG.md)

Wildz is an open-source 3D creature collecting game for mobile and desktop browsers. Its AI companions draw on inherited traits, local conditions and shared memories. You can speak on the move, open a face-to-face call or type. Build with your crew, care for roaming creatures and trade verified cards. The game extends the [Receiz Commerce Kit](https://github.com/kojibai/Receiz-commerce) into a persistent world.

[![CI](https://github.com/kojibai/wildz.quest/actions/workflows/ci.yml/badge.svg)](https://github.com/kojibai/wildz.quest/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2ea44f.svg)](LICENSE)
[![Receiz SDK](https://img.shields.io/badge/Receiz%20SDK-132.0.0-6f42c1.svg)](https://www.npmjs.com/package/@receiz/sdk)
[![Next.js](https://img.shields.io/badge/Next.js-15-black.svg)](https://nextjs.org/)

> Wildz is both a product and a reference implementation. The game is the product; the repository is the evidence that the Receiz application model can be reshaped into something genuinely different without replacing its proof authority.

## Why this repository exists

Most SDK examples stop at a code snippet or a sample checkout. Wildz is deliberately larger: a production-shaped application with identity recovery, portable artifacts, deterministic gameplay, multiplayer, public projections, offline reads, commerce coordination, release gates, and agent operating doctrine.

It demonstrates four layers working together:

| Layer | What Wildz uses it for | Authority boundary |
|---|---|---|
| [Receiz Commerce Kit](https://github.com/kojibai/Receiz-commerce) | The forkable application kernel and original commerce architecture | Starting point, not a runtime dependency |
| `@receiz/sdk@132.0.0` | Identity, proof objects, durable subjects, authority sessions, durable execution, recipient resolution, and executable Phi value rails | The typed application/runtime boundary |
| `@receiz/mcp-server@132.0.0` | Capability inspection and authorized operator workflows | Tooling only; it cannot manufacture proof or authority |
| `@receiz/ai-skills@132.0.0` plus the checked-in Wildz skills | Proof-aware build, market, and release procedures for coding agents | Operating guidance only; verification still wins |

All three Receiz packages resolve at exact version `132.0.0` from the public npm registry, with their published SHA-512 integrity values pinned by `pnpm-lock.yaml`. This release uses the retained v127 constitutional ruleset with the v132 package release, whose registry digest is `8d0b5b839d02d9efbd4306cc99410595a183705c2670b76d2567eaaaade99065` and operation-matrix digest is `8549b94cb105dee2f160673755b5efe74f721726a413e26fd4c057add1dc293d`. The application contract in [`receiz.app.json`](receiz.app.json) selects artifact-first authority, declares the complete 60-operation V132 matrix, and explicitly disables database authority. See the [V124 runtime composition](docs/RECEIZ_V124_RUNTIME.md) for qualified Twin enrichment, proof memory, authority sessions, durable execution, replay/private additions, and MCP custody boundaries.

V123 keeps that source-first continuity and adds exact proof-authority exchange, scope introspection, namespace resolution, Settlement/Reserve execution, and idempotent value-execution recovery to the retained V122 planning rails. Wildz uses only the exact SDK-custodied primitives that the published client exposes; missing durable application dependencies remain fail-closed instead of being recreated locally.

## What was built

Wildz replaces the source repository's commerce-site experience with a game-first product while preserving and extending its Receiz rails:

- A no-signup first landing with local player genesis and later Receiz identity activation.
- Identity Seal/key continuation and verified Vault recovery.
- Living, portable creature cards with lineage, mastery, progression, export, import, and cross-application continuity.
- Universal playable proof claims for exact card custody today and SDK-issued Phi, resource, access, and world-right transition sets through the same native Claim surface.
- A proof-grounded creature Twin: talk to the exact being from its card, hear its deterministic neural voice, and see genome/state-shaped expression synchronized to speech.
- Search-ready canonical metadata, game structured data, standard and image sitemaps, and bespoke Open Graph/iMessage/Discover artwork that remain outside the gameplay hot path.
- A deterministic world with ecology, settlements, social memory, routes, raids, bosses, and canonical event projections.
- Mortal Arena, Hearttree, party play, competition, and multiplayer commands.
- Sanitized public player profiles and public card routes.
- A social market overlay with listings, offers, trades, checkout, and settlement contracts.
- An installable PWA with explicit install/update consent and a narrow, tested offline-read boundary.
- A constitutional Receiz application contract, repository checker, secret scanner, conformance tests, and one-command release gate.
- Three repository-native AI skills that teach agents how to build, operate the market, and qualify a release without outranking verified proof.

This is not a reskinned storefront. It is an architectural fork: the inherited kernel has been exercised against a different interaction model, state model, threat model, and product loop.

## Quick start

Requirements: Node.js `24.x` and pnpm `10.29.1`. The Node major is fixed for local development, CI, and Vercel; minor and patch updates remain available.

Dependency install scripts are reviewed by version in `pnpm-workspace.yaml`.
Sharp's install check and the native resolver setup are allowed. ONNX's optional
CUDA download and Protobuf's advisory version check stay disabled; browser voice
uses the existing WebAssembly/WebGPU path, and packaged CPU binaries remain available.

```bash
git clone https://github.com/kojibai/wildz.quest.git
cd wildz.quest
corepack enable
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The local product can boot without production credentials. Shared-world publication, live identity coordination, market mutations, and settlement remain unavailable until their server-side Receiz capabilities are configured.

Before changing code, establish a clean baseline:

```bash
pnpm release:check
```

That command runs the Node test suite, typecheck, Receiz v132 contract checker, MCP conformance, lint, tracked/untracked text secret scan, production build, and default Receiz doctor.

## The system in one view

```mermaid
flowchart LR
    P["Player or operator"] --> UI["Wildz Next.js PWA"]
    UI --> G["Deterministic game systems"]
    UI --> A["Wildz Receiz adapters"]
    A --> SDK["Receiz SDK"]
    SDK --> O["Verified proof objects"]
    SDK --> R["Configured Receiz rails"]
    MCP["Receiz MCP"] --> A
    S["Wildz + Receiz AI skills"] --> MCP
    S --> UI
    O -->|"authority"| A
    R -->|"admitted shared state"| A
    A -->|"verified projections"| UI
```

The important rule is directional: AI skills and MCP can help inspect, prepare, and invoke work, but neither can promote model output, local storage, a receipt, or a queued proposal into authority. Complete artifacts are verified before their payloads are interpreted. Canonical transitions require current evidence and fail closed when a capability is absent.

Read the detailed [architecture](docs/ARCHITECTURE.md), [Receiz rail map](docs/RECEIZ_RAILS.md), and [MCP contract](docs/MCP.md).

## Creature-compatible experiences

Start with the [developer guide](docs/developers/creature-experiences.md), the [creature entry point](src/experience/creature.ts), and the [test-covered trail example](examples/creature-experience.ts). They cover verified identity, current capabilities, offline play, and the boundary between a local experience and portable authoritative progress. For card URLs, use the [public-card publication guide](docs/developers/public-card-publication.md) and [public recovery example](examples/public-card-experience.ts): a valid card proof is distinct from permission to publish it.

## SDK, MCP, and AI skills

### SDK application boundary

Application-facing Receiz code lives in [`src/lib/receiz`](src/lib/receiz). UI and game modules consume these adapters instead of scattering SDK calls across components. New v121 artifacts use the native Record → Seal flow, preserve SDK-returned bytes exactly, and are independently reopened before acceptance.

The checked-in contract and generated evidence bind the application to the retained v127 ruleset and v132 package release, registry digest, 60-operation matrix, protocol limits, retained numbered artifact laws, living-subject authority, profile/economy showcases, and native-capture/PBI-authorship rules. Twin output is non-authoritative; factual memory cites admitted events; multi-subject effects are atomic; and bearer transfer preserves subject identity while revoking the former owner.

```bash
pnpm receiz:check
pnpm receiz:doctor
```

### MCP operator surface

Run the pinned MCP server from an MCP-capable agent host:

```bash
pnpm exec receiz-mcp
```

Public reads do not require a bearer token. Authorized delegated operations require a scoped Receiz credential supplied to the MCP process. MCP packages must stay out of browser and application bundles. See [`docs/MCP.md`](docs/MCP.md) for the nine artifact tools, 37 living-subject tools, and credential boundary.

### AI-native repository operations

The [`ai-skills`](ai-skills) directory contains installable, versioned procedures for agents working in this codebase:

- `wildz-builder-skill` preserves custody, continuity, append-only history, and deterministic projections.
- `wildz-market-operator-skill` governs bearer ownership and capability-gated market work.
- `wildz-release-skill` enforces package, digest, artifact-law, conformance, verification, and release parity.

These skills make the repository teachable to an agent without turning the agent into a source of truth. See the [AI skills guide](ai-skills/README.md).

## Local, live, and offline boundaries

Wildz adds no external application database. Owner-scoped continuity is retained in browser IndexedDB; durable public, world, social, and economy state depends on configured Receiz rails.

| Surface | Local development | Configured live environment | Offline |
|---|---:|---:|---:|
| App shell and local verified owner state | Yes | Yes | Previously installed state only |
| Previously visited public profiles/cards | Yes | Yes | Readable from the allowlisted cache |
| Identity/Vault verification | Fixture and local flows | Yes | Artifact-dependent; no remote continuation |
| Live world and social presence | No durable claim | Yes | No |
| Publication and public projection writes | Fail closed | Capability required | No |
| Listing, trade, transfer, payment, settlement | Fail closed | Every required capability and proof required | No |

V121 exposes direct bearer transfer preview, instrument issue, inspection, claim, cancellation, and status. Wildz uses those surfaces only with genuine scoped capabilities and still independently verifies the complete returned artifact. Marketplace listing/payment settlement remains unavailable wherever its separate conditional market append is absent; the app never substitutes IndexedDB, process memory, a bearer receipt, or checkout success for settlement authority.

## Repository map

| Path | Purpose |
|---|---|
| [`app`](app) | Next.js pages, public routes, and API route handlers |
| [`src/features`](src/features) | Identity, world, games, market, profile, shell, and PWA product modules |
| [`src/lib/receiz`](src/lib/receiz) | Receiz adapters, artifact custody, sessions, repositories, verification, and publication |
| [`tests`](tests) | Contract, game, continuity, PWA, market, and release test files |
| [`ai-skills`](ai-skills) | Agent-readable build, market, and release doctrine |
| [`docs`](docs) | Architecture, Receiz boundaries, interoperability, and release evidence |
| [`scripts`](scripts) | Release gate, doctor, checker, conformance support, and secret scanning |

## Release status

Wildz **14.0.0** uses installed worker `v14.0.0-r1` and the coordinated Receiz `132.0.0` toolchain. See the [release notes](docs/release/v14.0.0.md), [complete source ledger](docs/release/v14.0.0-ledger.md), [test results and limits](docs/release/v14.0.0-qualification.md) and [v132 integration record](docs/release/receiz-v132-integration.md).

Read the [v12.0.0 release notes](docs/release/v12.0.0.md), [v11.0.0 release notes and complete source ledger](docs/release/v11.0.0.md), [v10.1.0 release notes and complete post-v10.0.0 commit ledger](docs/release/v10.1.0.md), [v10.0.0 release recap](docs/release/v10.0.0.md), [v128 integration evidence](docs/release/receiz-v128-integration.md), [game-image verification boundaries](docs/game-image-export-verification.md), and [changelog](CHANGELOG.md).

## Build your own Receiz-native product

Use this repository when you want to study a complete vertical product rather than a minimal SDK call. A disciplined fork should:

1. Replace the Wildz product domain while keeping Receiz calls behind a narrow adapter.
2. Declare features and authority in `receiz.app.json`.
3. Treat carried proof as untrusted until the SDK verifies the complete artifact.
4. Keep MCP and agent actions below the same capability and confirmation gates as human actions.
5. Add domain tests before expanding a canonical mutation surface.
6. Make `pnpm release:check` a required branch and release gate.

The [architecture guide](docs/ARCHITECTURE.md) identifies the extension seams and non-negotiable authority rules.

## Contributing and support

**Gameplay performance is a release requirement.** Read the [gameplay baseline and regression checks](docs/performance/gameplay-baseline.md) before changing startup, history processing, workers or background tasks.

Wildz is open for rigorous contributions. Start with [`CONTRIBUTING.md`](CONTRIBUTING.md), use [`SUPPORT.md`](SUPPORT.md) for help, and follow [`SECURITY.md`](SECURITY.md) for private vulnerability reporting. Participation is governed by [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

## Provenance and license

Wildz includes code derived from [`kojibai/Receiz-commerce`](https://github.com/kojibai/Receiz-commerce) at commit [`fb366506e218d82ecac20c60bc74c5977627713e`](https://github.com/kojibai/Receiz-commerce/commit/fb366506e218d82ecac20c60bc74c5977627713e). The fork relationship, retained license obligations, and Wildz-specific composition are recorded in [`NOTICE.md`](NOTICE.md).

Released under the [MIT License](LICENSE).

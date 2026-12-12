# From the trail to the Card Vault · 12 December 2026

## What changed

A new companion arrives on the same two-sided card the explorer can revisit. The reveal borrows its light and enamel colors from the creature. Dragging left or right turns the card under the finger. A small movement settles back, vertical motion scrolls the dossier, and button, keyboard and tap input remain available. The front and back stay opaque through the turn. The new edge follows the hinge, while the creature and the foil respond to the point of contact. A close-up makes the card readable on short screens. Replay restarts the lighting without rebuilding the card.

## Source boundary

The earlier capture component mounted a static face. The shared flipper also hid the face at the start of a turn. WildsCaptureReward now passes the exact encounter asset and condition through WildsCardScene. It defers the dossier until the first turn and calls the same owner-specific export handler as the Vault on demand. The reward creates no public QR, extra authority or readiness gate. The capture checkpoint, publisher and custody path stay in place.

The local sealed object and its verified carried continuity govern every view under the Receiz source and history laws. The field and home read the admitted roster and current creature history projection. The collection index reads current forms. It cannot infer a missing stage from an old portrait. Growth compares linked revisions, with prior artwork only for a matching prior source. None of these displays can grant discovery, change ownership, rewrite history or replace retained media.

## Phase ledger

- Gameplay systems use temperament, bond, injury and rest to tune companion distance and speech. A trail suggestion rechecks current site access and the active route. A matching arrival clears that suggestion. The player remains in control.
- Movement uses staggered foot settling after travel. Player speed and the existing physics engine, timestep and collider rules are unchanged. Two residents can greet and pace near home on tested, reversible lanes. Rain and recovery keep them closer.
- AAA graphics use the existing water surface for contact rings and local fish reactions. Wildlife braces against wind and rain, with neighboring reactions and relief under existing cover. This does not assign animals new destinations.
- UI adds family completion, a one-away filter, direct stage selection and a replayable transformation with actual gains and learned abilities. Linked injury and recovery events appear in growth history.
- Debug/profile work reuses roster projections and defers search work. Pointer movement writes CSS properties on the current scene. No network or render loop was added for turning the card.
- QA/release used an isolated production preview with synthetic owners. Browser observations below use Playwright in Chrome. Physical iOS, PWA installation, CI and live service behavior remain unqualified.

## Collection measurements

Nine-run Node medians in milliseconds for 12,001 independently sealed synthetic cards, from `scripts/benchmark-collection-guide.mjs`. The inputs were already in memory. These measurements exclude admission, persistence, UI painting and device startup.

| Operation | Before | After |
| --- | ---: | ---: |
| Crew index | 1.095 | 0.678 |
| Last page | 0.013 | 0.008 |
| First search | 10.213 | 7.418 |
| Refined search | 1.905 | 0.638 |
| Sort by bond | 4.671 | 2.383 |
| New guide and ID list | — | 0.615 |

## Local browser evidence

- Mobile and desktop screenshot widths included 280, 320, 390, 568, 844, 1024 and 1280 pixels for the reward. The outer halo extends beyond the panel and is clipped. Buttons were checked by center hit testing. Reduced motion hides the lighting replay. The HUD does not scroll.
- With external and API requests blocked, the fixture rendered a V3 capture. The owner PNG renderer produced a card whose complete current digest matched after `extractVerifiedWildzCards`. Checking the base PNG alone gave a different digest because the living revision travels in the bound append. This checks the image round trip, not device share sheets or a signed-in owner export.
- Touch input on the card checked both directions, short drags, cancellation, taps and vertical scrolling. Capture and growth screenshots are under `output/playwright/alive/`. The evolution replay, new ability, growth history, reduced motion and continue action were checked across six viewport sizes.
- At 390 and 844 pixels SealCub offered a site 24 m east. The tracker opened and cleared. At 320 pixels the animal encounter took priority, so no route button appeared. The three local speech scheduling observations were 10.2, 7.3 and 14 ms respectively. These exclude speaker output latency. The home fixture showed two moving residents and respected reduced motion.
- Console review separated intentionally blocked atlas and multiplayer reads and a missing scratch favicon from JavaScript page errors. The WebGL canvas pixel and timing observations use a browser viewport, not physical device measurements.

### Campaign handoff and movement

In the full PlayCampaign fixture the active companion was SealCub while the new reward was Ledgerfox. A touch swipe opened the back, expanding the offline proof kept the back visible, and Open Card Vault selected the matching full digest. Swiping in the Vault also worked. Reloading the synthetic checkpoint presented the same digest. The injected fixture navigation intercepted the first close attempt after reload. With only that test toolbar hidden, the close button dismissed the reward and restored the movement pad. This is a fixture checkpoint replay, not a live account recovery test.

The Chrome canvas measured 390 × 844 CSS and drawing-buffer pixels. Each run sampled six directional presses after startup. The measurement ends at the first observed change in the ground position, before physical display latency.

| Cards | Navigation to scene | Press to motion | Frame p95 | Frames over 50 ms | Draw calls | Triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 357 ms | 15.2–18.3 ms | 16.67 ms | 0 of 358 | 82 | 112,571 |
| 501 | 1,184 ms | 15.8–17.5 ms | 16.67 ms | 0 of 358 | 83 | 113,865 |

Both runs used 62 geometries and 19 textures. The larger fixture constructs and seals 500 extra cards during startup, so the observed delay includes fixture generation. These samples do not establish startup or gameplay latency for a real account holding tens of thousands of creatures.

## Skill-loading ledger

The Three.js game director, gameplay systems, AAA graphics builder, game UI designer, debug profiler and QA release workflows informed this pass. The 3D generator, image generator and audio generator references informed the reuse decision.

## External asset sourcing

Credential probe output

```text
TRIPO_API_KEY=
GEMINI_API_KEY=
ELEVENLABS_API_KEY=
```

Chosen sources use no external assets. Hero/player and companion rigs use existing procedural models. World/sky/background use the existing Kai scene. Materials/textures/decals use existing surfaces, foil and palette inputs. The existing proof-derived voice stays available offline.

## Reference ledger

Loaded skill and reference paths relative to the Codex skills directory follow.

- threejs-3d-generator/SKILL.md
- threejs-aaa-graphics-builder/SKILL.md
- threejs-audio-generator/SKILL.md
- threejs-debug-profiler/SKILL.md
- threejs-game-director/SKILL.md
- threejs-game-ui-designer/SKILL.md
- threejs-gameplay-systems/SKILL.md
- threejs-image-generator/SKILL.md
- threejs-qa-release/SKILL.md
- threejs-gameplay-systems/references/gameplay-workflows.md
- threejs-gameplay-systems/references/physics-engine-selection.md
- threejs-aaa-graphics-builder/references/visual-scorecard.md
- threejs-aaa-graphics-builder/references/implementation-blueprint.md
- threejs-aaa-graphics-builder/references/model-recipes.md
- threejs-aaa-graphics-builder/references/render-recipes.md
- threejs-aaa-graphics-builder/references/checklists/aaa-game-quality-gate.md
- threejs-aaa-graphics-builder/references/checklists/aaa-visual-scorecard.md
- threejs-game-ui-designer/references/ui-patterns.md
- threejs-game-ui-designer/references/checklists/game-ui-quality.md
- threejs-game-ui-designer/references/checklists/hud-readability.md
- threejs-game-ui-designer/references/checklists/responsive-ui-fit.md
- threejs-game-ui-designer/references/checklists/mobile-input.md
- threejs-debug-profiler/references/debug-profile-checklists.md
- threejs-debug-profiler/references/checklists/mobile-input.md
- threejs-debug-profiler/references/checklists/scene-debugging.md
- threejs-debug-profiler/references/checklists/performance-profile.md
- threejs-qa-release/references/qa-release-checklists.md
- threejs-qa-release/references/checklists/visual-verification.md
- threejs-qa-release/references/checklists/playtest-qa.md
- threejs-qa-release/references/checklists/release.md
- threejs-3d-generator/references/api-notes.md
- threejs-3d-generator/references/threejs-integration.md
- threejs-3d-generator/references/image-generator-workflows.md
- threejs-audio-generator/references/audio-workflows.md

## Visual scorecard

Local review on a 0–3 scale. Scores reflect the observed stylized presentation.

| Category | Before | After | Evidence |
| --- | ---: | ---: | --- |
| Art direction | 2 | 2 | Palette from each companion with the existing metal frame |
| Hero/player | 2 | 2 | Staggered foot settling and individual companion posture |
| Obstacles/enemies | 2 | 2 | Wildlife exposure responds to nearby shelter |
| Rewards/interactables | 1 | 3 | Live tilt, two-sided swipe, proof inspection and Vault handoff |
| World/environment | 2 | 2 | Home routines and accessible trail suggestions |
| Materials/textures | 2 | 2 | Existing foil plus finger-directed highlights |
| Lighting/render | 2 | 2 | Enamel halo around the reveal and sharper resting card type |
| VFX/motion | 2 | 2 | Reversible drag, water contact and reduced-motion path |
| UI/HUD | 2 | 2 | Portrait, landscape, close-up and fixed controls |
| Performance evidence | 2 | 2 | Search, frame and interaction checks with synthetic owners |
| Average | 1.9 | 2.1 | Local observation only |

Automatic failures checked included hidden controls, accidental touches on the proof, blank faces mid-flip and horizontal clipping of stats. The smallest card now gives each of the five stats an equal column. Long backs scroll separately from the HUD.

## Qualification

The local release check passed during development, including architecture lock, Receiz conformance, typecheck, lint, secret scan, production build and doctor. Warnings included unused directives in scratch directories and webpack chunk and worker warnings. The final test rerun passed 4,914 tests with one skipped v127 case. The final narrow-card spacing adjustments were built in the isolated browser preview. The release check and subsequent checks ran at different points in the edits. No commit, remote CI, deployment, production account transfer or live verification was performed.

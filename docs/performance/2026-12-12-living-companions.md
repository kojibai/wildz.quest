# Companions on the trail · 12 December 2026

## What the explorer sees

A following companion can point out a nearby animal, an accessible trail,
a storm, or the aftermath of a local event. Its gaze moves from the clue
back toward the explorer. A change in injuries, rest or stage can draw a
different response. A shared place can bring back a memory. The dark
caption borrows the creature's accent and stays readable with sound off.
Speech uses short authored lines selected by local observations.

A saved personal name can appear during a reunion or a thank you. The
Twin also answers a direct question about the explorer's name locally.
The default explorer name, handles and account identifiers are excluded.
The personal address is transient, scoped to the current explorer and
excluded from prompts and signed exchanges. The field voice switch is
session-local. Master volume, effects volume and mute all apply.

## Source boundary

The previous path performed speech in CreatureConsciousnessPanel. The
world actor only displayed its label. WildsFieldCompanion now observes
the active actor's admitted condition, the same projected world, current
fauna contact and the explorer's existing, bounded journey journal.
It reads site access before suggesting a route. An observation never
grants a discovery, reward or evolution. The observation window and
cooldowns are disposable. Nothing here waits for an external read.

The Receiz source authority and proof-object history continuity laws and
RECEIZ_FIRST_ENGINEERING.md apply. The campaign still admits held cards
through its existing custody boundary. Family links and milestones use
the carried revisions and currentCreatureHistoryProjection. Creature
voice identity is derived in one place from the existing fingerprint.
No seal, importer, history append, transfer, synchronization or media
format changes are required. Cold-reopen tests cover voice identity,
lineage, recovery and evolution while retaining the original source.

## Phase ledger

- Gameplay systems use a 300 ms observation interval while eligible, an
  ordinary pause of about 25–44 seconds between remarks, a longer pause
  for repeating a topic and three minutes between volunteered uses of a
  name per active companion session. An urgent cue can arrive earlier.
  Hidden play, battle, work, hunting and open command panels suspend
  commentary. The existing physics engine, movement timestep and
  collider rules continue to determine travel.
- AAA graphics work connects gait to footing, wildlife to passing
  motion and the water wake to swim depth. Foliage, rain and companion
  reactions share scene weather. Moonlight uses the existing hemisphere
  light. Expression, gesture, injury and voice energy drive the actor.
- UI work includes Crew search by traits, family and care, recorded
  relatives, home visitors, battle cues, card milestones, and the
  sound panel. Crew retains its search when returning from a family card.
- Debug/profile measurements use Chrome and local production fixtures.
  The active-play fixture hides its test navigation for screenshots.
  API and external reads were deliberately blocked for field speech.
  Expected failed network requests appear in the console. No uncaught
  page error or shader error appeared in the three speech runs.
- QA/release uses the repository checks plus real pointer input on
  the local fixtures. The screenshots and timings here describe local
  Chrome. Device audio output, physical iPhone, installed PWA, CI,
  deployment and live accounts remain unverified.

## Audio and canvas evidence

The field uses the game's unlocked Web Audio context and compact local
voice synthesis. The Vault retains its long-form voice options. The
measure below runs from voice-stream creation to first audio scheduling.
It excludes observation, browser gesture unlock, hardware and output delay.

| Viewport | Observation | Audio scheduling | Draw calls | Triangles |
| --- | --- | ---: | ---: | ---: |
| 390 × 844 | Mountain pass | 15.6 ms | 94 | 109,897 |
| 1280 × 800 | Hare | 7.3 ms | 122 | 172,753 |
| 320 × 568 | Ruins on the shore | 11.7 ms | 74 | 73,118 |

Opening Crew dismissed the active line. Disabling Companion voice or
muting all sound kept captions visible with zero voice scheduling events.
Offline Twin input returned the first name Ari for the fixture Ari Sky.
The next three replies omitted the name. The two secret greeting turns
used the same gesture.

The Crew fixture showed 12 of 76 entries, followed a child to a parent
and back, and retained the family query. In the battle fixture, 24
reserve choices were mounted before filtering to Reserve 9999. The card
showed 24/100 vitality and an injury, then 100/100 with a healed mark at
camp. A stage change appeared on the evolved card. The memorial card
offered no recovery action.

## Movement measurements

Six directional inputs at 390 × 844 measured the time from pointer down
to the first sampled change in the world transform. During other local
checks one 1-card run showed a 270 ms first movement and a 293 ms long
task. The 501-card run recorded a 120 ms task. The cause was not isolated.
A repeat with long animation frame instrumentation produced the following
results. Both runs used a 390 × 844 pixel canvas.

| Fixture | World visible from navigation | Pointer to sampled movement | Frame interval p95 | Frames over 50 ms |
| --- | ---: | ---: | ---: | ---: |
| 1 card | 374 ms | 13.3–24.4 ms | 16.67 ms | 0 of 359 |
| 501 cards | 1,421 ms | 13.1–16.3 ms | 16.67 ms | 0 of 361 |

The larger roster took longer to initialize. These short runs do not
establish a zero-latency guarantee. The reserve search fixture and the
movement fixture have different purposes and sizes.

## Sound and HUD

The original 320 pixel layout anchored the sound panel to the second
column. The right side extended beyond the viewport, and the action
cluster intercepted taps. The new layout uses the rail as the anchor
on narrow phones and two columns in short landscape. Only an oversized
open sheet can scroll. The page and gameplay controls retain their
positions. The caption follows the projected actor with a constrained
tail on small screens.

## Skill-loading ledger

The Three.js game director coordinated the gameplay systems, AAA
graphics builder, game UI designer, debug profiler and QA release
workflows. The 3D generator, image generator and audio generator
guidance also informed asset sourcing.

## External asset sourcing

Credential probe output

```text
TRIPO_API_KEY=
GEMINI_API_KEY=
ELEVENLABS_API_KEY=
```

Chosen sources used no external assets. The hero/player and creatures
reuse the game's rigs, genome projections and expression surfaces.
World/sky/background reuse the existing Kai scene. Materials/textures/decals
reuse in-game surface assets and shader inputs. The offline-only field
audio path uses the held voice signature. This preserves individual
appearance and voice across gameplay and the Vault.

## Reference ledger

The following skill files and references are relative to the local
Codex skills directory.

- `threejs-3d-generator/SKILL.md`
- `threejs-aaa-graphics-builder/SKILL.md`
- `threejs-audio-generator/SKILL.md`
- `threejs-debug-profiler/SKILL.md`
- `threejs-game-director/SKILL.md`
- `threejs-game-ui-designer/SKILL.md`
- `threejs-gameplay-systems/SKILL.md`
- `threejs-image-generator/SKILL.md`
- `threejs-qa-release/SKILL.md`
- `threejs-gameplay-systems/references/gameplay-workflows.md`
- `threejs-gameplay-systems/references/physics-engine-selection.md`
- `threejs-aaa-graphics-builder/references/visual-scorecard.md`
- `threejs-aaa-graphics-builder/references/implementation-blueprint.md`
- `threejs-aaa-graphics-builder/references/model-recipes.md`
- `threejs-aaa-graphics-builder/references/render-recipes.md`
- `threejs-aaa-graphics-builder/references/checklists/aaa-game-quality-gate.md`
- `threejs-aaa-graphics-builder/references/checklists/aaa-visual-scorecard.md`
- `threejs-game-ui-designer/references/ui-patterns.md`
- `threejs-game-ui-designer/references/checklists/game-ui-quality.md`
- `threejs-game-ui-designer/references/checklists/hud-readability.md`
- `threejs-game-ui-designer/references/checklists/responsive-ui-fit.md`
- `threejs-game-ui-designer/references/checklists/mobile-input.md`
- `threejs-debug-profiler/references/debug-profile-checklists.md`
- `threejs-debug-profiler/references/checklists/mobile-input.md`
- `threejs-debug-profiler/references/checklists/scene-debugging.md`
- `threejs-debug-profiler/references/checklists/performance-profile.md`
- `threejs-qa-release/references/qa-release-checklists.md`
- `threejs-qa-release/references/checklists/visual-verification.md`
- `threejs-qa-release/references/checklists/playtest-qa.md`
- `threejs-qa-release/references/checklists/release.md`
- `threejs-3d-generator/references/api-notes.md`
- `threejs-3d-generator/references/threejs-integration.md`
- `threejs-3d-generator/references/image-generator-workflows.md`
- `threejs-audio-generator/references/audio-workflows.md`

## Visual scorecard

Subjective active-play review on a 0–3 scale. The comparison is with
the early field prototype, including its white speech balloon.

| Category | Before | After | Evidence |
| --- | ---: | ---: | --- |
| Art direction | 2 | 2 | Dark jade speech with a small creature accent |
| Hero/player | 2 | 2 | Creature gestures and a returning glance |
| Obstacles/enemies | 2 | 2 | Anatomy-specific cues in battle |
| Rewards/interactables | 2 | 2 | Tappable family and milestone details |
| World/environment | 2 | 2 | Local wildlife, weather and shoreline reactions |
| Materials/textures | 2 | 2 | Water disturbance tied to swim depth |
| Lighting/render | 1 | 2 | Softer moonlight, with deep shadows still visible |
| VFX/motion | 2 | 2 | Gait, attention and voice-driven mouth movement |
| UI/HUD | 1 | 2 | Measured button access in portrait and landscape |
| Performance evidence | 1 | 2 | Frame, movement, audio and draw measurements |
| Average | 1.7 | 2.0 | Local stylized presentation |

Automatic failures found in the first review included clipped sound
controls and a partially covered status message. Remaining checks include
physical safe areas, long names and long localized messages at larger
text sizes. Further work should profile the first input on a cold phone,
check facial contrast under night lighting and listen to the field voice
through mobile speakers before making a showcase claim.

## Local checks

The local release check passed with 4,897 tests and one skipped v127
offline sealing test. The build reported chunk-cycle and web-worker
dependency warnings. Six lint warnings came from generated temporary
copies. After the final HUD adjustments, type checking, focused lint
and 79 targeted tests passed. Local Receiz doctor reported missing
environment configuration for live API, checkout and webhooks. No live
qualification follows from these local checks.

## Responsive checks

Chrome desktop and mobile viewport tests used active play in the
production fixture. All four sliders, both switches and the close
button were reachable at 12 sizes spanning 280 × 480 through
1280 × 800. At 320 × 260 only the sheet scrolled, by 115 pixels.
Escape and a tap outside the sheet closed it. The voice switch stayed
off across 14 viewport changes with the panel open. Hit testing
confirmed all seven targets at every stop in that rotation sequence.
The final routine message positioning was checked as a CSS override
against the rebuilt fixture across eight viewport sizes. Local
screenshots are under output/playwright/alive, including sound-320x568,
sound-568x320, hud-320 and hud-568.

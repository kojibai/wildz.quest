# Mobile gameplay panels · 12 December 2026

## Scope and source boundary

The starting point was 5f42f0a2. Crew and Living Story both used first-mount
dynamic imports. On the local production fixture the code arrived within
32 ms of a click, but content appeared roughly 300 ms later. Crew also
indexed every name on open, then searched and sorted again on each page
change. A compact Vault of 501 cards produced 126 separate page buttons,
and its initial grid page could disagree with the selected card.

The source boundaries in RECEIZ_FIRST_ENGINEERING.md and the Receiz
source-authority and proof-object history continuity laws apply. The
campaign still projects admitted home companions through canOperateWildzCrewCard.
WildsInventory consumes the existing inventory, order and detail selection
contracts. The artwork and speech changes read the existing projections
of admitted cards. Training and evolution use the individual's progress
and existing history append path. Proof formats, authority, custody,
import, persistence and synchronization are unchanged. No backend check gates a
locally held creature. Crew remembers only query, filter, sort and page
for the current explorer within the campaign. It resolves those controls
against current eligible cards. Journal reads remain on demand and scoped
to the current owner, card and proof digest.

## Changes and tradeoffs

- The existing background runner requests panel code after the visible
  world draws. The existing prewarmed panel loader deduplicates concurrent
  requests, keeps a cold mount stable and allows another attempt after a
  failed background request. This shifts some bytes earlier in the session.
  A tap before warmup can still require a module download. Closed playtest
  tools no longer mount with the story.
- Crew opens directly on the admitted collection. Search normalizes text
  on demand. Paging slices a sorted result and renders at most 12 portraits.
  Trail Pack considers the first 13 candidates for 12 slots after excluding
  the unique leader. The Vault skips building search strings on an empty
  query, tracks the selected card on open, and offers direct page selection.
- Shared command sheets use an immediately visible surface, a 44 px close
  target, native inputs and one scrolling region. The existing focus trap,
  drag handle and swipe controls remain. Live body data stays visible while
  background explanations expand on request. No additional 3D scene,
  render loop, image download, or postprocessing effect was added.

## Method

Desktop Chrome on loopback with an isolated production build of the player
gameplay fixture. External reads and API routes were deliberately blocked.
The fixture used one card or a synthetic 501-card collection. The checks
included an imported building. Test controls were hidden for screenshots.
Times start at the click event and end on the first animation frame with
the Crew search input or the story content present. Each of four fresh
page runs allowed 2.1 seconds after the Crew trigger appeared. The sequence
was 390 × 844 with one card, then 390 × 844, 1280 × 800 and 390 × 844
with 501 cards. The target was under 50 ms after warmup on this fixture.
These are small local samples of content availability. They do not measure
touch hardware, first photon, network latency or sustained phone performance.

## Additional measurements

| Warm panel | Previous median | Current median | Current samples in ms |
| --- | ---: | ---: | --- |
| Crew | 330 ms | 32.5 ms | 18, 43, 32, 33 |
| Living Story | 332.5 ms | 32 ms | 32, 32, 24, 32 |

Neither warmed panel needed a click-time module download. During movement
the 390 × 844 fixture recorded 374 frames with one card and 360 with 501.
Both runs had a 16.67 ms 95th percentile interval and no gap over 50 ms.
Eight sheets were checked at 320 × 568, 390 × 844, 844 × 390 and 1280 × 800
with 501 cards. No horizontal overflow or uncaught page errors were observed.

In a separate Crew-only stress check, 24,001 entries made from three
fixture records with distinct test IDs took 40.22 ms in a single sample
including list creation and two animation frames. Page one rendered 12
entries and page 2,001 rendered one. The habitat filter returned 8,001.
This excludes admission, loading and proof verification of real collections.

With search set to Grove and name sorting, a Node comparison of the old
selection path and the new already-selected page slice returned the same
cards on 40 successive pages. After four warmups the median selection
cost went from 0.58 ms to under 0.01 ms at 501 records and from 12.9 ms
to under 0.01 ms at 10,000. This measures JavaScript paging only. Changing
the search, sort, roster or eligibility can still require a full scan.

The populated movement benchmark measured median lookups of 0.010 ms for
10,000 homes and 0.016 ms for 10,000 sites. The offline roster benchmark
measured 544 ms for a first reopen with 501 admissions and a median of
97 ms for repeat reopen. These are separate CPU fixtures. The latter
still has cloning and hashing costs. No verification step was removed.

## Companion continuity

The original subject stays the source of identity. The current history
projection supplies growth, vitality, injuries and repaired scars. Earned
travel and bonding events light the portrait. The same injury keeps its
side and angle as it heals. The local journey tests compare cold reopened
cards, thumbnails, exported SVG, voice identity and actor expressions.
The training check takes one of two same-family discoveries through nine
bond moments, level four and stage two while preserving its sibling.

The scoped visual review rated portrait continuity 1 before and 2 after
on a 0–3 scale. The 3D actors now carry more individual details into play.
The result is still stylized, and field geometry and collectible artwork
remain different renderers.

## Voice measurements

The existing signature and birth temperament select a deterministic blend
of two bundled voice sources. Innate build, cadence, emotional openness,
earned familiarity, growth, injury, fatigue and recent care shape delivery.
Changing delivery never rewrites the text, signature or history. The local
worker prepares on speech intent. An open conversation can retain up to six
unconditioned PCM phrases, each at most 384,000 bytes. Playback applies current
expression to a copy. Muting or leaving drops the cache and cancels speech.
There is no roster-wide preparation or new gameplay loop.

In a Chrome production fixture, three signatures spoke “I remember our
first walk. Shall we go again?” through the real playback module. All seven
turns scheduled audio and produced mouth motion. The compact synthesizer
scheduled in 20.7 ms. New 24 kHz mono Kokoro WASM phrases took 3,587–3,885 ms
to first scheduling, missing the 300 ms target. Repeats for the same creature
took 0.8–1.0 ms, including changes in condition. Timings begin at first text
and exclude the 12 ms Web Audio scheduling lead, device output latency and
time to author the response. The compact voice sounds more synthetic and
creatures sharing a base speaker can still sound related.

After the service worker cached the shell and voice assets, network-disabled
reloads scheduled a new neural line in 4,262 ms and 3,903 ms. This exercised the offline
renderer in Chromium. Installed iOS and physical device audio remain untested.
The fixtures used local assets only. No third-party generation service was used.

The existing audio path uses a gesture to unlock Web Audio and resumes it
before scheduling. Lines play once through the creature volume and tone
controls. The test comparison in `output/playwright/world-audit/comparison.wav`
contains three takes of the first sentence (5.2 s total, mono 16 kHz WAV).
It is an inspection copy with initial pitch and speed, before final Web
Audio filtering and phrase automation. The three test signatures used the
same primary speaker. The bundled voices are `am_michael` and `af_heart`.
No new media enters the shipped game. Visual review captures in that same
local folder include `lifetime.png`, `actors-final.png` and `new-crew-390.png`.

The asset credential probe returned blank status fields. No availability
or license assumptions were made from that output.

```text
TRIPO_API_KEY=
GEMINI_API_KEY=
ELEVENLABS_API_KEY=
```

## Review references

| Review area | References used |
| --- | --- |
| Three.js debug profiler | debug-profile-checklists, scene-debugging, performance-profile, mobile-input |
| Three.js game UI designer | ui-patterns, game-ui-quality, hud-readability, responsive-ui-fit, mobile-input |
| Three.js QA release | qa-release-checklists, playtest-qa, visual-verification, release |
| Three.js AAA graphics builder | visual-scorecard, implementation-blueprint, model-recipes, render-recipes, aaa-game-quality-gate, aaa-visual-scorecard |
| Three.js 3D generator and image generator | procedural-model-quality, material-lighting-quality, performance-safe-visual-detail |
| Three.js audio generator | audio-workflows, Receiz v120 creature voice and v121 offline acoustic renderer, vault-neural-voice-intent-pressure |
| Browser | Playwright CLI and the local gameplay fixture |
| Receiz | Installed SDK, MCP server and AI skills 129.5.0, project engineering law, source and proof continuity laws |

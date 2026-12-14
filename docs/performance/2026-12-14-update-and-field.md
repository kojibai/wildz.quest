# Field play and the Wildz update control

Local qualification on 14 December 2026.

## What drives each change

- The existing PWA controller owns the waiting worker, the preserve event and the reload. The control shows Apply update, Applying, then Update applied on successful activation. If activation throws it says Refreshing. It defers Install Wildz while an update is available. The control adds no timer, request, sound or pre-reload delay.
- The existing vertical traversal state supplies depth and clearance. Local water volumes supply current direction and strength. Outside those volumes, a little wind-driven drift fades with depth. The companion and bubbles read the same sample. It never steers the explorer.
- Field attention uses the active companion's admitted journey, position, condition and nearby sites. A meeting followed by building, camping or making a home can prompt a recollection at that place. A dive can recall a water discovery. Changes of travel mode cancel obsolete speech. Existing timing, voice signature and custody remain in place.
- The quality governor counts slow samples in the existing circular window. At least 96 slow frames out of 120, a slow mean and a slow current frame allow one step down, subject to the existing cooldown. The existing healthy-frame recovery and maximum quality still apply. Hidden frames stay excluded.
- Wayfinder Hollow uses a north-pointing compass and district lamps. The Arena of Echoes uses folded standards and spectator sections. Encounter placement details use each retained site seed and local ground. No new site, building, identity, history or economy record is created.

## Physical and visual checks

At (72, 40) the level terrain was 0.08 m but the added ridge reached 2.373163 m. The mountain field now caps added relief at the Wayfinder apron, so the renderer and walking surface share the correction. Flat coplanar rock quads give way to the existing paving and terrain. A first attempt affecting every landmark also flattened an unrelated climb. The change was narrowed to the settlement and the original mountain tests pass unchanged.

The compass has upward normals and a longer north point. The standard fits the gate span and clears the passage. The crowd uses one instanced geometry, lamps and signal shards use instance colors, and bubble highlights share one small data texture in the existing points draw. New disposable geometry and texture resources are released on unmount. Reduced motion suppresses the glint and spinner rotation, stops bubble and ecology animation, and suppresses bubble commentary.

## Browser replay

Use the development fixture at `/test-fixtures/player-gameplay` with `?route=swim`, `?route=hollow` or `?route=echoes`. The grey test controls at the top belong to the fixture. Local Playwright artifacts are in `output/playwright/` and are excluded from Git.

- In Chromium, descend from 2.1 m to the 5.2 m limit with Ledgerfox, then rotate to landscape. Check the separate depth and travel labels. See `immersed.png` and `dive-landscape.png`.
- Approach the town on foot and check the arena from inside. See `places-hollow.png`, `hollow-step.png` and `places-echoes.png`. A development hot refresh invalidated the prepared runtime during edits. Fresh scene loads and the walking and dive replay finished without browser errors.
- The 390 × 844 submerged replay recorded 659 requestAnimationFrame intervals over 22 seconds. Median and p95 were both about 33.33 ms. This measures the local browser's callback cadence. It cannot establish GPU time, a before/after speedup, battery drain or sustained device performance.
- With a simulated waiting worker, check the control against buttons, travel labels and the toast at 320 × 568, 375 × 667, 390 × 844, 440 × 956, 568 × 320, 667 × 375, 844 × 390, 768 × 1024, 1024 × 768 and 1280 × 800. Heights ranged from 44 to 48 CSS pixels. Reduced-motion keyboard activation sent one update message and emitted the preserve and pre-reload events. See `update-after-390.png` and `update-applying.png`.

## Review references

Used the game UI guidance in `ui-patterns.md` and the game UI quality, HUD readability, responsive fit and mobile input checklists. Used the gameplay workflows, physics engine selection, scene debugging and performance profiling guidance to retain the existing movement simulation and bound frame work. Source review covered the installed Receiz SDK, MCP and AI skills contracts and the source authority and proof history continuity laws. No proof, custody, storage, settlement or synchronization format changed.

## Production build on loopback

The dev server sends no-store for the shell, so worker installation must be exercised against the production build. An initial production run kept showing Applying even though the waiting worker received the activation message. With the live atlas and heartbeat removed from the worker's fetch handling, repeated handoffs completed with both requests still enabled. These two same-origin calls now use normal browser networking. They retain the original method, request body, credentials and cache policy. Navigations still use the offline fallback.

The first offline screenshot had plain arena paving and lost material detail on the explorer. Only the forest floor was cached. The worker now admits the five other shipped WebP surface files on first use. Unrelated images and private API results stay outside this allowlist.

To reproduce on loopback, start an isolated browser profile on the local worker script. Register that worker with a previous release query and wait for activation. Visit the game root, let it register the current build and click Apply update. Check that the active URL changes, the waiting slot clears, the same companion returns and the prompt disappears. Go offline and open the root in a fresh tab with the same storage. Compare the stage, player and companion in `update-real.png`, `update-reloaded.png` and `update-offline.png`.

The two release URLs in this test run the revised worker code. The result does not guarantee the first handoff from an older installed worker that still intercepts the presence requests. Testing used an isolated local player. The local server lacked a connected wallet and remote profile. Those reads were unavailable and the held companion still rendered. No external purchase or deployment was performed.

On the final local build, the worker changed and navigation began 1,097 ms after the automation started the click. That interval excludes the subsequent game load. Atlas and the session heartbeat both returned HTTP 200 directly from the network. The real update control cleared the sampled controls, travel readouts and toast at all ten sizes. The offline tab received the root from the worker with HTTP 200 and displayed Asamyma, the same explorer and textured arena. The compact offline notice used the update slot, clear of Messages.

The full local suite passed 5,134 tests with one existing v127 offline sealing test skipped. Production build, type check, changed-file ESLint, Receiz architecture lock, checks and conformance, and secret scan passed. The build still reports dependency expression and circular chunk warnings. Physical phone battery and sustained frame pacing, CI, deployment and live verification were outside this local run.

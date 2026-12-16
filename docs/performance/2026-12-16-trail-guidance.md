# Companion guidance and conversation timing · December 16, 2026

## What to try

Start with a fresh explorer and tap Talk. Ask “How do I start a fire?” Open the Foraging Satchel, gather kindling and close it. Ask “And then?” Build the bonfire on dry ground and ask “What now?” Light a stick and ask how to light a torch. Each answer should reflect the current controls even when you close the conversation between steps.

A second explorer should get advice about scanning on their first walk. A signal in the air, a hiding place on the ground and one in water require different actions. Walking away, switching creatures, putting down a torch and making an explicit request to remember a campfire should all change the answer appropriately.

## Implementation boundaries

- The game samples the existing Trail lights status and discovery hint on demand. It never treats the player's words as an action. The last three turns bound the lookback for ambiguous continuations within the current creature and explorer. This does not truncate history.
- The private journal retains the original subject and world address. A Lantern 21 win at a home table is distinguishable from sleeping there. Finishing a circuit has its own recollection. Revisits compare world positions including their origins. No imported journal label is read as dialogue.
- The first walk, recognition gesture, table invitations and race directions use the existing scene, animation clock and presence feed. Watching a course reuses the terrain callback while its inputs stay the same. Duel cues use resolved actions. Movement, encounter odds, damage, scoring, ownership and saves are unchanged.
- Fifteen public clips are rendered with the pinned Kokoro model in six existing blends. Reproduce with `node scripts/render-field-voice.mjs --lessons`. The 18 optional files total 2,652,840 bytes, each 134,620–162,700 bytes. The existing checked pack cache fetches the selected group on demand. These are separate from the startup install list. Draft preparation uses the existing preview slot. Names, journal text and player locations stay out of the files.

## Desktop qualification

Run `pnpm test`, then `pnpm build` and serve on 127.0.0.1 port 3197. Use disposable desktop browser contexts.

- Run `scripts/check-trail-guidance.js` as a Playwright page function in Chromium for the real controls with API requests returning 503. Two fresh 390 × 844 conversations also exercised nine messages. Time from click to the test seeing the response text was 11–43 ms, including the local observer path. This excludes microphone recognition and speech playback.
- Pass the production worker basename and `{lessonsOnly:true}` to `scripts/check-novel-voice.js`. Desktop WebKit scheduled the first non-silent sample in 94, 49, 42 and 46 ms. All seven expected buffers were present. No neural worker started. The origin was local and the public clips were available.
- Separately render the field controls with a nearby table guest, a returning player, a different companion, and a runner near the entrance. The local checks showed the join distance, the action in reach, a rematch specific to the returning companion and an entrance bearing. These checks use synthetic peers.
- Repeat the WebKit run in a fresh context with `{continuation:true}` and no lessons flag. Six unassisted novel utterances started in 5,395, 2,499, 4,608, 7,087, 2,473 and 5,275 ms respectively. The two single words spent 2,462 and 2,427 ms inside the model. A 401 ms preview left 3,393 ms on one sentence and 4,911 ms on a corrected one. A 4,001 ms preview of a shorter sentence left 37 ms after send. Two prepared continuations started in 35 and 32 ms with gaps of 0 and 622 ms. The general 500 ms target remains unmet.

The voice measurements use Web Audio scheduling and the first non-silent sample. They exclude physical speaker output. No microphone, physical iPhone or live multiplayer service was used. A local run cannot establish a memory ceiling on mobile devices.

## Frame pacing and recovery

A local production Chromium run with simulated peers and 3× CPU throttling sampled 10,000 frame intervals over about 168 seconds. The 95th percentile was 17 ms in each activity. Walking and Market reached 50 ms. Flight, conversation, building and bonding reached 33 ms. No interval exceeded 50 ms. The run included two placements and reported no page errors or lost graphics contexts. A 50 ms interval can still be visible at 60 Hz.

A separate cold reopen matched all 48 local building records. The reusable fire test passed all four exchanges with the API unavailable. This is a short desktop stress check. Longer sessions and device-specific memory behavior remain unverified.

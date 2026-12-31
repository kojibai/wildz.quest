# What belongs in Wildz

I reviewed the [20 mechanics in the reference](https://github.com/luisMDev/game-mechanics-skill/blob/main/skills/game-mechanics/SKILL.md#13-so-close) against the systems Wildz already runs. The strongest fit is physical cause and effect. If a player loses a race by 180 ms after taking a wide corner, the finish should tell them where the gap opened. Their next attempt should use the same course and clock.

## How each idea fits

| # | Mechanic | Wildz application | Status |
| --- | --- | --- | --- |
| 1 | Risk and reward | A jump to a reachable lip saves a detour. Missing it costs the climb back up. Use the same landing and headroom checks on both routes. | Existing traversal, candidate for course design |
| 2 | Press your luck | At the Lantern 21 table, another card can save a hand or bust it. Leave held materials and ownership out of the stakes. | Existing |
| 3 | Combo meter | A quick strike sets up a heavier cross. The right stick already carries turn and lift through chained strokes. Show continuity through shoulders and follow-through. | Existing separate field combat and motion systems |
| 4 | Perfect timing | A guard raised at impact parries. A held guard absorbs only part of the hit. Keep the timing tied to simulation ticks. | Existing |
| 5 | Pick one of three | At a fork, choose a ridge, a river or a sheltered path. Test whether all three offer distinct advantages before adding a new fork. | Proposed route design |
| 6 | Synergy | Steering into a strike changes its drive. Leaning across it changes the arc. Both thumbs contribute to the resulting body movement. | Existing |
| 7 | Counters | Dodging evades a committed hit, guarding reduces damage and a well-timed parry punishes commitment. Preserve independent recovery. | Existing |
| 8 | One resource, two uses | A heavy strike and an evasive dash both consume energy. Spending it for damage leaves less for escape. | Existing |
| 9 | Telegraph danger | Torso rotation and weight shift follow the attack start and impact ticks. A cross uses less time to reset after the first hit. | Implemented, side and rear readability still needs a playtest |
| 10 | Power spike | Focus builds up to three charges and a heavy strike consumes them. A longer visible exhale would signal the release. | Existing rule, proposed feedback |
| 11 | Comeback | Make a late recovery visible when a runner erases a deficit. Keep every gate, distance and time unchanged. | Finish feedback |
| 12 | Closing space | Use narrowing terrain on optional courses. A closing boundary around the open world would interfere with free exploration. | Course design only |
| 13 | So close | Show the actual gap to the pace light or saved best and the gate pair where the most time was lost. Never fabricate a near miss. | Finish feedback |
| 14 | Instant retry | Allow another attempt from the same grounded finish flags. Keep the current player, companion and world in place. | Rematch |
| 15 | Surprise reward | Let a rare wildlife sighting surprise the explorer along a detour. Reuse actual habitat and discovery rules. | Proposed encounter design |
| 16 | Race your ghost | Compare against the same companion's saved splits on the same track. The light interpolates between gates and cannot pass a gate on the player's behalf. | Existing replay, finish feedback |
| 17 | Hidden shortcut | A legal mantle or tight inside turn can cut travel between two flags. The next gate still has to be reached on foot. | Existing constraints, proposed route testing |
| 18 | Tension and release | Freeze only the lap result after crossing. Leave the world moving and let the player decide when to go again. | Existing finish, rematch |
| 19 | Tools open the world | A constructed trail bridge changes where a player can cross. Test the same river approach before and after construction. | Existing construction |
| 20 | Interacting systems | Make the same shelter reduce weather exposure and change how the rain sounds. Check both at the roof edge using the existing cover sample. | Proposed integration check |

## Implementation boundaries

- [Field games](../src/features/play/wilds-field-games.ts) and [field controls](../src/features/play/WildsFieldGames.tsx) own race timing, table play and retries. Local split feedback takes no remote reads, additional clocks, storage, meshes or per-frame listeners.
- [Field combat](../src/features/play/field-combat.ts) owns damage and guard timing. [Pad gestures](../src/features/play/wilds-player-actions.ts) describe movement. A pose alone cannot award a hit.
- [Ledge landing](../src/features/play/wilds-ledge-landing.ts), [construction](../src/features/play/wilds-steward-craft.ts) and [weather exposure](../src/features/play/wilds-weather-exposure.ts) already determine what terrain, structures and cover do.

The next playtest I would run is a short route with a safe bend and a difficult inside cut. Run both paths with the same companion and compare the relevant gate split. If the inside cut saves time only by clipping through terrain or missing a gate, the route fails.

## Local playtest

In the Alderspan Manor browser fixture, a 4.376 s lap became the chase target. Retrying from the finish immediately started a fresh attempt at the same flags. A later chase finished in 4.652 s. It showed a 0.276 s deficit and identified 0.416 s lost between gates 3 and 4. The player had gained 0.140 s elsewhere. The test steered the actual movement pad and deliberately paused on that leg. These are local fixture results.

## Field combat and table play

The [motion check](../scripts/check-field-strike-motion.mjs) runs 60 simulation steps per second with actual Three.js groups. Quick and heavy hits land on ticks 10 and 21 in the test encounter. A quick hit followed by a cross lands on ticks 10 and 40. The check compares contacts and damage with reduced motion on and off. It also checks that rendering leaves combat state unchanged.

[Returning trainers and Lantern 21](wildz-residents.md) use the same existing game rules. The new table print shows only public information. The next strategy test is whether a regular makes the same choice if the hidden cards are swapped.

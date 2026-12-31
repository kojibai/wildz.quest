# How a player can read Wildz through movement

The [twenty mechanics in the design guide](https://github.com/luisMDev/game-mechanics-skill/blob/main/skills/game-mechanics/SKILL.md) suggest a useful test for Wildz. After a near miss, can someone see where they lost time, what they could change, and why a second attempt might work?

## What changed in this pass

- **At the table**, River 31 gives the other seat a chance to take the card you discard. Check both hands before you trade. The dealer chooses an exchange that improves its best suit, and your companion can suggest one for yours. After three exchanges or a 31, the round ends. The dealer can recognize a prior win with that companion. The table uses the existing local journey memory. It takes no wallet stake.
- **In a fight**, an opponent can react to a committed heavy swing. It can sidestep when fresh, guard when tired, and try for a different distance with a ranged weapon. Existing timing and stamina still decide what works. Cover can stop a shot before it reaches an equipment target.
- **At the shop**, inspect the tool from both sides, turn it over and check the material cost. The existing workbench still handles the actual craft. The inspection itself spends nothing.
- **In Dream Land**, the last nine rune contacts can bend the flight path and influence the flow of the tide. A matching rune can help with timing. The next game still needs its own nine contacts. This effect connects stages within a journey.

## Next experiments, in order

1. **A trail you can learn.** Keep a sparse line of foot contacts from a personal best. At a fork, let the prints turn up a difficult rock shelf while the main path curves around it. A missed landing should drop the runner onto a safe lower path where they can keep moving. Compare the two arrival times at the actual crossing. Test both directions on foot with a large companion.
2. **A crew with a physical role.** Let a climbing companion take a short route up the shelf and brace a fallen branch at the top. Its weight should settle the branch before the player can cross. A solo route must remain open. Use the same support surface for the player, nearby residents and companions.
3. **A world that remembers work.** Let players spend timber on a repair or save it for tools. A repaired bridge becomes a real, traversable shortcut for residents. The shopkeeper can recognize the visit on a return trip. If the repair cannot be admitted, keep the old crossing and its materials intact.
4. **A close call you can see.** Show an arrow striking the near side of cover and a heavy attack missing by a shoulder. Keep the trail endpoint, impact sound and damage decision on the same contact. A player who steps into cover late should be able to see why the shot still landed.

## Where each idea fits

These are design candidates. The first section describes what is implemented in this pass.

| Guide entry | Place | What the player sees or does |
| --- | --- | --- |
| 1. Risk and reward | Ridge | A high shelf cuts a bend off the trail. A slip costs distance. |
| 2. Press your luck | Lantern 21 | Tap for a card or wave the dealer off. |
| 3. Combos | Field | A planted foot carries a turn into the next punch. Off-balance attacks lose reach. |
| 4. Perfect timing | Tide | Turn with the current just as the matching rune reaches the crest. |
| 5. A choice of three | River 31 | Choose which card to expose. Passing is also possible. |
| 6. Synergy | Crossing | A companion braces the branch while the player walks over it. |
| 7. Counters | Field | A guard absorbs a strike while a sidestep can evade a committed swing. |
| 8. Competing uses | Workbench | Commit the timber to a repair or keep it for an axe. |
| 9. Anticipation | Field | Read a planted heel and shoulder turn before a heavy hit. |
| 10. A surge in ability | Flight | Thread a difficult gap to find a rising column of air. |
| 11. Recovery | Trail race | The runner behind can see where the leader disturbed the grass. |
| 12. Closing space | Shore | A rising tide closes a beach shortcut while leaving a route uphill. |
| 13. Near miss | Trail race | The last print at the finish shows the actual margin. Never manufacture a narrow loss. |
| 14. Quick retry | Dream gate | Ride a returning current to approach a missed gate again. |
| 15. Discovery | Harvest | A fallen trunk can reveal a nest if that habitat is present. |
| 16. Personal best | Trail race | Follow your past footfalls across a fork. |
| 17. Shortcut | Cave | Daylight, moving leaves and an air current reveal a second way out. |
| 18. Tension and release | Dream Land | A narrow flight opens onto quiet water. The prior route stirs its surface. |
| 19. Tools as access | Quarry | A pick clears a fractured seam, leaving a passage wide enough for the crew. |
| 20. Interacting systems | Settlement | Residents use a repaired bridge, changing which stalls they walk past. |

## Performance and continuity checks

Keep the previous run bounded to a single route, project only contacts near the camera, and reuse the existing terrain and collision queries. A trail trace can illustrate a route. It cannot prove a win, authorize a repair or create a reward. A failed network read must leave local progress intact.

For each new interaction, start a turn and a step as the action lands. Check the actual world draw gaps and input response along with clock ticks. Reopen offline and check the same inventory, route, history and position. A fast button response can hide a long gap in the next frame.

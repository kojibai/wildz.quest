# Residents in Wildz

The long-term goal is a regular who finishes a hand, sees you approach and offers a seat. When you come back, they recognize a previous game. If they saw you take the inside route in a race, they can try it next time. A resident who was elsewhere that day has no reason to know which path you took.

## What works today

The [trainer projection](../src/features/play/wilds-saga-trainers.ts) gives each trainer a daily station. A rematch can change the opponent and their roster without moving the person to another part of town. The [world scene](../src/features/play/WildsWorldCanvas.tsx) holds the trainer's appearance steady, plants their feet and turns them toward a visible explorer. A previous settled meeting with this explorer extends recognition from 3 m to 5.5 m. Another explorer's history cannot trigger it. The existing challenge, contact and rematch paths still own the encounter.

[Lantern 21](../src/features/play/wilds-field-games.ts) has a one-deck dealer game and visible peer hands. A nearby player can see your exposed cards. The new print sheet handles all 52 faces and the back. Cards use one mesh at the table. The [dealer](../src/features/play/WildsFieldGameProps.tsx) reaches toward the stock as each new hand or draw arrives. A short slide edits just the arriving cards, shares the existing geometry and stops uploading positions as soon as they land. Reduced motion skips the slide and reaches. The dealer still stands on 17.

| Hall | Dealer | Shopkeeper |
| --- | --- | --- |
| Alderspan Manor | Mira | Alden |
| Reedglass Cottage | Finn | Reed |
| Cinderwatch Lodge | Ember | Ash |

The building name is painted on the door frame. The left counter offers Lantern 21 or Higher or Lower. The latter is a solo five-prediction streak, with aces high and ties preserving the streak. The same games are available at an owned home table. The right counter offers [tools and supplies](../src/features/play/Outfitters.tsx). Building plans, the player Market and eligible owners’ Style Studio and Bean checkout use their existing flows. Studio swatches use the explorer’s own collection. They preview colors and do not represent available or purchased stock.

The axe requires one timber and one stone. The pick requires one timber and two stone. The shop can select a design to carry to the explorer’s own workbench during this session. The workbench review binds the exact station, material IDs and their current heads. Only the existing craft operation can consume them. Player shops group current active Market listings by exact seller coordinate. Visit a seller through a listing, or open My shop from active listings in Activity. Removing the last listing leaves no public stock. Creating a separate building, setting independent shop hours and stocking it with autonomous staff are future work.

Games remain casual. The [multiplayer ledger](../src/features/play/multiplayer-ledger.ts) explicitly rejects money stakes. Receiz market order escrow is scoped to an admitted market item and funding source. It provides no game-result payout or refund authority. No wallet transaction is requested by either game.

## The next playable encounter

Start with one regular at a public arcade. Give that person a home, a preferred table, a route home and a rival from the existing cast. Let them walk to a free seat, play a normal hand and finish it before responding to an invitation. Respect occupied seats and doorways. If the route is blocked, wait or take a valid detour. Use the same terrain checks as the explorer. A human arriving at an occupied table should see a hand in progress and have a way to join the next one.

The regular should play a separate seat, with a strategy based on their own cards, the upcard and previously exposed cards. Test by swapping the dealer's concealed card and the order of the unseen deck. Neither change may affect their decision. Let two regulars prefer different legal choices on close hands. Keep the existing dealer rules and give the resident no stakes or wallet access.

Memory should matter the next time you play. The first example is a resident who offers a rematch after a close loss. Store only an actual accepted result with its participants. A spectator who witnessed a lap can learn a shortcut. The resident has to physically clear the same ledge and pass every gate to gain time. A companion's real climbing or tracking ability can change route choice. No teleport, extra speed or imaginary result is needed.

## Keeping the world responsive

- Keep the roster outside multiplayer presence. A resident can use the same rig, doors, furniture, movement and legal inputs. Keep the resident identified as a local character in interaction details, invitations and chat. Never fabricate a connected account, endorsement or online count.
- Derive distant routines from the current Kai time and the last admitted state on region entry. Schedule the next meaningful event. Do not replay footsteps while the app is closed, tick every town or append invented offscreen games.
- Use the existing proximity index and the scene's actor budget. Populate only visible locations with full rigs. Keep real peers' capacity available. On departure, release the actor, its route and any pending dialogue. Near an active player, simulation owns contact and arrival. A far-away schedule cannot overrule a witnessed event.
- Reuse [the local model worker and scheduler](../src/features/play/creature-mind-runtime.ts) for addressed speech once residents have an admitted subject contract. Give conversation priority over optional observation. Keep movement, seat selection, collision, card play and reaction timing independent of model completion. No model download on startup, separate worker per resident or synchronous inference on the HUD.
- The current [creature reader](../src/features/play/creature-local-mind.ts) requires a verified, living creature card and matching owner. A trainer ID cannot satisfy that contract. Extend admission through the existing Receiz source reader, custody, projector and causal append path for a resident subject before enabling personal dialogue history. Keep private player memory scoped to the actual participant. Never transfer creature ownership, invent a person’s signature, or write a model response as an observed fact.
- In shared spaces, require one admitted action per seat and turn. Clients observing the same resident must see the same result. During a disconnect, preserve held history and allow local interaction only within its existing authority. Never create duplicate remote stakes, rankings, or rewards.

## Acceptance checks for expansion

Compare unpopulated, ordinary and crowded plazas at 60 Hz. Measure opening, first turn, direction reversal, camera orbit, interaction, long animation frames, worker queue depth and memory after leaving. Repeat offline with a restored account and unavailable external reads. Check that a muted or unavailable model still allows a complete game, that a visitor cannot gain another visitor's recognition, and that a nearby human taking a seat never creates a duplicate turn. Expand the population only after the added actors fit inside the measured frame budget.

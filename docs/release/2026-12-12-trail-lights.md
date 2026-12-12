# First Light and the campsite

## Play

Open **Satchel → Trail lights** on dry ground outdoors with your hands free. Gather kindling, build a bonfire and stand within 2.25 metres to light a stick. A fire burns for 120 Kai pulses. A torch burns for 48 pulses, independently of the camp. You can put either out separately. Swimming extinguishes the torch. Kindling and fire are temporary effects for the current outing. Gathering uses fallen wood and does not withdraw lumber from the player's inventory.

Finish a Living Expedition to earn **First Light**. The existing achievement or first expedition completion unlocks the flashlight for returning players. Each new session starts with the flashlight stowed. Equip it in Trail lights. Its beam follows the lens in darkness. A companion with Living Light can still illuminate the trail via its own quick action.

## Local checks

The [trail state tests](../../tests/wilds-trail-light.test.ts) exercise the reward with an actual capture, stowing and failed eligibility, site rejection, relighting, submersion, expiry and leaving camp. The [night rig tests](../../tests/wilds-night-visibility.test.ts) cover visibility presets, authored darkness, Ranked normalization and the bounded spotlight.

An isolated Chrome scene used the actual satchel controls, atmosphere, explorer, hand equipment and camp meshes against a flat test floor. Playwright exercised gathering, building, lighting, moving the explorer via a fixture control, dousing, equipping, turning and stowing. The final run reported zero browser errors and one bundler warning. The first cold compile timed out. An earlier fixture load requested a missing favicon.

| Scene | Draw calls | Triangles | Geometries | Textures |
| --- | ---: | ---: | ---: | ---: |
| Unlit explorer | 24 | 11,476 | 20 | 9 |
| Bonfire | 26 | 12,936 | 22 | 9 |
| Bonfire and torch | 29 | 13,848 | 25 | 9 |

Desktop was 935 × 760 and phone layout was 390 × 844 at DPR 1. A wider 1,400 × 760 view checked the beam in both directions. Local captures are in `output/playwright/trail/`, including `torch.png`, `leaving.png` and `beam.png`. These are fixture render counts, not frame latency measurements for a populated world. Full campaign play on phone hardware, field placement near complex buildings and live multiplayer were not exercised in the browser.

## Implementation references

| Skill reference under references/ | Read | Scope |
| --- | --- | --- |
| threejs-gameplay-systems/gameplay-workflows.md | Yes | Existing input, action, feedback and retry flow |
| threejs-gameplay-systems/physics-engine-selection.md | No | No changes to locomotion, collision or physics |
| threejs-aaa-graphics-builder/implementation-blueprint.md | Yes | Existing rendering pipeline |
| threejs-aaa-graphics-builder/model-recipes.md | Yes | Small hand props, fire ring and logs |
| threejs-aaa-graphics-builder/render-recipes.md | Yes | Bounded lighting, motion and night contrast |
| threejs-aaa-graphics-builder/checklists/material-lighting-quality.md | Yes | Material and lighting review |
| threejs-aaa-graphics-builder/checklists/performance-safe-visual-detail.md | Yes | Mesh budgets and cleanup |

The new support props use procedural geometry, with merged logs and stones and a single animated flame mesh per fire. The flashlight uses the existing shadowless spotlight. No new external media, model downloads, frame timers or postprocessing passes are required.

// Run after pnpm test. This creates only a disposable local identity.
import { mkdir, writeFile } from "node:fs/promises";
import { createReceizIdentityKeyFile } from "@receiz/sdk";
import { applyWildsInput, advanceWildsCapturePresentation, createOwnerBoundInitialPlayState } from "../.test-build/src/features/play/game-state.js";
import { sealCollectedCard } from "../.test-build/src/features/play/portable-card.js";
import { createRetainedPortableVaultWriter } from "../.test-build/src/features/play/card-export.js";
import { isSegmentedWildzVault } from "../.test-build/src/lib/receiz/wildz-png-envelope.js";
import { createWildzIdentityBoundPreparedVault } from "../.test-build/src/lib/receiz/wildz-identity-vault-binding.js";

const { keyFile } = await createReceizIdentityKeyFile({ owner: { uid: "pressure-test", username: "keeper" } });
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const exportedAt = "2026-09-15T00:00:00.000Z";
const initial = createOwnerBoundInitialPlayState("keeper", exportedAt);
await mkdir("tmp", { recursive: true });

import { nearbyHiddenHotspots } from "../.test-build/src/features/play/hidden-hotspots.js";
import { deriveKaiKlokMoment } from "../.test-build/src/features/play/kai-klok-moment.js";
const uPulse=deriveKaiKlokMoment({occurredAt:exportedAt,authority:"local"}).uPulse;
const h=nearbyHiddenHotspots(initial.player).find(h=>h.requiredCapability===null);
const filler=Array.from({length:84},(_,i)=>sealCollectedCard({formId:"voltray-1", ownerReceizId:"keeper",encounterId:"pressure:"+i,capturedAt:exportedAt}));
const inventory85=[initial.inventory[0],...filler];
const ready=applyWildsInput({...initial,inventory:inventory85,player:h.position},{ type:"search-point",x:h.position.x,z:h.position.z,searchedAt:exportedAt, ownerReceizId:"keeper",kaiUPulse:uPulse,verticalWorldY:h.worldY });
if(ready.encounter.phase!=="battle_intro")throw Error(ready.encounter.phase);
const capsule={...ready,encounter:{...ready.encounter,phase:"capsule"}};
const sealed=advanceWildsCapturePresentation(capsule,uPulse);
if (sealed.encounter.phase !== "sealed" || sealed.inventory.length !== 86) throw Error("Fixture did not seal");
const orphan={...initial,inventory:inventory85,encounter:{...sealed.encounter,phase:"revealed"}};
// Exercise the same offline import and cold reopen above the old admission cap.
const large = { ...capsule, inventory: [...inventory85, ...Array.from({ length: 916 }, (_, i) =>
  sealCollectedCard({ formId: "voltray-1", ownerReceizId: "keeper", encounterId: "extra:" + i, capturedAt: exportedAt }))] };
// Optional pre-throw checkpoint using the same weakened opponent as the
// battle-order tests. Only the real button can start this capture.
function battleFixtures() {
  const live=applyWildsInput(ready,{type:"start-battle",at:exportedAt,kaiUPulse:uPulse});
  if (!live.battle) throw Error("No encounter");
  const weakened={...live,encounter:{...live.encounter,phase:"capture_ready"},battle:{
    ...live.battle,phase:"capture_ready",wild:{...live.battle.wild,hp:1,hpRatio:.01}
  }};
  return {capsule:weakened,large:{...weakened,inventory:large.inventory}};
}
const battle = process.argv.includes("--battle-capture");
for(const [mode,playState] of Object.entries(battle ? battleFixtures() : {capsule,orphan,sealed,large})){
  const inventory=playState.inventory;
  const {prepared}=createRetainedPortableVaultWriter().prepare(new Uint8Array(png), inventory, {
    playerId:"keeper",exportedAt,playState,
    settings:{avatarStyle:null,movementMode:"walk",audio:{}},personalEvents:[],
    canonicalCursor:{worldId:"wilds:global:v3",revision:0,eventId:null},receipts:[]
  });
  const bytes=await createWildzIdentityBoundPreparedVault({prepared,keyFile});
  if (mode === "large" && !isSegmentedWildzVault(bytes)) throw Error("Expected segmented Vault fixture");
  await writeFile((battle ? "tmp/battle-capture-" : "tmp/capture-recovery-")+mode+".png",bytes,{mode:0o600});
  console.log(mode,inventory.length, sealed.inventory.at(-1).manifest.name);
}

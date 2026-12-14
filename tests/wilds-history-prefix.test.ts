import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {canonicalPortableCardJson, portableShaPrefix, sha256PortableBytes} from "../src/features/play/portable-card";
import {applyWildsInput, createOwnerBoundInitialPlayState, restorePlayState, serializePlayState} from "../src/features/play/game-state";
import {isLivingCardAsset} from "../src/features/play/living-card-types";
import {verifyLivingCard} from "../src/features/play/living-card-proof";

function independent(text:string) {
  return "sha256:"+createHash("sha256").update(text).digest("hex");
}

test("branching unpadded SHA blocks match independent full hashes across all padding boundaries",()=>{
  for(let size=0;size<193;size++) {
    const head="a".repeat(size), part=portableShaPrefix(head);
    for(const suffix of ["","🌱","x".repeat(130)]) {
      assert.equal(part.finish(suffix),independent(head+suffix));
      assert.equal(part.append(suffix).finish("雪"),independent(head+suffix+"雪"));
    }
    const bytes=new TextEncoder().encode(" "+head+"!");
    assert.equal(sha256PortableBytes(bytes.subarray(1,1+size)), independent(head));
  }
});

test("every Bond across a fork matches the complete canonical manifest and survives offline restore",()=>{
  const owner="bond_prefix_keeper";
  let state=createOwnerBoundInitialPlayState(owner,"2026-08-11T10:00:00.000Z");
  const bond=(prior:typeof state, step:number)=>{
    const at=new Date(Date.UTC(2026,7,12,0,step*12)).toISOString();
    const next=applyWildsInput(prior,{type:"train",assetId:prior.inventory[0]!.id,at});
    const card=next.inventory[0]!;
    assert.notEqual(card.proof.digest,prior.inventory[0]!.proof.digest);
    assert.equal(card.proof.digest,independent(canonicalPortableCardJson(card.manifest)));
    return next;
  };
  for(let i=0;i<35;i++){
    if(i===28) bond(state,70);
    state=bond(state,i);
  }
  const cold=restorePlayState(serializePlayState(state),owner);
  assert.equal(cold.inventory[0]!.proof.digest,state.inventory[0]!.proof.digest);
  const card=bond(cold,40).inventory[0]!;
  assert.ok(isLivingCardAsset(card));
  const altered=structuredClone(card);
  Object.assign(altered.manifest.history!.events[2]!,{eventId:"changed"});
  assert.equal(verifyLivingCard(altered).ok,false);
});

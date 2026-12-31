import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptyAdventureCondition } from "../src/features/play/adventure/card-condition";
import { applyWildsInput, createOwnerBoundInitialPlayState, selectedAsset } from "../src/features/play/game-state";
import { sealCollectedCard } from "../src/features/play/portable-card";
import { createHarvestMandate, explainWildsWorkLimit, applyWildsCompanionWork, projectWildsWorkCapabilityMeters, selectNearestWildsWorkSource, selectWildsResourceWorkPartner } from "../src/features/play/wilds-work-capability";
import type { WildsResourceSource } from "../src/features/play/wilds-resource-authority";

function card(formId: string) {
  return sealCollectedCard({ formId, ownerReceizId: "wilds.work.player", encounterId: `work:${formId}`, capturedAt: "2026-08-25T12:00:00.000Z" });
}

describe("creature work capability meters", () => {
  it("finds available hay rather than other gathering resources", () => {
    const source = (kind: "hay" | "fiber", x: number): WildsResourceSource => ({
      schema: "wildz.resource-source.v1", sourceId: `${kind}:${x}`, regionX: 0, regionZ: 0, slot: 0, kind,
      position: { x, y: 0, z: 0 }, capacity: 10, quality: 1,
      requirements: { creature: "gather", tool: "shears" },
      replenishment: { intervalPulses: 1, capacityPerInterval: 1 }
    });
    const candidates = [
      { source: source("fiber", 1), availableCapacity: 1 },
      { source: source("hay", 2), availableCapacity: 0 },
      { source: source("hay", 4), availableCapacity: 1 }
    ];
    assert.equal(selectNearestWildsWorkSource(candidates, "gather", { x: 0, z: 0 })?.sourceId, "hay:4");
    assert.equal(selectNearestWildsWorkSource(candidates, "gather", { x: 0, z: 0 }, 3), null);
    const visited: string[] = [];
    const sources = [...candidates.map(c => c.source), source("hay", 5), { ...source("hay", 4), sourceId: "hay:1" }];
    const nearest = selectNearestWildsWorkSource(sources, "gather", { x: 0, z: 0 }, 5.5, candidate => {
      visited.push(candidate.sourceId);
      return candidate.sourceId !== "hay:2";
    });
    assert.equal(nearest?.sourceId, "hay:1");
    assert.deepEqual(visited, ["hay:2", "hay:4", "hay:1"]);
  });
  it("hand gathering never searches or credits the creature roster", () => {
    const assets = new Proxy([card("mintcub-1")], {
      get() { throw Error("Hand gathering read a card"); }
    });
    assert.equal(selectWildsResourceWorkPartner(assets, {}, "gather"), null);
  });

  it("projects timber and quarry capability from the same creature authority used by harvesting", () => {
    assert.deepEqual(projectWildsWorkCapabilityMeters(card("mintcub-1")).map((item) => item.family), ["lumber"]);
    assert.deepEqual(projectWildsWorkCapabilityMeters(card("titanseal-1")).map((item) => item.family), ["quarry"]);
  });

  it("shows current usable capacity without making imported cards falsely unrested", () => {
    const asset = card("mintcub-1");
    assert.equal(projectWildsWorkCapabilityMeters(asset)[0]?.value, 100);
    assert.equal(projectWildsWorkCapabilityMeters(asset)[0]?.state, "ready");
    const tired = { ...emptyAdventureCondition(asset.id), fatigue: 70 };
    assert.equal(projectWildsWorkCapabilityMeters(asset, tired)[0]?.state, "rest");
  });

  it("spends only three percent when a companion assists one source action", () => {
    const asset = card("mintcub-1");
    const worked = applyWildsCompanionWork(emptyAdventureCondition(asset.id));
    assert.equal(worked.fatigue, 3);
    assert.equal(projectWildsWorkCapabilityMeters(asset, worked)[0]?.value, 97);
  });

  it("records assisted work in persistent play state and camp restores it", () => {
    const state = createOwnerBoundInitialPlayState("wilds.work.player");
    const active = selectedAsset(state)!;
    const worked = applyWildsInput(state, { type: "record-steward-work", assetId: active.id });
    assert.equal(worked.adventureConditions[active.id]?.fatigue, 3);
    assert.equal(worked.hearttreeConditions[active.id]?.fatigue, 3);
    const camp=applyWildsInput(worked,{type:"rest",kaiUPulse:100_000_000});
    const rested=applyWildsInput(camp,{type:"energy-tick",kaiUPulse:300_000_000});
    assert.equal(rested.adventureConditions[active.id]?.fatigue, 0);
  });

  it("automatically brings forward a rested companion for the touched source", () => {
    const lumber = card("mintcub-1");
    const quarry = card("titanseal-1");
    const conditions = {
      [lumber.id]: emptyAdventureCondition(lumber.id),
      [quarry.id]: emptyAdventureCondition(quarry.id)
    };

    assert.equal(selectWildsResourceWorkPartner([lumber, quarry], conditions, "quarry", lumber.id)?.id, quarry.id);
    assert.equal(selectWildsResourceWorkPartner([lumber, quarry], conditions, "lumber", lumber.id)?.id, lumber.id);
  });

  it("never auto-selects an exhausted companion", () => {
    const lumber = card("mintcub-1");
    const quarry = card("titanseal-1");
    const conditions = {
      [lumber.id]: emptyAdventureCondition(lumber.id),
      [quarry.id]: { ...emptyAdventureCondition(quarry.id), fatigue: 90 }
    };

    assert.equal(selectWildsResourceWorkPartner([lumber, quarry], conditions, "quarry", lumber.id), null);
  });

  it("routes a work control to the nearest ready matching source within physical reach", () => {
    const source = (sourceId: string, kind: "timber" | "stone", x: number, z: number): WildsResourceSource => ({
      schema: "wildz.resource-source.v1", sourceId, regionX: 0, regionZ: 0, slot: 0, kind,
      position: { x, y: 0, z }, capacity: 10, quality: 1,
      requirements: { creature: kind === "timber" ? "lumber" : "quarry", tool: kind === "timber" ? "axe" : "hammer" },
      replenishment: { intervalPulses: 1, capacityPerInterval: 1 }
    });
    const recovering = source("tree:recovering", "timber", 1, 0);
    const readyFar = source("tree:far", "timber", 4, 0);
    const readyNear = source("tree:near", "timber", 2, 0);
    const stone = source("stone:near", "stone", 1, 0);
    const boundary = ["tree:z", "tree:a"].map(id => ({
      source: source(id, "timber", 0, 5.5), availableCapacity: 1
    }));
    assert.equal(selectNearestWildsWorkSource(boundary, "lumber", {x:0,z:0})?.sourceId, "tree:a");
    assert.equal(selectNearestWildsWorkSource(boundary.reverse(), "lumber", {x:0,z:0})?.sourceId, "tree:a");

    assert.equal(selectNearestWildsWorkSource([
      { source: recovering, availableCapacity: 0 },
      { source: readyFar, availableCapacity: 1 },
      { source: stone, availableCapacity: 1 },
      { source: readyNear, availableCapacity: 1 }
    ], "lumber", { x: 0, z: 0 }, 5.5)?.sourceId, "tree:near");
    assert.equal(selectNearestWildsWorkSource([{ source: readyFar, availableCapacity: 1 }], "lumber", { x: 0, z: 0 }, 3), null);
  });
});

describe("work at high bond", () => {
  for (const [family, form, kind] of [["lumber","mintcub-1","timber"],["quarry","titanseal-1","stone"]] as const) {
    it(`preserves full progression while projecting valid ${family} consent`, () => {
      const asset = card(form);
      const condition = { ...emptyAdventureCondition(asset.id), fatigue:25,
        injuries: [{kind:"limb" as const, severity:1 as const, id:"scratch", sourceEventId:"fall"}] };
      const source = {sourceId:"work:test", requirements:{creature:family}, kind, regionX:46, regionZ:-275} as WildsResourceSource;
      const ask = (bond:number, fatigue=25) => createHarvestMandate(source,asset,{...condition,fatigue},bond,1000000,false);
      assert.equal(projectWildsWorkCapabilityMeters(asset,condition)[0].value,65);
      const expected=ask(100);
      for (const bond of [101,189,404,1000000]) assert.deepEqual(ask(bond),expected);
      assert.throws(()=>ask(-1),/consent_input_invalid/);
      assert.throws(()=>ask(189,85),/rest and care/);
      assert.equal(explainWildsWorkLimit(asset,{...condition,fatigue:85},family).reason,"tired");
      assert.equal(explainWildsWorkLimit(asset,{...condition,injuries:Array(4).fill(condition.injuries[0])},family).reason,"injured");
      assert.equal(explainWildsWorkLimit(asset,condition,family==="quarry"?"lumber":"quarry").reason,family==="quarry"?"lumber":"quarry");
    });
  }
});

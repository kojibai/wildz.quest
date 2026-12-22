// Local synthetic stress run after compiling the play tests. All poses remain
// resident in ONE index. Virtual time advances only after a complete wave.
// Wall time measures capacity, not concurrent browser or network sessions.
import assert from "node:assert/strict";
import { WildsFieldPresence } from "../.test-build/src/features/play/wilds-field-presence.js";
import { WILDS_PRESENCE_TTL_MS } from "../.test-build/src/features/play/multiplayer-core.js";
import { buildNotice } from "../.test-build/src/features/play/wilds-building-notices.js";
import { applyBattleAction, startWildBattle } from "../.test-build/src/features/play/battle-engine.js";
import { NEUTRAL } from "../.test-build/src/features/play/field-combat.js";

const population = Number(process.argv[2] ?? 32_000);
const waves = Number(process.argv[3] ?? 3);
const village = 16;
assert.ok(Number.isSafeInteger(population) && population >= 80 && population <= 2_000_000 && population % village === 0);
assert.ok(Number.isSafeInteger(waves) && waves > 0 && waves <= 20);
const world = new WildsFieldPresence();
const card = { name: "Voltray", assetId: "fixture", proofDigest: "a".repeat(64) };
const start = Date.parse("2026-12-22T00:00:00Z");
let peakSampledMiB = 0;
function measure(label, count, work) {
  const before = performance.now();
  work();
  const ms = performance.now() - before;
  const row = { label, count, ms: Number(ms.toFixed(3)),
    ...(label === "expire" ? {} : {perSecond: Math.round(count * 1000 / ms)}),
    rssMiB: Math.round(process.memoryUsage().rss / 1048576) };
  peakSampledMiB = Math.max(peakSampledMiB, row.rssMiB);
  console.log(JSON.stringify(row));
}
function pose(i, wave, lastSeenAt) {
  const group = Math.floor(i / village);
  const id = "p" + i;
  // Some players cross cell boundaries together. Neighborhoods never overlap.
  return { playerId:id, handle:id, heading:wave, style:"female", practice:false, status:"available", activeCard:card,
    x: (group % 500) * 120 + i % 4 + (wave % 4) - 1,
    z: Math.floor(group / 500) * 120 + Math.floor(i % village / 4), lastSeenAt };
}
let now = start;
for (let wave = 0; wave <= waves; wave++) {
  now = start + wave * 1000;
  const at = new Date(now).toISOString();
  measure(wave ? "move" : "join", population, () => {
    for (let i = 0; i < population; i++) {
      // Announcements exercise invalidation only. No construction is authorized here.
      const notice = i % village === 0 && wave === 1 ? buildNotice("world", "village-" + i) : undefined;
      world.update("world", pose(i, wave, at), notice);
    }
  });
  const stride = wave === 1 ? 1 : village;
  measure("view", population / stride, () => {
    for (let i = 0; i < population; i += stride) {
      const viewer = pose(i, wave, at);
      const view = world.read(viewer.playerId, viewer, now, [], true);
      assert.equal(view.total, population - 1);
      assert.equal(view.players.length, village - 1);
      assert.ok(view.players.every(p => p.playerId !== viewer.playerId && p.heading === wave));
      if (wave === 1 && i % village !== 0) assert.equal(view.builds?.length, 1);
      else assert.equal(view.builds, undefined);
    }
  });
}
if (!process.argv.includes("--presence-only")) {
  // Every virtual player also runs the production local battle reducer.
  // Stop at the capture result, before custody, sealing or account writes.
  const moves = ["quick","heavy"].map(move => [{...NEUTRAL, move}, ...Array(35).fill(NEUTRAL)]);
  const outcomes = { captured:0, defeated:0, fled:0, unfinished:0 };
  let contacts = 0, attempts = 0, ticks = 0;
  measure("wild encounters", population, () => {
    const stats = { health:75, power:65, guard:40, speed:52 };
    for (let i = 0; i < population; i++) {
      const seed = "hunt-" + i;
      let battle = startWildBattle({ encounterSeed:seed,
        player:{ ...stats, name:"Explorer", assetId:"p"+i, formId:"mintcub-1" },
        wild:{ ...stats, name:"Voltray", formId:"voltray-1", health:55 + i%32 } });
      for (let turn=0; turn<24; turn++) {
        if (battle.phase==="capture_ready") {
          attempts++;
          battle=applyBattleAction(battle, {type:"capture"});
        } else if (battle.phase==="player_turn") {
          battle=applyBattleAction(battle, {type:"field", seed, from:battle.field?.tick??0,
            frames:moves[Number(battle.wild.hpRatio > .65)]});
        } else break;
      }
      ticks += battle.field?.tick??0;
      contacts += battle.transcript.length;
      outcomes[Object.hasOwn(outcomes,battle.phase) ? battle.phase : "unfinished"]++;
    }
  });
  assert.ok(contacts>0 && outcomes.captured>0);
  console.log(JSON.stringify({outcomes,attempts,ticks,contacts}));
}
measure("expire", population, () => {
  const time = now + WILDS_PRESENCE_TTL_MS + 1001;
  assert.equal(world.read("observer", { x:0,z:0 }, time).total, 0);
  assert.equal(world.page("observer", 0, time).players.length, 0);
});
console.log(JSON.stringify({population, waves, peakSampledMiB}));

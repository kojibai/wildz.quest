// Run after pnpm test with node --expose-gc scripts/benchmark-long-session.mjs.
// Accelerated simulation, separate from WebKit rendering or physical device measurements.
import { settleWildsCrewPendingGrowth } from '../.test-build/src/features/play/wilds-crew-passive-settlement.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applyWildsInput, initialPlayState, restorePlayState, serializePlayState } from '../.test-build/src/features/play/game-state.js';
import { rootWildsInputInKai } from '../.test-build/src/features/play/wilds-input-temporal-root.js';
import { kaiUPulseFromISOString, KAI_PULSE_DURATION_MS } from '../.test-build/src/features/play/kai-klok-moment.js';
import { verifyLivingCard } from '../.test-build/src/features/play/living-card-proof.js';
import { canonicalPortableCardJson } from '../.test-build/src/features/play/portable-card.js';
import { createGroundWeather } from '../.test-build/src/features/play/wilds-ground-weather.js';
import { writeWildsExplorerSwimPose, createWildsExplorerSwimPose } from '../.test-build/src/features/play/wilds-explorer-swim-pose.js';
import { writeWildsKaiWeather, createWildsKaiWeatherSample } from '../.test-build/src/features/play/wilds-kai-wind.js';
import { WILDS_MOVEMENT_REPEAT_MS as ms } from '../.test-build/src/features/play/wilds-movement.js';

const trips = new Map();
const start = kaiUPulseFromISOString('2026-12-14T12:00:00.000Z');
const field = createGroundWeather(), weather = createWildsKaiWeatherSample(), swim = createWildsExplorerSwimPose();
let state = restorePlayState(serializePlayState(initialPlayState)), ticks = 0, moved = 0;
const keeper = state.inventory[0].manifest.ownerReceizId;
const turns = Math.round(1_800_000 / ms);
const apply = (input, pulse) => { state = applyWildsInput(state, rootWildsInputInKai(input, pulse)); };
for (let halfHour = 1; halfHour <= 8; halfHour++) {
  const times = new Float64Array(turns);
  for (let i = 0; i < turns; i++, ticks++) {
    const pulse = start + Math.floor(ticks * ms * 1e6 / KAI_PULSE_DURATION_MS);
    const angle = ticks * .013 + Math.sin(ticks * .0023) * 1.7;
    const before = state.player;
    const t = performance.now();
    apply({ type: 'move-vector', x: Math.cos(angle), z: Math.sin(angle), mode: i % 900 < 480 ? 'run' : 'walk' }, pulse);
    const { x, z } = state.player;
    if (before.x !== x || before.z !== z) moved++;
    field.update(pulse, Math.floor(x / 8) * 8, Math.floor(z / 8) * 8);
    writeWildsKaiWeather(weather, pulse, x, z, state.siteSpace.position.y);
    writeWildsExplorerSwimPose(swim, i % 800 < 360 ? -.5 + Math.sin(angle) : undefined, .14, 0, 0, 1, .045);
    // Model one background opportunity per tick, plus a suspension flush.
    if (state.pendingTravelGrowthEvents.length) {
      state = settleWildsCrewPendingGrowth(state, keeper, trips, i % 1500 === 0 ? Infinity : 1);
    }
    times[i] = performance.now() - t;
  }
  times.sort();
  const snapshot = serializePlayState(state);
  global.gc?.();
  console.log({hours:halfHour / 2, ticks, moved, p95Ms:times[Math.floor(.95 * turns)], maxMs:times.at(-1),
    heapMB:process.memoryUsage().heapUsed / 1e6, events:state.inventory[0].manifest.history.events.length,
    bytes:Buffer.byteLength(snapshot)});
}
assert.ok(moved > ticks * .25);
const original = state.inventory[0];
assert.ok(original.manifest.history.events.length > 512);
assert.equal(state.pendingTravelGrowthEvents.length, 0);
const card = restorePlayState(serializePlayState(state)).inventory[0];
assert.equal(card.proof.digest, original.proof.digest);
assert.equal(card.proof.digest, 'sha256:' + createHash('sha256').update(canonicalPortableCardJson(original.manifest)).digest('hex'));
assert.ok(verifyLivingCard(card).ok);
console.log('Exact history verified after offline reopen.');

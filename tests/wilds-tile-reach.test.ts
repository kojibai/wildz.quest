import assert from 'node:assert/strict';
import test from 'node:test';
import { projectWildsNourishmentPlants } from '../src/features/play/wilds-nourishment';
import { projectWildsWildAnimals } from '../src/features/play/wilds-livestock';
import { wildsTileInReach } from '../src/features/play/wilds-terrain-authority';

test('tile culling retains all plants and moving animals including edge contacts', () => {
  assert.equal(wildsTileInReach(1,1,{x:9,z:8},5),true);
  assert.equal(wildsTileInReach(1,1,{x:9,z:8},4.99),false);
  for (const player of [{x:0,z:0},{x:-12.001,z:11.999},{x:72.5,z:-95.2}]) {
    for (const kaiUPulse of [0,1_200_000_000]) {
      const wider = { player, kaiUPulse, radius: 56 };
      const plants = projectWildsNourishmentPlants(wider);
      const fauna = projectWildsWildAnimals(wider);
      assert.ok(plants.length && fauna.length);
      for (const radius of [5,12,28]) {
        const input = {...wider,radius};
        assert.deepEqual(projectWildsNourishmentPlants(input),plants.filter(p=>p.distance<=radius));
        assert.deepEqual(projectWildsWildAnimals(input),fauna.filter(a=>a.distance<=radius));
      }
    }
  }
});

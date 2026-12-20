import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sealCollectedCard } from '../src/features/play/portable-card';
import { emptyAdventureCondition } from '../src/features/play/adventure/card-condition';
import { projectCreationWorkers, combineCreationTechniques } from '../src/features/play/creation/capabilities';
const card=sealCollectedCard({ownerReceizId:'owner',formId:'mintcub-1',encounterId:'creation-worker',capturedAt:'2026-10-05T12:00:00.000Z'});
test('projects only ready current creatures and no techniques from a name',()=>{const c=emptyAdventureCondition(card.id);const [ready]=projectCreationWorkers([card],{[card.id]:c});assert.equal(ready.ready,true);assert.deepEqual(ready.techniques,['assembly','carpentry','cultivation']);assert.equal(projectCreationWorkers([card],{[card.id]:{...c,life:'dead'}})[0].ready,false);assert.equal(projectCreationWorkers([{...card,status:'revoked'}],{[card.id]:c})[0].ready,false);assert.equal(projectCreationWorkers([card],{})[0].ready,false);});
test('combines complementary crews and leaves other workers unchanged',()=>{const a={assetId:'a',subjectId:'a',head:'h',proofDigest:'h',ready:true,reasons:[],techniques:['assembly']};const b={...a,assetId:'b',techniques:['masonry']};assert.deepEqual(combineCreationTechniques([a,b]),['assembly','masonry']);assert.deepEqual(combineCreationTechniques([a,{...b,ready:false}]),['assembly']);const c=emptyAdventureCondition(card.id);assert.deepEqual(projectCreationWorkers([card],{[card.id]:c}),projectCreationWorkers([card],{[card.id]:c}));});

test('does not reuse a ready projection for a forged card with the same proof digest',()=>{
 const condition=emptyAdventureCondition(card.id);
 assert.equal(projectCreationWorkers([card],{[card.id]:condition})[0].ready,true);
 const forged={...card,manifest:{...card.manifest,ownerReceizId:'another-owner'}};
 const worker=projectCreationWorkers([forged],{[card.id]:condition})[0];
 assert.equal(worker.ready,false);
 assert.deepEqual(worker.techniques,[]);
});

import { creationCrew, projectSelectedCreationWorkers } from '../src/features/play/creation/capabilities';
import { fitCreationCrew, creationSkillHint } from '../src/features/play/creation/crew-fit';
import { createFarmLayoutDefinition, defaultFarmLayoutOptions } from '../src/features/play/creation/farm-layout';
import { withCreationSessionRecovery } from '../src/features/play/creation/material-admission';

test('farm selects a ready Grove companion beyond the first 32 and keeps the chosen assembler', () => {
 const farm=createFarmLayoutDefinition({creatorId:'owner',seed:'farm:auto',options:defaultFarmLayoutOptions()});
 const selected = Array.from({length:33},(_,i)=>({assetId:'worker'+i,subjectId:'subject'+i,head:'head',proofDigest:'proof',ready:true,reasons:[],techniques:['assembly']}));
 const crew=creationCrew([card],{[card.id]:emptyAdventureCondition(card.id)});
 const grove=crew.specialist('cultivation');
 assert.ok(grove);
 const pool={pick:(ids:readonly string[])=>selected.filter(w=>ids.includes(w.assetId)),specialist:crew.specialist};
 const workers=fitCreationCrew(pool,['worker0'],farm);
 assert.deepEqual(workers.map(w=>w.assetId), ['worker0',card.id]);
 const full=fitCreationCrew(pool,selected.slice(0,32).map(w=>w.assetId),farm);
 assert.equal(full.length,32);
 assert.ok(full.includes(grove));
 assert.equal(fitCreationCrew(crew,[],farm).length,1);
 assert.match(creationSkillHint('cultivation'),/Grove/);
 const tired=creationCrew([card],{[card.id]:{...emptyAdventureCondition(card.id),fatigue:80}});
 assert.equal(fitCreationCrew(tired,[card.id],farm).length,0);
 assert.match(tired.page(0,1)[0].reasons[0],/rest/);
});
test('confirmation only opens selected proofs by asset or subject ID',()=>{
 const conditions={[card.id]:emptyAdventureCondition(card.id)};
 const [worker]=projectCreationWorkers([card],conditions);
 const unrelated={id:'unrelated',get proof(){throw Error('unrelated proof read')}} as unknown as typeof card;
 for(const id of [worker.assetId,worker.subjectId])assert.deepEqual(projectSelectedCreationWorkers([unrelated,card],conditions,[id]),[worker]);
});
test('only a session error can reconnect a shared build once, never across Explorers',async()=>{
 let attempts=0, reconnects=0;
 const reconnect=async()=>{reconnects++;return true;};
 const result=await withCreationSessionRecovery(async()=>{if(++attempts===1)throw Error('UNAUTHORIZED');return 'saved'},reconnect,()=>true);
 assert.equal(result,'saved');assert.equal(attempts,2);assert.equal(reconnects,1);
 await assert.rejects(withCreationSessionRecovery(async()=>{throw Error('overlap')},reconnect,()=>true),/overlap/);
 assert.equal(reconnects,1);
 let current=true;
 await assert.rejects(withCreationSessionRecovery(async()=>{attempts++;throw Error('UNAUTHORIZED')},async()=>{current=false;return true},()=>current),/UNAUTHORIZED/);
 assert.equal(attempts,3);
 await assert.rejects(withCreationSessionRecovery(async()=>{attempts++;throw Error('UNAUTHORIZED')},reconnect,()=>true),/UNAUTHORIZED/);
 assert.equal(attempts,5);assert.equal(reconnects,2);
});

test('atlas crew rows keep card order across unavailable workers and warm verification', () => {
  const other = (encounterId: string) => sealCollectedCard({
    ownerReceizId: 'owner', formId: 'mintcub-1', encounterId, capturedAt: '2026-10-05T12:00:00.000Z'
  });
  const tired = other('tired-builder');
  const missing = other('missing-condition');
  const conditions = {
    [card.id]: emptyAdventureCondition(card.id),
    [tired.id]: { ...emptyAdventureCondition(tired.id), fatigue: 80 }
  };
  for (const cards of [[tired, card, missing], [missing, tired, card]]) {
    const workers = projectCreationWorkers(cards, conditions);
    assert.deepEqual(workers.map(worker => worker.assetId), cards.map(item => item.id));
    assert.deepEqual(cards.filter((_, index) => workers[index]?.ready), [card]);
  }
});

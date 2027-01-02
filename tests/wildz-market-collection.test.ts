import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initialPlayState} from '../src/features/play/game-state';
import {createPublicWildzProfileRecord} from '../src/lib/receiz/wildz-profile-record';
import {projectWildzMarketCollection} from '../src/lib/receiz/wildz-market-collection';

test('collection carries only the exact public card already included in the owner gallery',()=>{
 const asset=initialPlayState.inventory[0]!;
 const profile=createPublicWildzProfileRecord({username:'cardowner',vault:[{id:asset.id,name:asset.manifest.name,proofDigest:asset.proof.digest,visibility:'public'}]},'https://wildz.quest/u/cardowner');
 const [card]=projectWildzMarketCollection([{...profile,vaultCards:[asset]}],[]);
 assert.equal(card?.asset?.proof.digest,asset.proof.digest);
 const tampered=structuredClone(asset);tampered.manifest.name='Forged public card';
 assert.equal(projectWildzMarketCollection([{...profile,vaultCards:[tampered]}],[])[0]?.asset,undefined);
 const privateProfile={...profile,profile:{...profile.profile,vault:[]},vaultCards:[asset]};
 assert.equal(projectWildzMarketCollection([privateProfile],[]).length,0);
});

test('anonymous discovery excludes only the published soak snapshot, never a name or owner',async()=>{
 const {readWildzMarketCollection}=await import('../src/lib/receiz/wildz-market-collection-reader');
 const {wildzMarketCollectionUrl,WILDZ_MARKET_COLLECTION_NAMESPACE}=await import('../src/lib/receiz/wildz-market-collection');
 const asset=initialPlayState.inventory[0]!;
 const record=createPublicWildzProfileRecord({username:'keeper',vault:[{id:asset.id,name:'Voltray',proofDigest:asset.proof.digest,visibility:'public'}]},'https://wildz.quest/u/keeper');
 const row={record,sourceUrl:wildzMarketCollectionUrl('keeper'),externalCreatorId:'keeper.receiz.id',
  appProjectionDigest:'401ce496ff96088be386adf8538d488c216cd063dd9b359783c85b3138983f72'};
 const sdk={appState:{byNamespace:async(namespace:string)=>({ok:true,records:namespace===WILDZ_MARKET_COLLECTION_NAMESPACE?[row]:[]})}} as unknown as Parameters<typeof readWildzMarketCollection>[0];
 const browse=()=>readWildzMarketCollection(sdk,undefined,{browse:true});
 assert.equal((await browse()).cards.length,0);
 assert.equal((await readWildzMarketCollection(sdk,asset.id)).cards.length,1);
 assert.equal((await readWildzMarketCollection(sdk,undefined,{owner:'keeper'})).cards.length,1);
 row.appProjectionDigest='5'+row.appProjectionDigest.slice(1);
 assert.equal((await browse()).cards[0]?.title,'Voltray');
});

test('the local gameplay soak identities cannot sign a public profile or Market collection',async()=>{
 const {signWildzProfilePublication}=await import('../src/lib/receiz/wildz-profile-signing');
 const {createReceizIdentityKeyFile}=await import('@receiz/sdk');
 for(const suffix of ['','2']){
  const username='keeper'+suffix;
  const {keyFile}=await createReceizIdentityKeyFile({owner:{uid:suffix?'pressure-test-'+suffix:'pressure-test',username}});
  const {profile}=createPublicWildzProfileRecord({username,vault:[]},'https://wildz.quest/u/'+username);
  await assert.rejects(signWildzProfilePublication({profile,keyFile,publishMarketCollection:true,
   session:{schema:'receiz.wildz.identity_session.v1',keyId:keyFile.keyId,actorId:username,username,displayName:'Keeper',portableStateStatus:'verified',localAuthority:'verified',remoteStatus:'offline'}}),/wildz_local_fixture_publication_disabled/);
 }
});

test('a public card beyond the former directory threshold remains discoverable',async()=>{
 const {readWildzMarketCollection}=await import('../src/lib/receiz/wildz-market-collection-reader');
 const {WILDZ_MARKET_COLLECTION_NAMESPACE,wildzMarketCollectionUrl}=await import('../src/lib/receiz/wildz-market-collection');
 const asset=initialPlayState.inventory[0]!;
 const record=createPublicWildzProfileRecord({username:'last_owner',vault:[{id:asset.id,name:asset.manifest.name,proofDigest:asset.proof.digest,visibility:'public'}]},'https://wildz.quest/u/last_owner');
 const entries=Array.from({length:5000},()=>({record:null,sourceUrl:'',externalCreatorId:'unknown'})) as unknown[];
 entries.push({record,sourceUrl:wildzMarketCollectionUrl('last_owner'),externalCreatorId:'last_owner.receiz.id'});
 const sdk={appState:{byNamespace:async(namespace:string)=>({ok:true,records:namespace===WILDZ_MARKET_COLLECTION_NAMESPACE?entries:[]})}} as unknown as Parameters<typeof readWildzMarketCollection>[0];
 const result=await readWildzMarketCollection(sdk,undefined,{browse:true});
 assert.deepEqual(result.cards.map(row=>row.assetId),[asset.id]);
});

test('each local load-test seat is refused before independent card publication',async()=>{
 const {signWildzCardPublication}=await import('../src/lib/receiz/wildz-card-signing');
 const {assertWildzPublicationIdentity}=await import('../src/lib/receiz/wildz-publication-identity');
 const {createReceizIdentityKeyFile}=await import('@receiz/sdk');
 const {createPublicWildsCardRecord}=await import('../src/features/play/public-card-record');
 const record=createPublicWildsCardRecord(initialPlayState.inventory[0]!,'https://wildz.quest','2026-10-12T12:00:00.000Z');
 for(let i=0;i<=8;i++){
  const username='keeper'+(i||'');
  const {keyFile}=await createReceizIdentityKeyFile({owner:{uid:i?'pressure-test-'+i:'pressure-test',username}});
  await assert.rejects(signWildzCardPublication({record,keyFile,merchantReceizId:username+'.receiz.id'}),/wildz_local_fixture_publication_disabled/);
  assert.doesNotThrow(()=>assertWildzPublicationIdentity({...keyFile,owner:{...keyFile.owner,uid:'real-owner'}}));
 }
});

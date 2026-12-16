import type {WildzContinuityDatabase,WildzContinuityTransaction} from '../storage/wildz-indexed-db';
import {canonicalPortableCardJson} from '../../features/play/portable-card';
import type {WildsResourceGameplayCommandV128} from './wilds-resource-gameplay-v128';
const fenceKey=(owner:string,id:string)=>JSON.stringify(['wildz.material-publication-fence.v128',owner,id]);
const commandId=(attempt:string)=>/^(?:local-kai:[a-f0-9]{64}:)?(?:grant:[a-f0-9]{64}:)?material-(?:replay|use)(?:-reference)?:(.+)$/.exec(attempt)?.[1];
/** This fence cancels local publication only; it never establishes custody. */
export async function assertWildsMaterialPublicationOpenV128(tx:WildzContinuityTransaction,owner:string,attempt:string){
 const id=commandId(attempt);
 if(id&&await tx.get('meta',fenceKey(owner,id)))throw Error('wilds_material_publication_cancelled');
}
/** The source store reserves preparation in this same transaction before any
 * seal/publish. Its reserve guard closes the competing-tab check/prepare race.
 * Preparation records are retained, including after accepted publication. */
export async function rejectUnpreparedWildsMaterialV128(database:WildzContinuityDatabase,owner:string,raw:Extract<WildsResourceGameplayCommandV128,{kind:'world'}>){
 return database.transaction(['meta'],'readwrite',tx=>rejectUnpreparedWildsMaterialInTransaction(tx,owner,raw));
}

// Let the checkpoint store retire an unprepared request in the very same
// transaction as the identity check and publication fence.
export async function rejectUnpreparedWildsMaterialInTransaction(tx:WildzContinuityTransaction,owner:string,raw:Extract<WildsResourceGameplayCommandV128,{kind:'world'}>){
  const id=raw.command.commandId;
  for(const attempt of [`material-replay:${id}`,`material-use:${id}`]){
   if(await tx.get('meta',JSON.stringify(['wildz.resource-source-attempt.v128',owner,attempt])))return false;
   if(await tx.get('meta',JSON.stringify(['wildz.resource-source-attempt.v128',owner,attempt.replace(':','-reference:')])))return false;
   const exchange=await tx.get<{after?:unknown;event?:{commands?:WildsResourceGameplayCommandV128[]}}>('meta',JSON.stringify(['wildz.resource-exchange-attempt.v128',owner,attempt]));
   if(exchange?.after)return false;
   const saved=exchange?.event?.commands?.at(-1);
   if(exchange&&(!saved||saved.kind!=='world'||canonicalPortableCardJson(saved.command)!==canonicalPortableCardJson(raw.command)))throw Error('wilds_material_attempt_conflict');
  }
  const key=fenceKey(owner,id),prior=await tx.get<{command:typeof raw}>('meta',key);
  if(prior&&canonicalPortableCardJson(prior.command)!==canonicalPortableCardJson(raw))throw Error('wilds_material_attempt_conflict');
  if(!prior)await tx.put('meta',{command:raw},key);
  return true;
}

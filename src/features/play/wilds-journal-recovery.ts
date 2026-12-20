import {defaultIdentityRepository} from "../../lib/receiz/wildz-active-identity";
import {journalSignerHistory,type JournalCheckpoint} from "../../lib/receiz/local-seal/browser";
import {deferredSeals,isKaiGap,type SealNotice} from "../../lib/receiz/local-seal/deferredSeal";
import {prepareWildzGameImage} from "../../lib/receiz/wildz-game-image-export";
import {journalLibrary,journalChanged} from "./wilds-journal-library";

type Input={bytes:Uint8Array;pageId?:string};
type Output={bytes:Uint8Array;pageId?:string};
export type JournalNotice=SealNotice<Output>;

async function binding(scope:string){
  // Empty queues never ask for a binding. Load the SDK here, then read
  // the current identity and held signer together on every owner check.
  const {createReceizIndexedDbSealStore}=await import("@receiz/sdk/offline");
  const [identity,held]=await Promise.all([defaultIdentityRepository.active(),createReceizIndexedDbSealStore().load()]);
  if(!identity || identity.keyId!==scope || !held)return;
  const {certId,subjectPublicKeyRawB64u:publicKey}=held.cert;
  return {owner:JSON.stringify([scope,identity.actorId,identity.username,certId,publicKey]),certId,publicKey};
}

export function journalRecovery(scope:string,display:(rows:JournalNotice[])=>void,failed:(message:string)=>void){
  const signer=async()=>{
    const current=await binding(scope);
    if(!current)throw Error("deferred_signer_changed");
    return current;
  };
  const queue=deferredSeals<Input,Output,JournalCheckpoint>({
    surface:"wildz.journal:"+scope,
    owner:async()=>(await binding(scope))?.owner,
    history:async()=>journalSignerHistory(await signer()),
    prepare:async checkpoint=>{
      await journalSignerHistory({...await signer(),checkpoint});
    },
    async seal(input,checkOwner){
      await checkOwner();
      const result=await prepareWildzGameImage({bytes:input.bytes,filename:"wildz-journal.png",kind:"journal",allowEnrollment:false});
      return {bytes:result.bytes,pageId:input.pageId};
    },
    display,failed
  });
  return {
    ...queue,
    async retain(item:JournalNotice){
      if(!item.output || item.phase!=="ready")return;
      const {pageId,bytes}=item.output;
      const library=journalLibrary(scope);
      if(pageId)await library.retainMemory(pageId,bytes);
      else await library.collect(new Blob([bytes.slice().buffer],{type:"image/png"}),true);
      await queue.remove(item.id,"ready");
      window.dispatchEvent(new CustomEvent(journalChanged,{detail:scope}));
    }
  };
}

// The SDK reports a Kai interruption before issuing the document. No other
// failure (including rejected certificates, timeouts or storage) is replayed.
export async function signJournal(scope:string,bytes:Uint8Array,label:string,pageId?:string){
  try{
    return await prepareWildzGameImage({bytes,filename:"wildz-journal.png",kind:"journal",allowEnrollment:true});
  }catch(error){
    if(!isKaiGap(error))throw error;
    const queue=journalRecovery(scope,()=>{},()=>{});
    await queue.save({bytes,pageId},label,pageId?JSON.stringify([scope,pageId]):undefined);
    window.dispatchEvent(new CustomEvent(journalChanged,{detail:scope}));
    throw Error("wildz_journal_waiting");
  }
}

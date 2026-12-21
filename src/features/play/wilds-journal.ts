import type { PortableCardAsset } from "./portable-card";
import { isLivingCardAsset } from "./living-card-types";
import type { WildsJourneyMemory } from "./wilds-journey";
import type { GrowthEventKind } from "./growth-engine";
import type { CreatureObserverMemoryTurn } from "./creature-history-types";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";

export const pageKinds = ["arrival","evolution","milestone","trail","note","conversation","photo","voice","clip"] as const;
export type PageKind = typeof pageKinds[number];
export type JournalPage = {
  id:string; at:number; kind:PageKind; text:string; name?:string; companion?:string;
  song?:import("./wildz-radio").SongMemory;
  // Private capture context, excluded from every published edition.
  originalDigest?:string; hasVoice?:boolean; place?:string; printTitle?:string; position?:import("./wilds-world-frame").WorldPoint;
};
export const pageTitles:Record<PageKind,string> = {
  arrival:"First meeting", evolution:"A new form", milestone:"Milestone", trail:"On the trail",
  note:"Field note", conversation:"In their words", photo:"Photograph", voice:"Voice note", clip:"Moving picture"
};
const milestones:Record<GrowthEventKind,string> = {
  active_travel:"Travelled together", ability_mastery:"Mastered an ability", battle_win:"Won a battle",
  bond_moment:"Shared a moment of trust", descendant_milestone:"A family milestone", habitat_discovery:"Discovered a habitat"
};
export function companionCredit(asset?:PortableCardAsset) {
  return asset ? {companion:asset.id,name:asset.manifest.name} : {};
}

export function journalRequest(message:string) {
  const match=/^(?:please\s+)?(?:save|add|put|write|record|remember)\s+(?:(?:that|this|it|this moment|this memory|our conversation|what you said)\s+)?(?:to|in|into)\s+(?:(?:my|the|our)\s+)?(?:field\s+)?journal\b[,:.!?\s-]*(.*)$/i.exec(message.trim());
  return match?.[1]?.trim();
}

export function journalConversation(owner:string, card:PortableCardAsset, turn?:CreatureObserverMemoryTurn):JournalPage|undefined {
  if (!turn || turn.assetId!==card.id || !sameWildzPlayerCoordinate(turn.ownerActorId,owner)) return;
  return {id:"talk:"+turn.digest,kind:"conversation",at:Date.parse(turn.observedAt),...companionCredit(card),
    text:turn.userText+"\n\n"+card.manifest.name+" · "+turn.creatureText};
}

// A display projection only. No commands, saves, or history mutations on open.
export function journalTimeline(cards:readonly PortableCardAsset[], memories:readonly WildsJourneyMemory[], owner:string) {
  const meetings=new Set(memories.filter(m=>m.kind==="met").map(m=>m.companionId));
  const pages:JournalPage[]=memories.map(m=>({id:"trail:"+m.id,at:m.timestamp,kind:m.kind==="met"?"arrival":"trail",
    text:m.label,companion:m.companionId,name:m.companionName}));
  for(const card of cards){
    const credit=companionCredit(card);
    if(!meetings.has(card.id)) pages.push({id:"arrival:"+card.id,at:Date.parse(card.manifest.capturedAt),
      kind:"arrival",text:"The beginning of "+card.manifest.name+"’s story", ...credit});
    if(!isLivingCardAsset(card))continue;
    for(const revision of card.manifest.revisions) {
      if(!["stage","ascension","parenthood"].includes(revision.reason.kind))continue;
      pages.push({id:"form:"+revision.digest,kind:"evolution",text:revision.reason.label,
        at:Date.parse(revision.sealedAt),...credit});
    }
    // Consecutive travel and bond ticks are one milestone per kind per day.
    const days = new Set<string>();
    for(const event of card.manifest.history?.events ?? []){
      if(!sameWildzPlayerCoordinate(event.source.actorId,owner)) continue;
      for(const effect of event.effects){
        if(effect.kind!=="progress")continue;
        for(const growth of effect.growthEvents){
          if(!growth.kind)continue;
          const key=growth.occurredAt.slice(0,10)+growth.kind;
          if(days.has(key))continue;
          days.add(key);
          pages.push({id:"growth:"+card.id+":"+key,kind:"milestone",at:Date.parse(growth.occurredAt),
            text:milestones[growth.kind],...credit});
        }
      }
    }
  }
  return pages.filter(p=>Number.isFinite(p.at)).sort((a,b)=>b.at-a.at);
}

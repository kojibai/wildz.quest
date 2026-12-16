import { verifyAnyWildsCard, sha256PortableBasis, type PortableCardAsset } from '../portable-card';
import { validateAdventureCondition } from '../adventure/card-condition';
import { creatureForm } from '../creature-catalog';
import { CREATURE_CREATION_TECHNIQUE_RULE_V1, projectCreatureCreationTechniquesV1 } from '../creature-capability-identity';
import { constructionProofDigest, freezeConstructionProof } from '../wilds-construction-project';
import type { PlayState } from '../game-state';
export type CreationWorker=Readonly<{assetId:string;subjectId:string;head:string;proofDigest:string;techniques:readonly string[];ready:boolean;reasons:readonly string[]}>;
const workerSubject = (id: string) => `creature:${sha256PortableBasis(id).slice(0,32)}`;

/** Asset IDs are used by Create. Older callers may supply subject IDs. */
export function projectSelectedCreationWorkers(cards: readonly PortableCardAsset[], conditions: PlayState['adventureConditions'], ids: readonly string[]) {
 const wanted = new Set(ids), selected: PortableCardAsset[] = [];
 const bySubject = ids.some(id => id.startsWith('creature:'));
 for (const card of cards) {
  if (wanted.delete(card.id) || (bySubject && wanted.delete(workerSubject(card.id)))) selected.push(card);
  if (!wanted.size) break;
 }
 return projectCreationWorkers(selected, conditions);
}

const cache=new Map<string,CreationWorker>();
export function projectCreationWorkers(cards:readonly PortableCardAsset[],conditions:PlayState['adventureConditions']):readonly CreationWorker[]{
 return Object.freeze(cards.map(card=>{const condition=conditions[card.id],key=`${card.id}:${card.proof.digest}:${card.status}:${condition?constructionProofDigest(condition):'missing'}`;
  const reasons:string[]=[];let techniques:readonly string[]=[];
  try {if(!verifyAnyWildsCard(card).ok)throw Error('The creature proof is invalid.');if(!condition)throw Error('Current creature condition is unavailable.');validateAdventureCondition(condition);const cached=cache.get(key);if(cached)return cached;techniques=projectCreatureCreationTechniquesV1(card,condition);if(!techniques.length)reasons.push(condition.life!=='alive'||condition.retiredAt ? 'Unavailable for building'
    : condition.injuries.some(injury => injury.severity === 3) ? 'Needs treatment before building'
    : condition.fatigue >= 80 ? 'Needs rest before building' : 'Unavailable for building');}catch(error){reasons.push(error instanceof Error?error.message:'Creature unavailable');}
  const result=freezeConstructionProof({assetId:card.id,subjectId:workerSubject(card.id),head:sha256PortableBasis(card.proof.digest),proofDigest:card.proof.digest,techniques,ready:!reasons.length,reasons});if(!reasons.length)cache.set(key,result);if(cache.size>128)cache.delete(cache.keys().next().value!);return result;
 }));
}
export function combineCreationTechniques(workers:readonly CreationWorker[]):readonly string[]{return Object.freeze([...new Set(workers.filter(w=>w.ready).flatMap(w=>w.techniques))].sort());}

// Verify only a requested selection or the visible page. Never treat an
// uninspected card as ready. A new inventory or condition snapshot gets a
// new reader and all admission paths still use projectCreationWorkers.
export function creationCrew(cards: readonly PortableCardAsset[], conditions: PlayState["adventureConditions"]) {
  const projected = new Map<PortableCardAsset,CreationWorker>();
  function resolve(card:PortableCardAsset) {
    const prior = projected.get(card);
    if (prior) return prior;
    const worker = projectCreationWorkers([card],conditions)[0]!;
    if (projected.size >= 64) projected.delete(projected.keys().next().value!);
    projected.set(card,worker);
    return worker;
  }
  const specialists = new Map<string,CreationWorker | undefined>();
  return {
    specialist(skill:string) {
      if (specialists.has(skill)) return specialists.get(skill);
      const element = Object.entries(CREATURE_CREATION_TECHNIQUE_RULE_V1.affinities).find(([,grant]) => grant === skill)?.[0];
      if (!element && skill !== 'assembly' && skill !== 'masonry') return;
      for (const card of cards) {
        const condition = conditions[card.id];
        if (!condition || condition.life !== 'alive' || condition.retiredAt || condition.fatigue >= 80) continue;
        if (element && creatureForm(card.manifest.formId)?.element !== element) continue;
        const worker = resolve(card);
        if (worker.ready && worker.techniques.includes(skill)) {
          specialists.set(skill,worker);
          return worker;
        }
      }
      specialists.set(skill,undefined);
    },
    pick(ids:readonly string[]) {
      if (!ids.length) return [];
      const wanted = new Set(ids), rows:CreationWorker[] = [];
      for (const card of cards) {
        if (wanted.delete(card.id)) rows.push(resolve(card));
        if (!wanted.size) break;
      }
      return rows;
    },
    ready(limit:number) {
      const rows:CreationWorker[] = [];
      for (const card of cards) {
        if (!conditions[card.id]) continue;
        const worker = resolve(card);
        if (worker.ready) rows.push(worker);
        if (rows.length >= limit) break;
      }
      return rows;
    },
    page(start:number, count:number) {
      return cards.slice(start,start+count).map(resolve);
    }
  };
}
export type CreationCrew = ReturnType<typeof creationCrew>;

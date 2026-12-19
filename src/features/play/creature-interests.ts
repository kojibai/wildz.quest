import { reflections } from "./creature-phrasing";
import type { CreatureBrainProjection } from "./creature-consciousness";
import { interests } from "./creature-interest-lines";
import { sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";

// The voice seed belongs to the carried creature. Independent draws keep two
// siblings who agree on a trail from also sharing every greeting and pause.
export function variation(seed:number, channel:number, turn=0) {
  let bits = seed ^ Math.imul(channel,0x9e3779b1) ^ Math.imul(turn,0x85ebca6b);
  bits = Math.imul(bits ^ (bits >>> 16),0x7feb352d);
  bits = Math.imul(bits ^ (bits >>> 15),0x846ca68b);
  return (bits ^ (bits >>> 16)) >>> 0;
}

// Temperament can change with growth or legacy admission. The favorite
// persists, while the interest that wins attention now can change.
export function favoriteInterest(seed:number) {
  return interests[variation(seed,10)%interests.length]!;
}

export function recentDialogue(brain:CreatureBrainProjection, owner?:string) {
  const turns=brain.memory.observedTurns;
  const speaker=owner ?? turns.at(-1)?.ownerActorId;
  return turns.slice(-24).filter(turn=>speaker && turn.assetId===brain.identity.assetId &&
    (turn.ownerActorId===speaker || sameWildzPlayerCoordinate(turn.ownerActorId,speaker)));
}

// A visible invitation can explain the next yes or why even before an
// append settles. Only classify known public lines, never repeat a caption.
export function spokenInterest(line?:string) {
  if (!line) return;
  const direct=interests.find(item=>line.endsWith(item.offer) || line.endsWith(item.thought));
  if (direct) return direct;
  const wonder=reflections.find(item=>line.endsWith(item.wonder));
  return wonder && interests.find(item=>item.place===wonder.place);
}

export function conversationInterest(brain:CreatureBrainProjection, words:string, turns:ReturnType<typeof recentDialogue>) {
  const seed=brain.performance.neuralInterface.seed;
  const favorite=favoriteInterest(seed);
  const last=turns.at(-1);
  const prior=turns.at(-2);
  const priorInterest=spokenInterest(prior?.creatureText);
  const explanation=priorInterest && [priorInterest.why,reflections.find(item=>item.place===priorInterest.place)!.reason]
    .some(reason=>last?.creatureText===reason || last?.creatureText.startsWith(reason+" "));
  const pending=spokenInterest(last?.creatureText) ?? (explanation ? priorInterest : undefined);
  // Direct topic outranks a recent preference. A newer refusal supersedes
  // older enthusiasm. A question alone is never a preference or a sighting.
  const ranked=interests.map((candidate,i)=>{
    let score=variation(seed,20+i,brain.memory.observedTurns.length)/0x100000000;
    if (candidate===favorite) score+=1;
    if (candidate.affinity.test(brain.performance.expression.temperament)) score+=.65;
    if (candidate.topic.test(words)) score+=8;
    let preference=false;
    for(let j=turns.length-1;j>=0;j--) {
      const {userText,creatureText}=turns[j]!;
      const age=turns.length-j;
      if (age<=4 && (creatureText.includes(candidate.thought) || creatureText.includes(candidate.offer))) score-=4/age;
      if (!preference && candidate.topic.test(userText)) {
        if (/^(?:avoid|skip|no more|i (?:hate|dislike|don['’]t like))\b/i.test(userText)) {
          score=-Infinity;
          break;
        }
        if (/^i (?:love|like|enjoy|prefer)\b/i.test(userText)) {
          score+=4/(1+age/8);
          preference=true;
        }
      }
    }
    return {candidate,score};
  }).sort((a,b)=>b.score-a.score);
  return {favorite,pending,focus:ranked.find(item=>Number.isFinite(item.score))?.candidate};
}

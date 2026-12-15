import { sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";
import type { CreatureBrainProjection } from "./creature-consciousness";
import type { CreatureObserverMemoryTurn } from "./creature-history-types";
import { isDeeplyFrozenPlainProofData } from "./immutable-proof-data";

// Like the profile Twin, index complete 1,024-object pages. A bitset
// can rule out a page. A hit must still resolve to the original turn.
// The last turn commits to every predecessor, so a new branch replaces
// just its changed pages. No transcript or query text lives in this index.
export const dialoguePageSize = 1024;
const pageSize = dialoguePageSize;
const wordsByPage = new WeakMap<CreatureObserverMemoryTurn, Uint32Array>();
const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function wordHash(word: string) {
  let hash = 2166136261;
  for (let i = 0; i < word.length; i++) hash = Math.imul(hash ^ word.charCodeAt(i), 16777619);
  return hash >>> 0;
}

// Called only after chain, owner fields, unique ids and head were checked.
// Replays on mutable input continue to use exact scans without any reuse.
export function indexVerifiedDialogue(turns: readonly CreatureObserverMemoryTurn[]) {
  if (turns.length < pageSize || !isDeeplyFrozenPlainProofData(turns)) return;
  for (let end = turns.length - turns.length % pageSize; end; end -= pageSize) {
    const last = turns[end - 1]!;
    if (wordsByPage.has(last)) continue;
    const bits = dialogueWordFilter(turns, end - pageSize, end);
    wordsByPage.set(last, bits);
  }
}

export function dialogueWordFilter(turns: readonly CreatureObserverMemoryTurn[], start = 0, end = turns.length) {
  const bits = new Uint32Array(512);
  for (let i = start; i < end; i++) {
    for (const word of normalize(turns[i]!.userText).split(" ")) {
      const hash = wordHash(word);
      let bit = hash & 16383;
      const step = (hash >>> 16) | 1;
      for (let n = 0; n < 5; n++, bit = (bit + step) & 16383) {
        bits[bit >>> 5] = bits[bit >>> 5]! | (1 << (bit & 31));
      }
    }
  }
  return bits;
}

export function dialogueQuery(assetId: string, owner: string, message: string) {
  const request = /^(?:do you remember )?what (?:did i (?:say|tell you)|i (?:said|told you)) about (.{1,80})$/iu.exec(message.trim());
  if (!request || !owner) return;
  const topic = normalize(request[1]!);
  if (!topic) return;
  const terms = topic.split(" ").flatMap(word => {
    const hash = wordHash(word);
    return Array.from({length:5}, (_,n) => (hash + n * ((hash >>> 16) | 1)) & 16383);
  });
  const phrase = " " + topic + " ";
  return {
    possible: (bits: Uint32Array) => terms.every(bit => bits[bit >>> 5]! & (1 << (bit & 31))),
    find(turns: readonly CreatureObserverMemoryTurn[], start = 0, end = turns.length) {
      for (let i = end - 1; i >= start; i--) {
        const turn = turns[i]!;
        if (turn.assetId !== assetId || !(" " + normalize(turn.userText) + " ").includes(phrase)) continue;
        if (turn.ownerActorId !== owner && !sameWildzPlayerCoordinate(turn.ownerActorId, owner)) continue;
        if (!/\bwhat (?:did i (?:say|tell you)|i (?:said|told you)) about\b/i.test(turn.userText)) return turn;
      }
    }
  };
}

export function dialogueRecall(brain: CreatureBrainProjection, owner: string, message: string) {
  const query = dialogueQuery(brain.identity.assetId, owner, message);
  if (!query) return;
  const turns = brain.memory.observedTurns;
  const immutable = turns.length >= pageSize && isDeeplyFrozenPlainProofData(turns);
  for (let end = turns.length; end > 0;) {
    const start = Math.floor((end - 1) / pageSize) * pageSize;
    const bits = immutable && end - start === pageSize && wordsByPage.get(turns[end - 1]!);
    if (!bits || query.possible(bits)) {
      const match = query.find(turns, start, end);
      if (match) return match;
    }
    end = start;
  }
}

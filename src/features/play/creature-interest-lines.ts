import type { WildsDiscoverySiteFamily } from "./wilds-discovery-sites";

// Each invitation carries its own reason and next move. Resolve them from
// the actual spoken line on reopen, without persisting a dialogue state.
export const interests = [
  {
    place:"cave", topic:/\b(?:caves?|sounds?|echo(?:es)?|listening)\b/i, affinity:/quiet|shy|watchful|patient|cautious/i,
    detail:"the moment a sound comes back", thought:"I wonder if an echo ever gets the last word.",
    offer:"Want to play the echo game?", yes:"You hum first. I'll try to send it back a little softer.",
    why:"I like hearing a loud sound turn shy on its way back."
  },
  {
    place:"mountain-pass", topic:/\b(?:peaks?|mountains?|sky|heights?|summit)\b/i, affinity:/bold|brave|daring|courage/i,
    detail:"the highest point on the horizon", thought:"I wonder how small my home would look from above.",
    offer:"Shall we pick a peak to aim for?", yes:"You choose. I'll look for the end of the trail.",
    why:"From up high, a winding trail looks small enough to hold."
  },
  {
    place:"spring", topic:/\b(?:springs?|water|rain|ripples?|waves?)\b/i, affinity:/gentle|calm|tender|serene/i,
    detail:"the first ring a drop makes", thought:"Where does a ripple end if nothing gets in its way?",
    offer:"Could we look for a little water?", yes:"Let's find still water. You make the first ripple.",
    why:"A single drop can make the whole surface move. I like that."
  },
  {
    place:"ruin", topic:/\b(?:ruins?|stones?|patterns?|shapes?)\b/i, affinity:/curious|clever|alert|inventive/i,
    detail:"a pattern hidden in plain sight", thought:"Can two stones have the same markings?",
    offer:"Want to hunt for matching shapes?", yes:"Pick a shape. I'll look for it upside down.",
    why:"I love spotting the tiniest difference."
  },
  {
    place:"canopy-route", topic:/\b(?:leaves|leaf|trees?|forest|wind|breeze)\b/i, affinity:/mischiev|playful|spirited/i,
    detail:"the way leaves turn in a breeze", thought:"Could I follow the wind with my eyes shut?",
    offer:"Want to try guessing the wind?", yes:"I'll listen. You tell me if I'm right.",
    why:"I like how the wind sneaks up on me."
  },
  {
    place:"hidden-valley", topic:/\b(?:valleys?|tracks?|animals?|hares?|birds?|wildlife)\b/i, affinity:/protective|loyal|steady|reserved/i,
    detail:"the tiniest trail of tracks", thought:"How far can tiny feet travel in one day?",
    offer:"Shall we look for little tracks?", yes:"Soft steps. Can you tell a hop from a run?",
    why:"I like to look without scaring anyone."
  }
] as const satisfies readonly {place:WildsDiscoverySiteFamily; topic:RegExp; affinity:RegExp;
  detail:string; thought:string; offer:string; yes:string; why:string}[];

// Interleave by subject. One optional pack covers a question and its
// follow-ups. Neither private speech nor a creature name enters the bank.
export const interestLines = [
  ...interests.map(item=>item.offer),
  ...interests.map(item=>item.thought),
  ...interests.map(item=>item.why),
  ...interests.map(item=>item.yes),
  ...interests.map(item=>"I love " + item.detail + "."),
  ...interests.map(item=>"I'd stop for " + item.detail + "."),
  "I'd pick you for my team.", "My turn to choose!", "Just a little way at first.",
  "Let's try something together.", "You can lean on me for a while. No hurry.", "Could I keep you company for a bit?"
];

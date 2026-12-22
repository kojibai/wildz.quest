import type {Lines} from "./wildz-radio";

// Shared vocabulary for the prepared openings, endings and the passage
// actually heard at a mid-song handoff. The bits represent motifs only.
const motifs=[
  /\b(stars?|sky|wings?|fly|rise|rising|skies|ascend|ascension|air)\b/g,/\b(sea|oceans?|tides?|water|waves?|river|depths?|swim)\b/g,
  /\b(flames?|fire|burn|ignite|forge)\b/g,/\b(roots?|gardens?|trees?|flowers?|bloom)\b/g,
  /\b(light|shine|glow|dawn|sun)\b/g,/\b(night|moon|dark|shadow|dreams?)\b/g,
  /\b(heart|love|together|kiss|hold)\b/g,/\b(home|return|belong|remember)\b/g,
  /\b(breaths?|breathe|silence|peace|stillness|quiet)\b/g,/\b(dance|beat|rhythm|move|ritmo|mueve|pulse)\b/g,
  /\b(fight|war|power|battle|blade|thunder|fearless|conquer)\b/g,
  /\b(maze|labyrinth|echoes?|beneath|stone|cave|hidden|whispers?)\b/g,
  /\b(new|change|begin|become|born|tomorrow|awakening|again)\b/g,
  /\b(mercy|heal|soft|rest|care|safe|gentle|grace)\b/g
];
export function themes(lines:Lines,title=""){
  const text=lines.map(line=>line[1]).join(" ").toLowerCase();
  // A single passing reference in a long verse is a weak reason to pick a
  // song. Give the refrain and the named subject more weight than stray words.
  const threshold=Math.max(2,Math.ceil(lines.length/17));
  return motifs.reduce((mask,re,i)=>{
    const count=(text.match(re)?.length??0)+(title.match(re)?threshold:0);
    return count>=threshold?mask|(1<<i):mask;
  },0);
}

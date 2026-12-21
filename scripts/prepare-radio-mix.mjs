// Run with the path to BJ Klock's built dist directory. Only transition
// measurements are emitted. No recordings or lyrics ship in the game bundle.
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {KAI_CHAKRA_GEOMETRY} from "../src/features/play/kai-klok-moment.ts";
import {inRotation} from "../src/features/play/wildz-radio.ts";

const root=process.argv[2];
if(!root)throw Error("Expected a catalog directory");
const rows=JSON.parse(readFileSync(join(root,"music.json"),"utf8"));
const output={};
const hz=25;
// Compare each Kai polygon's span in beats with nearby off-beat lags.
// This measures recurring accents, not a claim about a song's time signature.
function accentCycles(hits,tempo){
  if(!tempo)return 0;
  const beat=hz*60/tempo;
  function similarity(lag){
    let dot=0,left=0,right=0;
    for(let i=lag;i<hits.length;i++){
      const a=hits[i],b=hits[i-lag];
      dot+=a*b;
      left+=a*a;
      right+=b*b;
    }
    return dot/(Math.sqrt(left*right)||1);
  }
  const scores=Object.values(KAI_CHAKRA_GEOMETRY).map(({sides})=>{
    const lag=Math.round(beat*sides),offset=Math.round(beat*.35);
    const peak=Math.max(similarity(lag-1),similarity(lag),similarity(lag+1));
    const floor=(similarity(lag-offset)+similarity(lag+offset))/2;
    return {sides,score:peak-floor};
  }).sort((a,b)=>b.score-a.score);
  const threshold=Math.max(.08,scores[0].score*.85);
  return scores.slice(0,2).reduce((mask,{sides,score})=>score>=threshold?mask|(1<<sides):mask,0);
}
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
function themes(lines,title=""){
  const text=lines.map(line=>line[1]).join(" ").toLowerCase();
  // A single passing reference in a long verse is a weak reason to pick a
  // song. Give the refrain and the named subject more weight than stray words.
  const threshold=Math.max(2,Math.ceil(lines.length/17));
  return motifs.reduce((mask,re,i)=>{
    const count=(text.match(re)?.length??0)+(title.match(re)?threshold:0);
    return count>=threshold?mask|(1<<i):mask;
  },0);
}
for(const {id,record,src,lyrics,title} of rows){
  if(!inRotation(id))continue;
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id))throw Error("Invalid ID");
  const key=record?.media?.toLowerCase()??new URL(src).pathname.split("/").pop().replace(/\.mp3$/,"");
  if(!/^[a-f0-9]{64}$/.test(key))throw Error("Missing recording digest for "+id);
  const bytes=readFileSync(join(root,"energy",id+".bin"));
  if(bytes.length%3 || bytes.length<30*hz*3)throw Error("Missing envelope for "+id);
  const size=bytes.length/3;
  const power=new Float32Array(size),hits=new Float32Array(size);
  let sum=0;
  for(let i=0;i<size;i++){
    const j=3*i;
    power[i]=.4*bytes[j]+.4*bytes[j+1]+.2*bytes[j+2];
    sum+=power[i];
    if(i)hits[i]=Math.max(0,power[i]-power[i-1])+.6*Math.max(0,bytes[j+2]-bytes[j-1]);
  }
  // Compare positive attacks at beat intervals and their multiples. Omit
  // unreliable tempos so a free-time opening never forces a fictitious grid.
  let best=0,tempo=0;
  for(let bpm=72;bpm<=150;bpm++){
    let score=0;
    for(let n=1;n<=4;n++){
      const lag=Math.round(hz*60*n/bpm);
      let dot=0,norm=0;
      for(let i=lag;i<size;i++){
        dot+=hits[i]*hits[i-lag];
        norm+=hits[i]*hits[i];
      }
      score+=dot/(norm||1);
    }
    if(score>best){best=score;tempo=bpm;}
  }
  if(best<1.1)tempo=0;
  const first=Math.round((lyrics?.[0]?.[0]??0)*hz/1000);
  const last=Math.round((lyrics?.at(-1)?.[0]??0)*hz/1000);
  // Come in just ahead of a musical attack, leaving a vocal lead-in. Keep
  // short intros intact. Trim only a quiet tail after the last sung line.
  let attack=0,tail=0;
  for(let i=0;i<Math.min(18*hz,first-5*hz);i++)if(hits[i]>hits[attack])attack=i;
  const entry=Math.max(0,attack-4);
  while(tail<10*hz && size-tail>last+3*hz && power[size-1-tail]<18)tail++;
  // A few preferred hand-offs per minute, near a lull before a lyric.
  const breaks=[];
  for(let i=1;i<(lyrics?.length??0);i++){
    const ms=lyrics[i][0];
    if(ms-lyrics[i-1][0]<4000)continue;
    const end=Math.round(ms*hz/1000);
    if(end<12*hz || end>=size-12*hz)continue;
    let quiet=end-1;
    for(let j=end-2*hz;j<end;j++)if(power[j]<power[quiet])quiet=j;
    if(power[quiet]<sum/size*.7 && quiet-(breaks.at(-1)??0)>hz*8)breaks.push(quiet);
  }
  const lines=lyrics??[];
  // Tempo, density, entry, quiet tail, vocal lead, opening/closing motifs,
  // whole-song motifs, accent cycles, then exits. All times use 25 Hz units.
  const points=[tempo,Math.round(sum/size),entry,tail,Math.max(0,first-entry),
    themes(lines.slice(0,16)),themes(lines.slice(-16)),themes(lines,title.toLowerCase()),accentCycles(hits,tempo),...breaks];
  // Different releases can share audio but carry different timed words.
  output[id+":"+key]=points;
}
writeFileSync(new URL("../app/api/wildz/radio/mix-points.json",import.meta.url),
  "{\n"+Object.keys(output).sort().map(k=>'  "'+k+'": '+JSON.stringify(output[k])).join(",\n")+"\n}\n");

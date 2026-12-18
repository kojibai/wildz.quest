import { motifs } from "./wilds-portrait-motifs";
import {creatureJourney} from "./creature-journey";
import { projectCreatureExpression, standingPortraitBody, type CreatureExpression } from "./wilds-creature-expression";
import { discoveryMark, portraitTraits } from "./wilds-portrait-traits";
import { wildsFaceUnit as unit } from "./wilds-face-motion";
import { inheritedCreatureColor } from "./wilds-inherited-color";
import {deriveBirthGenome} from './heartbound-genome';
import {renderHeartboundSvg,type HeartboundPose} from './heartbound-renderer';
import {currentCreatureHistoryProjection,currentLivingGenome} from './living-card-proof';
import {isLivingCardAsset} from './living-card-types';
import type {LivingCardGenome} from './living-card-types';
import {sha256PortableBasis,type PortableCardAsset} from './portable-card';
import {projectCardCreatureLevelAppearance} from './wilds-creature-level-appearance';
import {projectWildsBiome} from './wilds-biome';
import {sampleWildsTerrain,WILDS_TERRAIN_TILE_SIZE} from './wilds-terrain-authority';

export const WILDS_COLLECTIBLE_ART_EDITION='wildz.collectible-portrait.v1';
const xml=(text:string)=>text.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const color=(value:string)=>/^(?:#[a-f0-9]{3,8}|(?:hsl|rgb)a?\([\d\s.,%+-]+\))$/i.test(value)?value:'#8ebfaf';
/** An illustrated view of sealed discovery geography, not a historical screenshot
 * of player construction/weather. Legacy cards use an identified genome habitat. */
export function projectWildsCardArtHabitat(asset:PortableCardAsset,genome:LivingCardGenome){
 const traits=asset.manifest.variant.traits;
 const discovery='identity' in traits&&traits.identity.version===3?traits.identity.discovery:null;
 if(discovery){const {x,z}=discovery.location;
  const tile=projectWildsBiome(Math.floor(x/WILDS_TERRAIN_TILE_SIZE),Math.floor(z/WILDS_TERRAIN_TILE_SIZE),0,0),terrain=sampleWildsTerrain(x,z);
  return {source:'sealed-discovery-location' as const,x,z,region:terrain.regionId,water:terrain.waterDepth>0,rock:terrain.surface==='rock',seed:`${x}:${z}:${tile.seed}`,ground:tile.ground.base,canopy:tile.canopy.deep,landmark:tile.landmark.kind};
 }
 return {source:'genome-habitat' as const,x:null,z:null,region:genome.anatomy.aura,water:genome.anatomy.aura==='tide',rock:genome.anatomy.aura==='stone',seed:genome.identityAnchor,ground:'#315349',canopy:'#123832',landmark:'none'};
}

function texture(kind:LivingCardGenome['surface']['kind'],id:string,seed:string){
 const strokes=Array.from({length:12},(_,i)=>{const x=Math.round(unit(seed,i)*24),y=Math.round(unit(seed,i+31)*24);
  return kind==='scale'||kind==='shell'?`<path d="M${x-4} ${y}q4 7 8 0"/>`:kind==='feather'?`<path d="M${x} ${y-4}q-5 8 0 13m0-9-4 3m4 0 4-3"/>`:kind==='energy'?`<circle cx="${x}" cy="${y}" r=".8"/>`:`<path d="M${x} ${y}q-2 3-1 5"/>`;
 }).join('');
 return `<pattern id="${id}" width="26" height="26" patternUnits="userSpaceOnUse"><g fill="none" stroke="#fff6db" stroke-width=".7" opacity=".35">${strokes}</g></pattern>`;
}

function scenery(habitat:ReturnType<typeof projectWildsCardArtHabitat>,genome:LivingCardGenome,id:string){
 const glow=color(genome.palette.glow),canopy=color(habitat.canopy),ground=color(habitat.ground);
 const aura=genome.anatomy.aura, tide=habitat.water, rock=habitat.rock;
 const seed=sha256PortableBasis(habitat.seed).slice(7,15);
 const n=(i:number,max:number)=>Math.floor(unit(seed,i)*max);
 const sun=76+n(1,88), horizon=234+n(2,32);
 const light=tide?'#ffdec1':rock?'#ffe08f':'#fff4bd';
 const sky={tide:'#215e98',leaf:'#157469',stone:'#754761',spark:'#583b96',ember:'#b83d40',prism:'#7c468a'}[aura];
 const dusk={tide:'#63e9ff',leaf:'#ffe583',stone:'#f9b378',spark:'#ff9671',ember:'#ffdc74',prism:'#fc9fd6'}[aura];
 const defs=`<linearGradient id="${id}-sky" x2="0" y2="1"><stop stop-color="#0a142f"/><stop offset=".32" stop-color="${sky}"/><stop offset=".64" stop-color="${dusk}"/><stop offset=".85" stop-color="${ground}"/><stop offset="1" stop-color="#05192b"/></linearGradient>
 <radialGradient id="${id}-dawn"><stop stop-color="${light}"/><stop offset=".21" stop-color="${light}" stop-opacity=".64"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient>
 <linearGradient id="${id}-mist" x2="0" y2="1"><stop stop-color="${light}" stop-opacity=".75"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></linearGradient>
 <radialGradient id="${id}-edge"><stop offset=".44" stop-color="#021024" stop-opacity="0"/><stop offset="1" stop-color="#020922" stop-opacity=".72"/></radialGradient>
 <radialGradient id="${id}-pool"><stop stop-color="#030c21" stop-opacity=".92"/><stop offset="1" stop-color="#030c21" stop-opacity="0"/></radialGradient>`;
 // Paint the skyline as two broken, backlit ridges with a valley behind the face.
 const ridges=[0,1].map(k=>{
   const line=Array.from({length:19},(_,i)=>`${i*32-8} ${horizon+42*k-Math.round(Math.abs(i-9)*9)-n(20+i+k*29,rock?83:45)}`).join(' ');
   return `<path d="M${line}V440H-8Z" fill="${k?canopy:sky}" opacity=".67" stroke="${light}" stroke-width="1.5"/><path d="M${line}V440H-8Z" fill="url(#${id}-mist)" opacity=".34"/>`;
 }).join('');
 const spires=Array.from({length:14},(_,i)=>{
   const x=i<7?i*23:560-(i-7)*23,h=42+n(70+i,78)+Math.round(Math.abs(x-280)*.14);
   return `M${x} 343v-${h}l-13 42 8-3-17 31 12-3-21 34 16-4-24 40h78l-23-40 15 4-21-34 12 3-17-31 9 3-14-42Z`;
 }).join('');
 const arch=habitat.landmark==='root-arch' ? `<path d="M-14 340Q-7 36 188 64Q22 66 40 334M574 340Q567 36 372 64Q538 66 520 334" fill="${canopy}"/>` : '';
 const water=tide?`<path d="M0 288Q150 273 290 290T560 280V440H0Z" fill="#12385d"/><path d="${Array.from({length:24},(_,i)=>`M${n(i+145,506)} ${293+n(i+173,74)}h${10+n(i+210,53)}`).join('')}" stroke="${glow}" stroke-width="2" opacity=".6"/>`:'';
 const sparkles=Array.from({length:36},(_,i)=>{
   const x=(i+Math.floor(i/4))%2?20+n(i+270,144):395+n(i+310,143),y=64+n(360+i,277);
   return i%4?`<circle cx="${x}" cy="${y}" r="${1+n(400+i,3)}" opacity=".${3+n(450+i,7)}"/>`:`<path d="M${x} ${y-11}q1 10 8 11-7 1-8 11-1-10-8-11 7-1 8-11Z"/>`;
 }).join('');
 const foliage=[0,1].map(side=>{
   const blades=Array.from({length:12},(_,i)=>{
     const x=n(500+i+side*12,136), y=360+n(550+i+side*12,44), h=22+n(580+i+side*12,82);
     return `M${x} ${y}q-10 -${h/2} -${h} -${h}q${h} 20 ${h} ${h}Z`;
   }).join('');
   return `<g transform="${side?'translate(560 0) scale(-1 1)':'translate(0 0)'}"><path d="M0 301L65 349 132 356 190 412H0Z" fill="#081a30"/><path d="${blades}" fill="#071729" stroke="${glow}" stroke-opacity=".58" stroke-width="1.6"/></g>`;
 }).join('');
 const atmosphere=aura==='tide'
   ? `<path d="M0 301Q63 190 133 207Q61 208 75 257T191 302L250 362H0ZM560 322Q514 218 426 241Q504 257 458 293T320 350H560Z" fill="#1f729f" stroke="#a5f6ff" stroke-width="4"/><path d="M0 336Q114 257 161 325T397 325 560 311V440H0Z" fill="#143568" opacity=".8"/>`
   : aura==='spark'||aura==='ember'
   ? `<path d="M93 37L147 129 113 120 175 245 60 103 104 115ZM509 63L440 179 475 167 414 259 517 143 478 156Z" fill="${light}" opacity=".83"/>`
   : '';
 const back=`<rect width="560" height="440" fill="url(#${id}-sky)"/>
 <g transform="${n(3,2)?'translate(560 0) scale(-1 1)':'translate(0 0)'}">
 <circle cx="${sun}" cy="147" r="208" fill="url(#${id}-dawn)"/><circle cx="${sun}" cy="147" r="36" fill="${light}"/>
 <path d="M0 152Q103 151 212 156L0 162M52 128L280 121 187 129Z" fill="#fffce6" opacity=".63"/>
 <path d="M0 14L396 390 253 390Z M50 0L470 326 408 319Z" fill="${light}" opacity=".14"/></g>
 ${ridges}<path d="${spires}" fill="#092335" opacity=".73"/>${arch}
 <path d="M0 255Q145 322 280 304T560 245V440H0Z" fill="${ground}"/>${water}${atmosphere}
 <ellipse cx="280" cy="268" rx="225" ry="169" fill="url(#${id}-dawn)" opacity=".74"/>
`;
 const front=`${foliage}<rect width="560" height="440" fill="url(#${id}-edge)"/><g fill="${light}">${sparkles}</g>`;
 return {defs,back,front};
}

// The collectible pose uses the same slot order and growth transforms as
// Heartbound. Only replace the illustrated contours inside the standing pose.
function standingPortrait(body:string, genome:LivingCardGenome, id:string, traits:CreatureExpression) {
 const p=genome.presentation;
 if(!p || !standingPortraitBody(genome)) return body;
 const fur=genome.surface.kind==='fur', bird=p.archetype==='bird';
 const plush=p.body.build==='plush', broad=p.body.build==='guardian';
 const frame=genome.identity!.body;
 const width=Math.round(p.body.torso*(broad?103:plush?90:84)*traits.trunk);
 const shoulder=width-17+Math.round((frame.shoulder-1)*32);
 const chestWidth=frame.build==="guardian"||frame.build==="armored"?86:frame.build==="plush"?80:70;
 const waist=frame.build==="athletic"||frame.build==="long"?89:100;
 const limbMark=p.markings.placement.includes("limb");
 const placement=traits.markings?.placement??"";
 const hip=(plush?35:24)+Math.round((frame.hip-1)*25);
 const paw=p.body.paw*(1+(frame.paw-1)*.38), stance=Math.round(width*.58+traits.balance*36);
 const primary=`url(#${id}-primary)`, secondary=`url(#${id}-secondary)`, glow=`url(#${id}-glow)`;
 const line='#122032';
 const pair=(draw:(side:number)=>string)=>[-1,1].map(side=>`<g transform="translate(280 0) scale(${side} 1)">${draw(side)}</g>`).join('');
 const torso=`<g data-portrait-build="${p.body.build}" transform="translate(280 0) scale(${(width/100).toFixed(2)} 1)">
 <path d="M-70 212C-${chestWidth} 254 -112 276 -${waist} 336C-83 423 81 423 ${waist} 336C112 276 ${chestWidth} 248 70 212Q0 171-70 212Z" fill="${primary}" stroke="${line}" stroke-width="4"/>
 <path d="M-39 239C-18 275-69 282-58 338C-46 399 46 399 58 338C69 282 18 275 39 239Z" fill="url(#${id}-down)" opacity=".89"/>
 <path d="M-57 268Q0 315 57 268L28 306 17 297 0 316-17 297-28 306Z" fill="${secondary}" opacity=".46"/>
 ${placement.includes("chest")?discoveryMark(traits,0,321,1.1):""}
 ${placement.includes("flank")?discoveryMark(traits,76,342,.95)+discoveryMark(traits,-76,342,.95):""}
 </g>`;
 const hind=pair(()=>`<g transform="translate(${stance} 0)">
 <path d="M-27 341Q${hip} 273 ${hip+13} 340Q${hip+21} 386 15 409L-20 405Z" fill="${primary}" stroke="${line}" stroke-width="4"/>
 <g transform="translate(7 398) scale(${paw.toFixed(2)})">
 <path d="M-30 7Q-31-25 -7-25C14-28 42-8 35 9Q31 16 22 15Q15 22 5 17Q-5 21-10 16Q-30 21-30 7Z" fill="${bird?secondary:primary}" stroke="${line}" stroke-width="3"/>
 <path d="M-27 5Q-20-7-10 0Q-4-10 6-2Q17-8 23 1Q29-1 33 6Q28 14 22 12Q16 18 6 14Q-2 19-10 13Q-24 17-27 5" fill="url(#${id}-toes)"/>
 <path d="M-10 15Q-14 6-8 1M6 16Q1 6 8 1M22 14Q18 7 22 3" stroke="${line}" opacity=".72" stroke-width="2.7" fill="none" stroke-linecap="round"/>
 <path d="M-23 4Q-21 1-17 1M-6 2Q-4-1 0-1M10 1Q14-1 17 1" fill="none" stroke="#fff2d4" stroke-width="2.4" stroke-linecap="round" opacity=".58"/>
 <path d="M-22-9Q-9-25 10-16Q-3-16-22-9" fill="#fff6cf" opacity=".6"/>
 ${placement.includes("paws")?discoveryMark(traits,2,-8,.74):""}</g></g>`);
 const fore=pair(side=>{
   const reach=Math.round(35*(p.body.limb*traits.stride-1));
   const wave=traits.greeting==="paw-wave"||traits.gesture==="paw-wave";
   const lift=(p.body.posture==='curious'||p.body.posture==='cuddly'||wave)&&side===1;
   const angle=lift? (wave?-84:-53) : side===1? -11 : 12;
   return `<g transform="translate(${shoulder} 242) rotate(${angle}) scale(1 ${(1+reach/100).toFixed(2)})">
   <path d="${bird?'M-10-12Q27-18 41 31L75 81Q56 85 45 70Q52 86 49 94Q29 93 18 75L17 90Q-22 65-10-12Z':'M-17-12Q23-27 33 22Q39 45 25 67C36 87 21 101 5 99C-8 105-30 91-25 73Q-8 36-17-12Z'}" fill="${primary}" stroke="${line}" stroke-width="3.8" stroke-linejoin="round"/>
   ${bird?`<path d="M3 9Q12 51 45 70M0 31Q5 62 18 75" fill="none" stroke="${glow}" stroke-width="4"/>`:`<path d="M-16 52Q9 68 30 49L26 61Q6 78-22 67Z" fill="${secondary}" opacity=".7"/>
   <path d="M-9 96Q-11 88-6 84M7 98Q4 90 10 86" fill="none" stroke="${line}" stroke-width="3.5" stroke-linecap="round" opacity=".6"/>`}
   ${!bird && lift ? `<g transform="translate(4 81) rotate(6)" stroke="#3e193e" stroke-width="1.6" fill="url(#${id}-pad)">
     <path d="M-9 3Q-4-7 2-5Q13-1 11 6Q9 10 3 8Q0 7-5 9Q-14 10-9 3"/>
     <ellipse cx="-13" cy="-5" rx="4.3" ry="5"/><ellipse cy="-11" rx="4.8" ry="5.3"/><ellipse cx="13" cy="-6" rx="4.3" ry="5"/>
   </g>`:""}
   ${limbMark?`<path d="M-13 39Q5 52 29 35" fill="none" stroke="${glow}" stroke-width="6" stroke-linecap="round"/>`:""}
   ${placement.includes("shoulders")?discoveryMark(traits,9,19,.9):""}
   </g>`;
 });
 const mane=fur||bird?`<path d="M185 216Q210 240 179 260Q196 267 209 258Q209 271 196 278Q214 284 231 272Q228 286 221 292Q246 296 254 285Q261 298 280 308Q299 298 306 285Q314 296 339 292Q332 286 329 272Q346 284 364 278Q351 271 351 258Q364 267 381 260Q350 240 375 216Z" fill="url(#${id}-down)" stroke="${line}" stroke-width="3" stroke-linejoin="round"/>
 <path d="M200 241Q228 269 245 256L240 272Q256 275 269 265L280 286L291 265Q304 275 320 272L315 256Q332 269 360 241Q341 265 323 263L330 278Q306 283 296 276L280 297L264 276Q254 283 230 278L237 263Q219 265 200 241" fill="${secondary}" opacity=".22"/>
 <path d="M222 263Q236 272 245 260M252 278Q262 278 267 273L280 294M338 263Q324 272 315 260M308 278Q298 278 293 273L280 294" fill="none" stroke="#fffbe0" stroke-width="3.4" opacity=".85" stroke-linecap="round"/>`:'';
 return body
  .replace(/(<g data-slot="left_hindlimb">)(?:<path [^>]*\/>){2}/,`$1${hind}`)
  .replace(/(<g data-slot="torso"><g [^>]*>)(?:<path [^>]*\/>){2}/,`$1${torso}`)
  .replace(/(<g data-slot="left_forelimb">)(?:<path [^>]*\/>){2}/,`$1${fore}`)
  .replace('<g data-slot="neck_ruff">','<g data-slot="neck_ruff">'+mane);
}

// Extra pigment stays inside the existing face assembly and follows its poses.
function polishPortrait(body:string, genome:LivingCardGenome, id:string, traits:CreatureExpression) {
 const profile=genome.presentation;
 if(!profile) return body;
 const mark=profile.markings;
 const ink=`url(#${id}-accent)`, luminous=`url(#${id}-glow)`;
 const motif=Object.hasOwn(motifs,mark.topology)?motifs[mark.topology]:motifs.constellation;
 const emblem=(x:number,y:number,scale:number)=>`<path d="${motif}" transform="translate(${x} ${y}) scale(${scale.toFixed(2)})" fill="${luminous}" stroke="#fff6cf" stroke-width="2" stroke-linejoin="round"/>`;
 const lines=[-1,1].map(side=>{
   const size=.68+mark.density*.34+side*mark.asymmetry*.24;
   return `<g transform="translate(280 170) scale(${(side*size).toFixed(2)} 1)">
    <path d="M68 26Q99 19 110 3Q103 30 68 26M80 36Q98 32 104 26Q99 40 80 36" fill="${ink}" opacity=".86"/>
    <circle cx="71" cy="16" r="3.3" fill="#fff5d0"/><circle cx="82" cy="11" r="2.3" fill="#fff5d0"/></g>`;
 }).join('');
 const soft=genome.surface.kind==='fur';
 const muzzle=soft?`<g transform="translate(280 199) scale(${profile.face.muzzle})"><path d="M-61 4Q-53-28-13-17Q0-28 13-17Q53-28 61 4Q45 46 0 36Q-45 46-61 4Z" fill="url(#${id}-down)" opacity=".92"/><path d="M-14-15Q0-23 14-15Q0 5-14-15Z" fill="#17243a"/></g>`:'';
 const fluff=soft?`<path d="M169 168Q169 187 142 196Q151 202 164 200Q158 210 149 212Q171 221 187 214Q184 223 176 227Q203 230 218 208M391 168Q391 187 418 196Q409 202 396 200Q402 210 411 212Q389 221 373 214Q376 223 384 227Q357 230 342 208" fill="url(#${id}-primary)"/>`:'';
 const placement=traits.markings?.placement??"";
 const detail=placement.includes("forehead")?discoveryMark(traits,280,52,.92):
  placement.includes("cheeks")?discoveryMark(traits,194,174,.74)+discoveryMark(traits,366,174,.74):"";
 const face=fluff+muzzle+detail+`<path d="M191 76Q219 21 287 26Q222 35 191 76Z" fill="#fff7dc" opacity=".45"/>`
  +(mark.placement.includes("forehead")?emblem(280,87,.86+mark.density*.33):'')
  +(/eye|cheek|face/.test(mark.placement)?lines:'');
 const chest=mark.placement.includes("chest")?emblem(body.includes("data-portrait-build=")?0:280,354,1.1+mark.density*.4):'';
 return body.replace(/(<g data-slot="face_markings"><g [^>]*>)/, `$1${face}`)
   .replace(/(<g data-slot="torso"><g [^>]*>.*?)<\/g><\/g>/s, `$1${chest}</g></g>`)
   .replaceAll('stroke="#fff" stroke-width="7"',soft?'stroke="#432136" stroke-width="5"':'stroke="#fff" stroke-width="7"');
}

/** The admitted history supplies the finish. Cache by immutable revision only. */
function readCardFinish(asset: PortableCardAsset) {
 const continuity = isLivingCardAsset(asset) ? currentCreatureHistoryProjection(asset).continuity : undefined;
 const events = continuity?.events ?? [];
 let care = "none";
 for (let i=events.length-1; i>=0; i--) {
  const kind = events[i].kind;
  if (kind==="feed" || kind==="comfort" || kind==="treat" || kind==="neglect") {
   care = kind;
   break;
  }
 }
 return {
  care, events: Math.min(24,events.length),
  saturation: 1 + Math.min(12,continuity?.relationships.length ?? 0)*.025,
  hue: Math.min(12,continuity?.discoveries.length ?? 0)*2
 };
}

const finishes = new WeakMap<PortableCardAsset, ReturnType<typeof readCardFinish>>();
export function projectWildsCardFinish(asset: PortableCardAsset) {
 const cached = finishes.get(asset);
 if (cached) return cached;
 const finish = readCardFinish(asset);
 if (Object.isFrozen(asset)) finishes.set(asset,finish);
 return finish;
}

function historyPaint(finish: ReturnType<typeof readCardFinish>, id:string) {
 if (!finish.events) return "";
 const neglected = finish.care === "neglect";
 const saturation = neglected ? .7 : finish.saturation;
 const hue = neglected ? 0 : finish.hue;
 if (saturation===1 && hue===0) return "";
 const shade = neglected ? '<feColorMatrix values=".82 0 0 0 0  0 .82 0 0 0  0 0 .82 0 0  0 0 0 1 0"/>' : '';
 return `<filter id="${id}-history" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="${saturation}"/><feColorMatrix type="hueRotate" values="${hue}"/>${shade}</filter>`;
}

// The marks live inside the authored torso transform, below the face and
// behind the paws. Their placement survives resizing, leveling and healing.
function journeyMarks(asset: PortableCardAsset, id: string) {
 const memory = creatureJourney(asset);
 if (!memory) return "";
 const {side, angle, warmth, damage, mending} = memory;
 let silk = "";
 if (warmth) {
  const count = Math.min(5, Math.ceil(Math.log2(1 + memory.bond)));
  const arc = Math.round(unit(asset.id, 93) * 20);
  const lights = Array.from({length:count}, (_,i) => {
   const y = i * 11, x = 7 * Math.sin(i + arc);
   return `<path transform="translate(${x.toFixed(1)} ${y}) scale(${i ? ".82" : "1.18"})" d="M0 -8Q1 -1 7 0Q1 1 0 8Q-1 1 -7 0Q-1 -1 0 -8Z" fill="url(#${id}-glow)" stroke="#fff7d4" stroke-width="1.6"/>`;
  }).join("");
  silk = `<g data-bond-lights="${count}" transform="translate(${memory.bondSide*23} 313) rotate(${memory.bondSide*(9+arc/2)})" opacity="${(.68+.32*warmth).toFixed(2)}">${lights}</g>`;
 }
 if (!damage && !mending) return silk;
 const cut = "M-16 11Q-8 1 -3 0L-1 2Q7 -6 17 -11M-6 13Q0 6 9 2";
 const depth = (.24 + .68 * damage).toFixed(2);
 return silk + `<g data-battle-mark="${mending ? damage ? "mending" : "healed" : "hurt"}" transform="translate(${side*42} 339) scale(${side} 1) rotate(${angle})" fill="none" stroke-linecap="round" stroke-linejoin="round">
 <path d="${cut}" stroke="#3a1e3b" opacity="${depth}" stroke-width="${(2+5*damage).toFixed(2)}"/>
 <path d="${cut}" transform="translate(0 1)" stroke="${mending ? "#edac47" : "#faad8f"}" stroke-width="${mending ? 2.8 : 1.8}" stroke-dasharray="${mending && damage ? `${(1-damage)*59} 65` : "none"}"/>
 <path d="${cut}" transform="translate(0 2)" stroke="#fff2c6" stroke-width="1.1"/>
 ${mending && !damage ? '<path d="M11 -17Q12 -9 18 -8Q12 -7 11 0Q10 -7 4 -8Q10 -9 11 -17" fill="#fff6c2"/>' : ""}
 </g>`;
}

/** Presentation edition only. The original proof renderer and its historical
 * digest law stay intact. Geometry is the existing genome/earned-level view. */
export function renderWildsCollectibleArt(asset:PortableCardAsset,options:Readonly<{width:number;height:number;pose?:HeartboundPose;habitat?:boolean|"transparent"}>){
 const genome=isLivingCardAsset(asset)?currentLivingGenome(asset):deriveBirthGenome({formId:asset.manifest.formId,proofDigest:asset.proof.digest,variant:asset.manifest.variant.traits}),growth=projectCardCreatureLevelAppearance(asset);
 // The historical habitat:false view preserves its original contours.
 // A transparent collectible omits only scenery and its cast shadow.
 const collectible = options.habitat !== false;
 const finish = collectible ? projectWildsCardFinish(asset) : undefined;
 const seed=genome.identityAnchor;
 const id=`wca-${options.habitat === "transparent" ? "mini-" : ""}${sha256PortableBasis(`${seed}:${asset.proof.digest}:${growth.level}:${options.pose??'card'}:${finish?.care}:${finish?.hue}:${finish?.saturation}`).slice(7,23)}`;
 // Materialize only the display copy. Original proof rendering and palette stay byte-identical.
 const palette = genome.palette;
 const p = {
  primary: inheritedCreatureColor(palette.primary), secondary: inheritedCreatureColor(palette.secondary),
  accent: inheritedCreatureColor(palette.accent), glow: inheritedCreatureColor(palette.glow)
 };
 const display = {...genome, palette: p};
 const traits=collectible && genome.presentation ? projectCreatureExpression(genome) : undefined;
 const original=renderHeartboundSvg(display,options.pose??'card',{width:options.width,height:options.height,title:asset.manifest.name,fit:'full-body',levelAppearance:growth});
 const habitat=projectWildsCardArtHabitat(asset,genome),scene=!collectible || options.habitat==="transparent"?null:scenery(habitat,display,id);
 const paints=Object.entries(p).sort(([a],[b])=>a.localeCompare(b));
 const gradients=paints.map(([key,c])=>`<radialGradient id="${id}-${key}" cx=".42" cy=".38" r=".69" fx=".27" fy=".15"><stop stop-color="#fff4cd"/><stop offset=".23" stop-color="${xml(color(c))}"/><stop offset=".57" stop-color="${xml(color(c))}"/><stop offset=".86" stop-color="#172040"/><stop offset="1" stop-color="${color(p.glow)}"/></radialGradient>`).join('');
 const eyes=`<radialGradient id="${id}-down" cx=".45" cy=".4" r=".66"><stop stop-color="#fffcdd"/><stop offset=".64" stop-color="#ffe4bd"/><stop offset="1" stop-color="${color(p.secondary)}"/></radialGradient><linearGradient id="${id}-iris" x2=".18" y2="1"><stop stop-color="#0a102f"/><stop offset=".4" stop-color="${color(traits?.iris??p.secondary)}"/><stop offset=".74" stop-color="${color(p.glow)}"/><stop offset="1" stop-color="#fff4cb"/></linearGradient>
 <radialGradient id="${id}-pad" cx=".38" cy=".27" r=".75"><stop stop-color="#ffdbbc"/><stop offset=".43" stop-color="#ff9e93"/><stop offset="1" stop-color="#b74765"/></radialGradient>
 <linearGradient id="${id}-toes" x2="0" y2="1"><stop stop-color="#fff2dd" stop-opacity=".32"/><stop offset=".6" stop-color="${color(p.primary)}" stop-opacity=".4"/><stop offset="1" stop-color="#281c44" stop-opacity=".75"/></linearGradient>
 <linearGradient id="${id}-skyglint" x2=".2" y2="1"><stop stop-color="#ddffff" stop-opacity=".82"/><stop offset="1" stop-color="#86bfff" stop-opacity="0"/></linearGradient>
 <radialGradient id="${id}-blush"><stop stop-color="#ff9983"/><stop offset="1" stop-color="#ff9983" stop-opacity="0"/></radialGradient>
 <linearGradient id="${id}-sclera" x2="0" y2="1"><stop stop-color="#506180"/><stop offset=".48" stop-color="#fffaff"/><stop offset="1" stop-color="#fff4ce"/></linearGradient>`;
 let body=original.slice(original.indexOf('>')+1,original.lastIndexOf('</svg>'));
 if(collectible && (!options.pose||options.pose==='card')) {
  if(traits) body=standingPortrait(body,display,id,traits);
  if(display.presentation?.face.head==='crested'){
   body=body.replace('Q164 35 225 17L280 2L335 17Q396 35 403 107',
    'C164 55 197 29 235 21Q251 18 262 6L260 15Q279 11 289 1L287 12Q309 9 324 18C365 24 395 54 403 107');
  }
  if(display.surface.kind==="feather") body=body.replace('M207 226Q102 118 72 225Q112 293 220 289M353 226Q458 118 488 225Q448 293 340 289',
      'M207 236C143 231 92 190 51 130Q30 179 90 226Q68 225 46 207Q51 248 117 258Q95 264 77 257Q116 304 211 278M353 236C417 231 468 190 509 130Q530 179 470 226Q492 225 514 207Q509 248 443 258Q465 264 483 257Q444 304 349 278');
  // Resolve the historical transform origin explicitly. PNG rasterizers
  // disagree on SVG transform-origin, moving smaller bodies to the left.
  body=body.replace(/transform="translate\(0 8\) scale\(([0-9.]+)\)" transform-origin="280px 220px">/,
   (_,scale)=> {
    // Leave print bleed around growing feet without changing limb/head ratios.
    const fit=Math.min(Number(scale),.944/growth.limb);
    return `transform="translate(280 228) scale(${fit.toFixed(4)}) translate(-280 -220)">`;
   });
  if(scene) body=body.replace('<g data-slot="aura_back">',`<ellipse cx="280" cy="411" rx="157" ry="21" fill="url(#${id}-pool)"/><g data-slot="aura_back">`);
 }
 // Shade the authored anatomy and add surface-specific texture inside its paths.
 body=body.replace(/<path\b[^>]*\/>/g,path=>{
  const primary=path.includes(`fill="${p.primary}"`),painted=paints.reduce((markup,[key,c])=>markup.replaceAll(`fill="${c}"`,`fill="url(#${id}-${key})"`),path);
  if(!primary)return painted;
  const grain=path.replace(/fill="[^"]*"/,`fill="url(#${id}-texture)"`).replace(/stroke="[^"]*"/g,'stroke="none"').replace(/opacity="[^"]*"/g,'');
  return `${painted}<g opacity=".24">${grain}</g>`;
 });
 if(traits) {
  body=polishPortrait(body,display,id,traits);
  body=portraitTraits(body,display,traits,id);
  const marks = journeyMarks(asset,id);
  if (marks) body=body.replace(/(<g data-slot="torso"><g [^>]*>.*?)<\/g><\/g>/s,
    (_,start)=>start+(body.includes("data-portrait-build=")?marks:`<g transform="translate(280 0)">${marks}</g>`)+"</g></g>");
 }
 if(finish?.care==="comfort") body=body.replace('data-slot="aura_front"', 'data-slot="aura_front" opacity=".94"');
 // Scenery covers the portrait viewport; anatomy retains the proof renderer's
 // centered full-body fit. Keep the paints shared outside all three layers.
 const viewport=(layer:string,markup:string,fit:'slice'|'meet')=>`<svg data-art-layer="${layer}" width="${options.width}" height="${options.height}" viewBox="0 0 560 440" preserveAspectRatio="xMidYMid ${fit}">${markup}</svg>`;
 const root=original.slice(0,original.indexOf('>')).replace('viewBox="0 0 560 440"',`viewBox="0 0 ${options.width} ${options.height}"`).replace('data-heartbound=',`data-art-edition="${WILDS_COLLECTIBLE_ART_EDITION}" data-habitat-source="${habitat.source}" data-habitat-region="${xml(habitat.region)}" data-art-identity="${xml(seed)}" data-heartbound=`);
 const tint=finish ? historyPaint(finish,id) : '';
 const layers=(scene?viewport('habitat-back',scene.back,'slice'):'')+viewport('creature',body,'meet')+(scene?viewport('habitat-front',scene.front,'slice'):'');
 return root+`><defs>${gradients}${texture(genome.surface.kind,`${id}-texture`,traits?genome.surface.pattern:seed)}${collectible?eyes+(scene?.defs ?? '')+tint:''}</defs>${tint?`<g filter="url(#${id}-history)">${layers}</g>`:layers}</svg>`;
}

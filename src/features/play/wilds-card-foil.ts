import { wildsFaceUnit } from "./wilds-face-motion";
import type { CardFinish } from "./wilds-rarity";

function stock(key:string, dark:string, mid:string, light:string, paper:string, crest:string, facets:number, holographic=false) {
  const colors = [light,mid,dark,light,mid,dark,mid,light];
  const stops = [0,12,24,38,55,72,88,100];
  return {
    key, dark, mid, light, paper, crest, facets, holographic,
    metal: "linear-gradient(140deg,"+colors.map((c,i)=>c+" "+stops[i]+"%").join(",")+")",
    stops: colors.map((c,i)=>'<stop offset="'+stops[i]+'%" stop-color="'+c+'"/>').join("")
  };
}
const leaf = "M4 20Q1 5 21 3Q21 21 4 20M4 20L16 8";
const kite = "M12 1L22 12L12 23L2 12ZM12 6V18M7 12H17";
const jewel = "M2 9L7 3H17L22 9L12 22ZM2 9H22M7 3L12 22L17 3";
const crown = "M3 17L1 6L7 11L12 2L17 11L23 6L21 17ZM4 21H20";
const star = "M12 1L15 9L23 12L15 15L12 23L9 15L1 12L9 9ZM4 4L6 6M18 18L20 20M4 20L6 18M18 6L20 4";
const trail = stock("trail-standard","#714530","#c28d61","#ffdeb1","#172729",leaf,0);
const silver = stock("uncommon-standard","#476171","#9fbdce","#ecfbff","#132c3d",kite,1);
const gold = stock("rare-standard","#895623","#e0ac4c","#fff1b9","#302219",jewel,2);
const amber = stock("rare-shimmer","#95531e","#ffc353","#fff9ce","#422b16",jewel,3);
const violet = stock("mythic-shimmer","#483262","#b197eb","#f4deff","#26143b",crown,4);
const prism = stock("mythic-prism","#553573","#ca9dff","#fbecff","#211538",crown,5,true);
const platinum = stock("eternal-eternal","#426c80","#adf6fd","#fff8de","#07182f",star,6,true);

// Only the two catalog pairs with a diffractive coating can emit spectrum ink.
export function cardStock({rarity,foil}:CardFinish) {
  if (rarity === "eternal" && foil === "eternal") return platinum;
  if (rarity === "mythic") return foil === "prism" ? prism : violet;
  if (rarity === "rare") return foil === "shimmer" ? amber : gold;
  return rarity === "uncommon" ? silver : trail;
}
export function cardSurface(stock:ReturnType<typeof cardStock>) {
  return {"--card-metal":stock.metal,"--card-paper":stock.paper,"--card-rim":stock.light,"--card-edge":stock.mid};
}

const spectrum = ["#171635","#716aff","#2ddbf6","#7affb1","#ffe785","#ff758a","#ab55fa","#19173a"];
const bands = spectrum.map((color,i)=>`<stop offset="${(i/7).toFixed(3)}" stop-color="${color}"/>`).join("");

// This is the same exposure on both faces and in the portable SVG. The
// opaque portrait, ink and QR sit above it. History affects polish only.
export function wildsCardFoil(digest:string, form:CardFinish, events:number, face:"front"|"back"|"print"="print") {
  const s = cardStock(form);
  const n = (salt:number,max:number)=>Math.floor(wildsFaceUnit(digest,salt)*max);
  const id = "foil-"+face+"-"+s.key+"-"+n(31,0xffffffff).toString(16);
  const offset = n(7,145), pitch = 246+n(13,104);
  const shimmer = form.foil === "shimmer";
  const eternal = s === platinum;
  const sheen = (s.holographic ? eternal ? .56 : .42 : shimmer ? .26 : .09) + Math.min(24,events)*.002;
  const step = eternal ? 66 : 48;
  const engraving = eternal
    ? '<circle cx="33" cy="33" r="30"/><circle cx="33" cy="33" r="21"/><path d="M0 0L66 66M0 66L66 0M0 33H66M33 0V66"/>'
    : s.facets >= 3
      ? '<path d="M0 24L24 0 48 24 24 48Z M10 24L24 10 38 24 24 38Z M0 0L48 48M0 48L48 0"/>'
      : s.facets === 2 ? '<path d="M0 24L24 0 48 24 24 48ZM0 30L24 6 48 30"/>'
      : s.facets === 1 ? '<path d="M0 12H48M0 18H48M0 24H48M0 30H48M0 36H48"/>'
      : '<path d="M0 0L48 48M0 12L36 48M12 0L48 36M0 24L24 48M24 0L48 24M0 36L12 48M36 0L48 12"/>';
  const sparks = Array.from({length:s.holographic ? 18 : shimmer ? 8 : 0},(_,i)=>{
    const x=i%2===0?10+n(110+i,10):688+n(150+i,10), y=34+n(188+i,934);
    const scale=(.2+n(250+i,s.holographic?84:55)/100).toFixed(2);
    return `<path transform="translate(${x} ${y}) scale(${scale})" d="M0-26Q1-2 14 0Q1 2 0 26Q-1 2-14 0Q-1-2 0-26" fill="${s.light}"/>`;
  }).join("");
  const corner = `M18 108V50Q18 18 50 18H108${s.facets>=2?"M12 52L52 12":""}${s.facets>=4?"M12 86L18 74L24 86L18 98ZM86 12L74 18L86 24L98 18Z":""}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" data-card-metal="${form.foil}" data-stock="${s.key}" width="100%" height="100%" viewBox="0 0 708 1008" preserveAspectRatio="none" aria-hidden="true">
  <defs>
   <linearGradient id="${id}-alloy" x2=".9" y2="1">${s.stops}</linearGradient>
   ${s.holographic ? `<linearGradient id="${id}-rainbow" gradientUnits="userSpaceOnUse" x1="${offset}" x2="${offset+pitch}" y1="0" y2="${eternal?224:128}" spreadMethod="reflect">${bands}</linearGradient>` : ""}
   <linearGradient id="${id}-glare" gradientUnits="userSpaceOnUse" x1="${offset}" x2="${offset+408}" y1="0" y2="204" spreadMethod="repeat">
    <stop stop-color="${s.dark}" stop-opacity="0"/><stop offset=".31" stop-color="${s.mid}" stop-opacity=".1"/>
    <stop offset=".47" stop-color="${s.light}" stop-opacity=".64"/><stop offset=".49" stop-color="#fff"/>
    <stop offset=".51" stop-color="${s.light}" stop-opacity=".24"/><stop offset=".7" stop-opacity="0"/>
   </linearGradient>
   <linearGradient id="${id}-ink" x2="0" y2="1">
     <stop stop-color="#020e1a" stop-opacity="0"/><stop offset=".05" stop-color="#020e1a" stop-opacity=".6"/>
     <stop offset=".11" stop-color="#020e1a" stop-opacity=".45"/><stop offset=".18" stop-opacity="0"/>
     <stop offset=".52" stop-opacity="0"/><stop offset=".58" stop-color="#061021" stop-opacity=".68"/>
     <stop offset=".67" stop-color="#061021" stop-opacity=".45"/><stop offset=".79" stop-opacity="0"/>
     <stop offset=".96" stop-color="#020e1a" stop-opacity=".62"/><stop offset="1" stop-opacity="0"/>
   </linearGradient>
   <pattern id="${id}-etch" width="${step}" height="${step}" patternUnits="userSpaceOnUse" patternTransform="translate(${offset} 0)">
     <g fill="none" stroke="${s.light}" stroke-width=".85">${engraving}</g>
   </pattern>
  </defs>
  <g opacity="${sheen.toFixed(3)}">
   ${s.holographic ? `<rect width="708" height="1008" rx="41" fill="url(#${id}-rainbow)"/>` : ""}
   <rect width="708" height="1008" rx="41" fill="url(#${id}-etch)" opacity=".48"/>
   <rect width="708" height="1008" rx="41" fill="url(#${id}-glare)"/>
  </g>
  <rect x="7" y="7" width="694" height="994" rx="35" fill="none" stroke="url(#${id}-${s.holographic?"rainbow":"alloy"})" stroke-width="${s.holographic?11:4}" opacity=".88"/>
  ${shimmer || s.holographic ? `<rect x="8" y="8" width="692" height="992" rx="35" fill="none" stroke="url(#${id}-glare)" stroke-width="10"/>` : ""}
  <rect x="14" y="12" width="680" height="984" rx="31" fill="url(#${id}-ink)"/>
  <g stroke="${s.light}" fill="none" stroke-width="2" opacity=".83">
    <path d="${corner}"/><path d="${corner}" transform="translate(708 0) scale(-1 1)"/>
    <path d="${corner}" transform="translate(0 1008) scale(1 -1)"/><path d="${corner}" transform="translate(708 1008) scale(-1 -1)"/>
  </g><g opacity=".85">${sparks}</g></svg>`;
}

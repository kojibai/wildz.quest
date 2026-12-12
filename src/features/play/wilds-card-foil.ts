import type { CreatureFoil } from "./creature-catalog";
import { wildsFaceUnit } from "./wilds-face-motion";

const strength = { standard: .20, shimmer: .36, prism: .50, eternal: .62 } as const;
const spectrum = ["#171635","#716aff","#2ddbf6","#7affb1","#ffe785","#ff758a","#ab55fa","#19173a"];
const bands = spectrum.map((color,i)=>`<stop offset="${(i/7).toFixed(3)}" stop-color="${color}"/>`).join("");

/** A deterministic exposure of the foil stock. Paint behind the opaque art
 * window, type and QR, so the ink never acquires a rainbow color cast. */
export function wildsCardFoil(digest:string, foil:CreatureFoil, events:number) {
 const n=(salt:number,max:number)=>Math.floor(wildsFaceUnit(digest,salt)*max);
 const id="foil-"+n(31,0xffffffff).toString(16);
 const offset=n(7,145), pitch=246+n(13,104);
 const opacity=Math.max(strength[foil],.12+events*.012).toFixed(3);
 const sparks=Array.from({length:18},(_,i)=>{
  const x=i%2===0?8+n(110+i,13):687+n(150+i,13), y=32+n(188+i,922);
  const scale=(.18+n(250+i,92)/100).toFixed(2);
  return `<path transform="translate(${x} ${y}) scale(${scale})" d="M0-26Q1-2 14 0Q1 2 0 26Q-1 2-14 0Q-1-2 0-26" fill="#fffbe1"/>`;
 }).join("");
 return `<svg xmlns="http://www.w3.org/2000/svg" data-card-metal="${foil}" width="100%" height="100%" viewBox="0 0 708 1008" preserveAspectRatio="none" aria-hidden="true">
 <defs>
 <linearGradient id="${id}-rainbow" gradientUnits="userSpaceOnUse" x1="${offset}" x2="${offset+pitch}" y1="0" y2="128" spreadMethod="reflect">${bands}</linearGradient>
 <linearGradient id="${id}-glare" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="370" y2="204" spreadMethod="repeat">
 <stop stop-color="#030822" stop-opacity="0"/><stop offset=".28" stop-color="#423592" stop-opacity=".14"/>
 <stop offset=".42" stop-color="#a7faff" stop-opacity=".42"/><stop offset=".47" stop-color="#fff" stop-opacity=".95"/>
 <stop offset=".48" stop-color="#ffe9b9" stop-opacity=".25"/><stop offset=".56" stop-color="#ff74c9" stop-opacity=".06"/><stop offset="1" stop-opacity="0"/>
 </linearGradient>
 <linearGradient id="${id}-ink" x2="0" y2="1">
 <stop stop-opacity="0"/><stop offset=".05" stop-opacity=".4"/><stop offset=".09" stop-opacity=".39"/><stop offset=".145" stop-opacity="0"/>
 <stop offset=".53" stop-opacity="0"/><stop offset=".57" stop-opacity=".44"/><stop offset=".63" stop-opacity=".51"/><stop offset=".72" stop-opacity="0"/>
 <stop offset=".88" stop-opacity="0"/><stop offset=".93" stop-opacity=".64"/><stop offset=".97" stop-opacity=".53"/><stop offset="1" stop-opacity="0"/>
 </linearGradient>
 <pattern id="${id}-etch" width="48" height="48" patternUnits="userSpaceOnUse">
 <path d="M0 24L24 0 48 24 24 48Z M10 24L24 10 38 24 24 38Z" fill="none" stroke="#d2f8ff" stroke-width=".85"/>
 <path d="M24 13Q25 23 34 24Q25 25 24 35Q23 25 14 24Q23 23 24 13Z" fill="#fffad9"/>
 <path d="M0 0L48 48M0 48L48 0" fill="none" stroke="#fff" stroke-width=".55"/>
 </pattern>
 </defs>
 <g opacity="${opacity}"><rect width="708" height="1008" rx="41" fill="url(#${id}-rainbow)"/>
 <rect width="708" height="1008" rx="41" fill="url(#${id}-etch)" opacity=".45"/>
 <rect width="708" height="1008" rx="41" fill="url(#${id}-glare)"/></g>
 <rect x="7" y="7" width="694" height="994" rx="35" fill="none" stroke="url(#${id}-rainbow)" stroke-width="10" opacity=".78"/>
 <rect x="7" y="7" width="694" height="994" rx="35" fill="none" stroke="url(#${id}-glare)" stroke-width="11"/>
 <rect x="14" width="680" height="1008" rx="31" fill="url(#${id}-ink)"/>
 <g opacity=".82">${sparks}</g></svg>`;
}

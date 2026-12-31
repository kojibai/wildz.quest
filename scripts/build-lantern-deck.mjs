// Run with node scripts/build-lantern-deck.mjs. Only the resulting WebP ships.
// The card IDs use the same suit-major order as playingCard in wilds-field-games.
import sharp from "sharp";
import { fileURLToPath } from "node:url";

const paper="#fff9e8", gold="#c58a38", navy="#122e38", red="#bc263d", green="#12574e";
const shapes = [
  "M0 -10 C-2 -7 -9 -3 -9 2 C-9 7 -4 9 -1 5 L-3 10 H3 L1 5 C4 9 9 7 9 2 C9 -3 2 -7 0 -10Z",
  "M0 10 C-2 7 -10 1 -10 -4 C-10 -10 -3 -11 0 -6 C3 -11 10 -10 10 -4 C10 1 2 7 0 10Z",
  "M0 -10 A5 5 0 0 0 -3 -1 A5 5 0 1 0 -1 5 L-3 10 H3 L1 5 A5 5 0 1 0 3 -1 A5 5 0 0 0 0 -10Z",
  "M0 -11 L8 0 L0 11 L-8 0Z"
];
const flip = body => `<g transform="rotate(180 48 68)">${body}</g>`;
const pair = y => [[31,y],[65,y]];
const four = [...pair(27), ...pair(109)];
const six = [...four, ...pair(68)];
const eight = [...four, ...pair(54), ...pair(82)];
const pips = [[], [[48,68]], [[48,27],[48,109]], [[48,27],[48,68],[48,109]],
  four, [...four,[48,68]], six, [...six,[48,48]], [...six,[48,48],[48,88]],
  [...eight,[48,68]], [...eight,[48,41],[48,95]]];
function face(id) {
  const suit = Math.floor(id/13), rank = id%13+1;
  const ink = suit%2 ? red : navy;
  const mark = (x,y,size=1) => `<path fill="${ink}" d="${shapes[suit]}" transform="translate(${x},${y}) rotate(${y>68?180:0}) scale(${size})"/>`;
  const name = rank===1?"A":rank>10?"JQK"[rank-11]:rank;
  const index=`<text x="13" y="24" text-anchor="middle" font-family="Arial,sans-serif" font-size="${rank===10?18:23}" font-weight="bold" fill="${ink}">${name}</text>${mark(13,35,.68)}`;
  let center;
  if(rank<=10) center=pips[rank].map(([x,y])=>mark(x,y,rank===1?2.15:.93)).join("");
  else {
    const headdress = rank===11?"M34 27 Q38 8 62 22 L58 28Z":rank===12?"M35 26 L31 16 43 21 48 11 53 21 65 16 61 26Z":"M34 26 L31 11 41 19 48 9 55 19 65 11 62 26Z";
    const royal=`<path fill="${ink}" d="M30 48 Q25 19 46 19 Q67 21 63 50 L74 57 V68 H22 V57Z"/>
      <path fill="${gold}" d="${headdress}"/><path fill="${paper}" d="M38 28 H57 L59 34 63 38 58 39 56 46 51 49 41 44 37 36Z"/>
      <path stroke="${navy}" stroke-width="2" d="M50 33 L55 34 M53 42 H57"/>
      <path fill="${gold}" d="M31 49 L49 59 64 49 55 68 H41Z"/><path fill="${green}" d="M22 53 L42 68 H22Z"/>
      <path fill="${rank===12?red:navy}" d="M34 27 L42 30 39 43 33 47Z"/>${mark(48,61,.52)}`;
    center=`<rect x="22" y="7" width="52" height="122" rx="6" fill="none" stroke="${gold}"/>`+royal+flip(royal);
  }
  return index+flip(index)+center;
}
const back = `<rect x="5" y="5" width="86" height="126" rx="5" fill="${green}"/>
  <rect x="9" y="9" width="78" height="118" rx="3" fill="url(#weave)" stroke="#f6d794" stroke-width="2"/>
  <path d="M48 21 L83 68 48 115 13 68Z" fill="#10333b" stroke="#ffda8e" stroke-width="2"/>
  <path d="M48 36 L53 62 72 68 53 74 48 100 43 74 24 68 43 62Z" fill="#fbd588"/>
  <circle cx="48" cy="68" r="7" fill="${green}" stroke="${paper}" stroke-width="2"/>`;
const cells=Array.from({length:53},(_,id)=>`<g transform="translate(${id%8*96} ${Math.floor(id/8)*136})">
  <rect width="96" height="136" fill="${paper}"/>${id===52?back:face(id)}</g>`);
const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="768" height="952">
  <defs><pattern id="weave" width="14" height="14" patternUnits="userSpaceOnUse">
    <path d="M0 7L7 0 14 7 7 14Z" fill="none" stroke="#abbd8e"/></pattern></defs>
  ${cells.join("")}</svg>`;
await sharp(Buffer.from(svg),{density:144}).resize(768,952).webp({quality:94,smartSubsample:true})
  .toFile(fileURLToPath(new URL("../public/textures/wilds-lantern.webp",import.meta.url)));

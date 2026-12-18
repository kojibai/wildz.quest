import { creatureIrisScale } from "./wilds-face-motion";
import type { LivingCardGenome } from "./living-card-types";
import type { CreatureExpression } from "./wilds-creature-expression";

const pupils = {
  round: "M-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0",
  oval: "M-.73 0a.73 1.12 0 1 0 1.46 0a.73 1.12 0 1 0-1.46 0",
  star: "M0-1.2L.4-.48 1.17-.32 .63.27 .72 1.04 0 .69-.72 1.04-.63.27-1.17-.32-.4-.48Z",
  crescent: "M.57-1Q-.4-.07.76.89C-1.3 1.67-1.86-1.11.57-1Z",
  slit: "M0-1.33Q-.84 0 0 1.33Q.84 0 0-1.33"
};

const glints = {
  single: '<circle r="1"/>',
  double: '<circle r="1"/><circle cx=".95" cy="1.3" r=".39"/>',
  diamond: '<path d="M0-1.24L1 0 0 1.24-1 0Z"/>',
  comet: '<path d="M-.8-.5Q-.35-1.32 2.2-1.1Q1.3-.75.7.48A.86.86 0 1 1-.8-.5Z"/>'
};

// Keep the existing eye sockets and animation hooks. The inner design uses
// the sealed presentation's compatibility-adjusted pupil and catchlights.
function eyes(body: string, genome: LivingCardGenome, traits: CreatureExpression, id: string) {
  const face = genome.presentation!.face;
  const shape = genome.face.eye;
  const height = genome.identity!.faceGeometry.eyeHeight * (shape === "almond" ? .84 : shape === "crescent" ? .77 : 1);
  const radius = 27 * face.eyeSize * creatureIrisScale(face.irisScale);
  const r = radius.toFixed(2), ry = (radius * 1.22).toFixed(2);
  const glint = glints[face.highlight] ?? glints.single;
  const pupil = pupils[face.pupil] ?? pupils.round;
  const y = genome.presentation!.maturity === "baby" ? 139 : 143;
  const warmth = (.18 + face.blush * .6).toFixed(2);
  return body.replace(/<g data-heartbound-eye=""><ellipse cx="([\d.]+)" [^>]+\/><g data-heartbound-pupil="">.*?<\/g><\/g>/g,
    (_, x) => `<g data-heartbound-eye="" transform="translate(${x} ${y}) scale(1 ${height.toFixed(3)})">
      <ellipse cx="${Number(x)<280?-28:28}" cy="${(34*face.eyeSize+8).toFixed(2)}" rx="23" ry="10" fill="url(#${id}-blush)" opacity="${warmth}"/>
      <ellipse rx="${(27*face.eyeSize).toFixed(2)}" ry="${(34*face.eyeSize).toFixed(2)}" fill="url(#${id}-sclera)" stroke="#102633" stroke-width="5"/>
      <g data-heartbound-pupil=""><g transform="translate(${(traits.gaze*22).toFixed(2)} ${(2+traits.pitch*20).toFixed(2)})">
        <ellipse rx="${r}" ry="${ry}" fill="url(#${id}-iris)" stroke="#102640" stroke-width="1.7"/>
        <g transform="scale(${r} ${ry})" fill="none" stroke="#fffde0" stroke-linecap="round">
          <path d="M-.78.33Q-.69.66-.36.79M.36.79Q.63.68.75.39" stroke-width=".07" opacity=".76"/>
          <path d="M-.38.63L-.45.76M-.2.71L-.23.81M0 .75V.89M.2.72L.23.82M.41.64L.46.74" stroke-width=".04" opacity=".69"/>
        </g>
        <path d="${pupil}" fill="#07122a" transform="scale(${(radius*.64).toFixed(2)})"/>
        <path d="M-.84-.37C-.62-1.18.49-1.14.82-.44Q.53-.6.27-.33Q-.18-.08-.84-.37" fill="url(#${id}-skyglint)" opacity=".72" transform="scale(${r} ${ry})"/>
        <g fill="#fff" transform="translate(${(radius*.35).toFixed(1)} -${(radius*.45).toFixed(1)}) scale(${(radius*.27).toFixed(2)})">${glint}</g>
        <circle cx="-${(radius*.48).toFixed(1)}" cy="${(radius*.48).toFixed(1)}" r="2.7" fill="#dbffff"/>
        ${face.catchlights===3?'<circle cx="7" cy="12" r="1.9" fill="white"/>':''}
      </g></g></g>`);
}

const insignia: Record<string,string> = {
  vesica: "M0-12Q16 0 0 12Q-16 0 0-12Z",
  hexawave: "M-12 0L-6-10H6L12 0 6 10H-6ZM-10 0Q-4-7 0 0T10 0",
  "root spiral": "M11 9C-3 18-19 0-5-9C7-17 17 5 4 6Q-4 6-2-2",
  "crown torus": "M-11 1Q0-9 11 1Q0 14-11 1ZM-8-4L-12-12 0-7 12-12 8-4",
  "mirror arc": "M-12-9Q8 0-12 9M12-9Q-8 0 12 9",
  "star lattice": "M0-13L4-4 13 0 4 4 0 13-4 4-13 0-4-4ZM-8-8L8 8M-8 8L8-8"
};

export function discoveryMark(traits: CreatureExpression, x: number, y: number, size: number) {
  const mark = traits.markings;
  if (!mark || !Object.hasOwn(insignia, mark.motif)) return "";
  return `<path transform="translate(${x} ${y}) scale(${size})" d="${insignia[mark.motif]}" fill="none" stroke="#fff9ce" stroke-width="2.6" stroke-linejoin="round" opacity="${(.48+mark.density*.5).toFixed(2)}"/>`;
}

const sparks: Record<string,string> = {
  spark:"M3-14L-8 1H-1L-4 14 8-3H1Z", leaf:"M-4 10Q-11-6 6-11Q9 6-4 10Z",
  tide:"M0-12Q-15 9 0 10Q15 9 0-12Z", stone:"M-8-5L3-10 10 1 4 9-9 6Z",
  ember:"M0-14Q13 4 1 11Q-10 7-6-4L-3 0Z", prism:"M0-12L7 0 0 12-7 0Z"
};

export function portraitTraits(body: string, genome: LivingCardGenome, t: CreatureExpression, id: string) {
  const p = genome.presentation!;
  const geometry = genome.identity!.faceGeometry;
  const waving = t.gesture === "paw-wave" || t.greeting === "paw-wave";
  const bow = t.gesture === "wing-bow" || t.greeting === "wing-bow";
  const spring = t.gesture === "tiny-hop" || t.greeting === "tiny-hop";
  const pitch = (bow ? 6 : spring ? -5 : t.gesture === "proud-nod" ? -3 : 0);
  const lift = 138 - t.neck*260 + t.pitch*30 + pitch;
  const turn = t.tilt*44 + (waving ? -3 : 0) + t.sway*24;
  const breadth = 1 + (geometry.cheek-1)*.26 + (geometry.jaw-1)*.15;
  const height = 1 + (geometry.forehead-1)*.24 + (genome.skeleton.head-1)*.24;
  const head = `translate(280 ${lift.toFixed(2)}) rotate(${turn.toFixed(2)}) scale(${breadth.toFixed(3)} ${height.toFixed(3)}) translate(-280 -138)`;
  const glow = `url(#${id}-glow)`;
  // A still captures the path of the celebration in the light around the body.
  const sweep = {spin: 35, leap: -25, glow: 0, bow: 25, flutter: -14}[t.celebration];
  const flecks = Array.from({length: 6}, (_, i) => {
    const angle = i * Math.PI/3 + t.phase;
    const radius = t.celebration === "spin" ? 180 + i*10 : 212;
    const x = Math.round(280 + Math.cos(angle)*radius);
    const y = Math.round(217 + Math.sin(angle)*171 + (t.celebration === "flutter" ? (i%2 ? -14 : 14) : sweep));
    const tilt = t.celebration === "leap" ? 0 : Math.round(angle*57 + sweep);
    return `<path transform="translate(${x} ${y}) rotate(${tilt}) scale(${(.28+t.intensity*(i%2?.7:.4)).toFixed(2)})" d="${sparks[t.aura] ?? sparks.prism}" fill="${glow}" stroke="#fff7cf" stroke-width="1.7"/>`;
  }).join("");
  const placement = t.markings?.placement ?? "";
  const tail = genome.appendages.tail !== "none" && p.body.build !== "serpentine";
  const tailMark = tail && (p.markings.placement.includes("tail") || placement.includes("tail"))
    ? `<path d="M453 256Q477 276 466 303M438 263Q458 282 449 295" fill="none" stroke="${glow}" stroke-width="7"/>${placement.includes("tail")?discoveryMark(t,480,283,.75):""}` : "";
  const brow = placement.includes("eyes")
    ? discoveryMark(t,187,124,.65)+discoveryMark(t,373,124,.65)
    : placement.includes("brow") ? discoveryMark(t,280,106,.75) : "";
  const teeth = genome.face.mouth === "fang" && p.face.mouth !== "beak-smile"
    ? '<path d="M255 209l6 12 4-9M305 209l-6 12-4-9" fill="#fff9de" stroke="#392537" stroke-width="1.4"/>' : "";
  return eyes(body, genome, t, id)
    .replace(/(<g data-slot="(?:head|face_markings|eyes|mouth|crest_front)"><g transform=")/g, `$1${head} `)
    .replace(/(<g data-slot="face_markings"><g [^>]*>)/, `$1${brow}`)
    .replace(/(<g data-friendly-mouth="[^"]+">)/, `$1${teeth}`)
    .replace(/(<g data-slot="aura_back">)/, `$1${flecks}`)
    .replace(/(<path data-anatomy="tail" [^>]+\/>)/, `<g transform="translate(374 290) rotate(${t.greeting==="tail-heart" || t.gesture==="tail-heart"?-19:0}) scale(${t.tail.toFixed(3)}) translate(-374 -290)">$1${tailMark}</g>`)
    .replace(/(<path data-anatomy="(?:functional-wing|glide-membrane)" [^>]+\/>)/, `<g transform="translate(280 258) scale(${t.wings.toFixed(3)} ${bow?.82:1}) translate(-280 -258)">$1${placement.includes("wings")?discoveryMark(t,112,245,1)+discoveryMark(t,448,245,1):""}</g>`)
    .replace(/(<g data-slot="ears_back">)(.*?)(<\/g>)/, (_, opening, paths, end) => {
      const scale = genome.appendages.ears !== "none" ? t.ears : t.horns;
      const angle = t.greeting === "ear-flick" || t.gesture === "ear-flick" ? 5 : 0;
      return `${opening}<g transform="${head} translate(280 90) rotate(${angle}) scale(1 ${scale.toFixed(3)}) translate(-280 -90)">${paths}</g>${end}`;
    })
    .replace('<path d="M246 67L280 10 314 67 280 88Z"', `<path transform="translate(280 80) scale(1 ${t.crest.toFixed(3)}) translate(-280 -80)" d="M246 67L280 10 314 67 280 88Z"`);
}

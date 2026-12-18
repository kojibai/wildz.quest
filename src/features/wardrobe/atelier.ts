import { sha256PortableBasis, type PortableCardAsset } from "../play/portable-card";
import type { WildzCharacterGenesis } from "../identity/wildz-genesis";

// Keep the original twenty coordinates and their order forever. The larger
// rack is addressed directly, never enumerated in the play or recovery path.
export const categories = ["outfit", "cut", "dye", "trim", "boots"] as const;
export const styleSlots = [...categories,"head","frames","ears","wings","neck","sleeves","pants","belt"] as const;
export type Category = typeof styleSlots[number];
export const labels = {
  outfit:"Outfits", cut:"Hair", dye:"Dyes", trim:"Trims", boots:"Boots", head:"Headwear",
  frames:"Eyewear", ears:"Earrings", wings:"Wings", neck:"Neckwear", sleeves:"Sleeves", pants:"Pants", belt:"Belts"
};
export const prices = {
  outfit:399, cut:249, dye:99, trim:149, boots:199, head:249, frames:149, ears:99, wings:399,
  neck:149, sleeves:149, pants:199, belt:149
};

// Append-only recipe vocabulary. Six constructions per family and eighteen
// palette stories. All pigments and details travel with the original.
export const forms = {
  outfit:["Racer","Tunic","Shell","Scout","Bolero","Jersey"],
  cut:["Quiff","Plait","Fade","Wave","Coils","Locks"],
  dye:["Mist","Ink","Flare","Pastel","Velvet","Frost"],
  trim:["Star","Moon","Spiral","River","Peak","Sprout"],
  boots:["Trek","Rider","Glide","Sprint","Peak","Hike"],
  head:["Diadem","Fox ears","Halo","Antlers","Crown","Horns"],
  frames:["Round","Hex","Pilot","Star","Square","Cat eye"],
  ears:["Drops","Hoops","Pearls","Chimes","Orbit","Spikes"],
  wings:["Phoenix","Moth","Petals","Kestrel","Fins","Shards"],
  neck:["Ruff","Gorget","Collar","Torque","Scarf","Medal"],
  sleeves:["Dusk","Silk","Linen","Suede","Cloud","Mesh"],
  pants:["Night","Canvas","Sand","Carbon","Snow","Denim"],
  belt:["Gem","Double","Studs","Sash","Chain","Clasp"]
} as const;
export const themes = [
  "Aurora","Cinder","Lagoon","Bloom","Eclipse","Glacier","Citron","Orchid",
  "Coral","Moss","Cosmos","Honey","Dune","Storm","Opal","Onyx","Celestial","Sovereign"
] as const;
const hues = [165,12,196,335,263,208,75,287,355,125,236,43,27,216,181,249,225,267];
const cuts = ["cloud-sweep","river-braid","canopy-crop","moss-wave","ember-coil","fern-locks"];
const jackets = ["rift-scout","trailweaver","canopy-guard","grove-runner","pulse-keeper","atlas-rover"];
export const patternsPerSource=108;
export const firstPattern = 1000;
// The original range is immutable. Sealed designs are checked byte for byte
// against their recipe on reopen, including the pigments. Both series fit
// exactly in a safe integer and use the same WZ1 design codes.
const sourcesPerSeries=2**36*360;
const secondSeries=firstPattern+sourcesPerSeries*patternsPerSource;
export const isSignature = (pattern:number) => pattern>=secondSeries;
export const shapeOf = (pattern:number) => pattern < firstPattern ? pattern : (pattern-firstPattern)%6;
export const themeOf = (pattern:number) => Math.floor((pattern-firstPattern)/6)%18;

export const luxury = (pattern:number) => pattern<firstPattern?0:Math.max(0,themeOf(pattern)-15);

function hueOf(color:string) {
  const css = /^hsl\(\s*([\d.]+)/i.exec(color);
  if(css) return Math.round(Number(css[1]))%360;
  if(!/^#[a-f\d]{6}$/i.test(color)) return 0;
  const [r,g,b] = [1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
  const top=Math.max(r,g,b), range=top-Math.min(r,g,b);
  return range ? Math.round(60*(top===r?(g-b)/range:top===g?2+(b-r)/range:4+(r-g)/range)+360)%360 : 0;
}

// A creature curates designs, never grants an entitlement. Publish only the
// color/variation coordinate, without the card, vault or proof identifiers.
export function inspiration(character:WildzCharacterGenesis, creature?:PortableCardAsset, firstSeries=false) {
  const traits=creature?.manifest.variant.traits;
  const seed=sha256PortableBasis(["wildz.atelier.v1",character.digest,creature?.id,traits?.visualFingerprint].join(":")).slice(7);
  const hue=hueOf(traits?.palette.primary ?? character.traits.primaryColor);
  return (firstSeries?0:sourcesPerSeries)+parseInt(seed.slice(0,9),16)*360+hue;
}
export function patternAt(source:number,theme:number,shape:number) {
  return firstPattern+source*patternsPerSource+theme*6+shape;
}
function pigment(hue:number,light:number,saturation:number) {
  const amount=saturation*Math.min(light,1-light);
  return "#"+[0,8,4].map(n=>{
    const k=(n+hue/30+12)%12;
    const channel=light-amount*Math.max(-1,Math.min(k-3,9-k,1));
    return Math.round(channel*255).toString(16).padStart(2,"0");
  }).join("");
}
// Separate bytes for palette, construction and grade. Read once when fitting
// a piece. No random state, wearer identity or clock enters the pattern.
export function signatureCut(pattern:number,id:string) {
  if(!isSignature(pattern))return;
  const unit=(at:number)=>parseInt(id.slice(at,at+2),16)/255;
  return {
    motif:parseInt(id.slice(14,16),16)%6, span:unit(16), rise:unit(18),
    sweep:unit(20)*2-1, depth:unit(22), flare:unit(24)
  };
}

function signaturePalette(source:number,theme:number,shape:number,id:string) {
  const seed=Math.floor((source-sourcesPerSeries)/360);
  const hue=source%360;
  // Sets share a house hue. Different shapes move between its highlights,
  // shadows and complementary colors, with a separate dye lot per edition.
  const unit=(at:number)=>parseInt(id.slice(at,at+2),16)/255;
  const collector=theme>=16;
  const anchor=collector ? hue+seed%360+theme*137 : theme===0 ? hue : hues[theme]+(hue-180)*.22;
  const lane=(shape+seed%6)%6;
  const rotation=collector?[0,34,152,-32,196,8][lane]:[0,24,-32,13,-18,41][lane];
  const base=anchor+rotation+(unit(0)-.5)*46;
  const light=[.24,.46,.35,.58,.27,.68][lane]+(unit(2)-.5)*.16;
  const saturation=(theme===15 || theme===13 || theme===12 ? .2 : .62)+unit(4)*.29;
  const color=pigment(base,theme===15?light*.5:light,saturation);
  // Warm alloys from rose to pale electrum, or cool opalescent edges.
  const accent=theme===17 ? 13+unit(6)*40 : theme===16 ? 155+unit(6)*127 : base+48+unit(6)*150;
  const contrast=pigment(accent,collector?.58+unit(8)*.25:light>.48 && theme!==15?.2:.78,.69+unit(10)*.29);
  return {color,contrast};
}
export function atelierDesign(category:Category,pattern:number,id:string) {
  if(pattern<firstPattern || pattern>=secondSeries+sourcesPerSeries*patternsPerSource) throw Error("Unknown explorer design.");
  const source=Math.floor((pattern-firstPattern)/patternsPerSource), theme=themeOf(pattern), shape=shapeOf(pattern);
  const profile=category==="cut"?cuts[shape]:category==="outfit"?jackets[shape]:undefined;
  const name=themes[theme]+" "+forms[category][shape];
  if(isSignature(pattern))return {name,...signaturePalette(source,theme,shape,id),...(profile?{profile}:{})};
  const offset=source%360;
  const base=theme===0 ? offset : hues[theme]+(offset-180)*.18;
  const neutral=theme===15 || theme===13 || theme===12;
  const light=category==="pants" || category==="sleeves" || category==="boots" || category==="dye"
    ? [.33,.16,.56,.71,.42,.84][shape] : theme===15?.21:theme===14?.82:.52;
  const hue=base+(parseInt(id.slice(0,4),16)/65535-.5)*26;
  const color=pigment(hue,(theme>=16?.17+shape*.055:light)+(parseInt(id.slice(4,6),16)/255-.5)*.14,neutral?.21:.68);
  const contrast=theme===17?"#ffcf63":theme===16?"#8bfffa":pigment(base+38+parseInt(id.slice(6,8),16)*.45,category==="outfit"?.22:.76,.77);
  return {name,color,contrast,...(profile?{profile}:{})};
}

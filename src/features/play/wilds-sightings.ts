import type { WildsDiscoverySiteProjection } from "./wilds-discovery-sites";
import { GOLDEN_ANGLE, INV_PHI } from "./wilds-natural-form";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION as sea } from "./wilds-terrain-authority";

// A temporary gathering around an existing habitat. It never creates a site,
// moves an entrance or grants a discovery. Only the explorer can do that.
export const sightingRange=24;
export const maxVisitors=21;
const colors=["Amber","Jade","Opal","Rose","Violet","Azure"];
const species={
  "hidden-valley":"meadow moths", "canopy-route":"leafwings", canyon:"swallowtails",
  ruin:"lantern moths", spring:"damselflies", "sky-island":"sky dancers",
  "mountain-pass":"alpine wings", cave:"dusk moths", cavern:"silk moths",
  reef:"reef rays", "submerged-grotto":"glass rays", trench:"deepwater rays"
};
const clamp=(v:number)=>Math.min(1,Math.max(0,v));
function smooth(v:number){
  const t=clamp(v);
  return t*t*(3-2*t);
}

export function sightingHabitat(site:WildsDiscoverySiteProjection,ground:number){
  const seed=parseInt(site.key.slice(-8),16)>>>0;
  const depth=sea-ground;
  const underwater=depth>1.45 && site.entrance.layer!=="air";
  const color=seed%colors.length;
  const kind=underwater ? site.entrance.layer==="water"?species[site.family]:"tide rays" :
    site.entrance.layer==="water"?"skimmers":species[site.family];
  return {
    seed,underwater,sky:site.entrance.layer==="air",color,name:colors[color]+" "+kind,
    y:underwater?sea-Math.min(depth*.52,2.4):Math.max(ground,sea)+1.48,
    rise:underwater?Math.min(.85,depth*.27):1,
    period:43+(seed>>>12)%31,
    scale:.11+((seed>>>8)%11)*.006,
    slim:site.family==="spring" || site.family==="canopy-route",
  };
}
export type SightingHabitat=ReturnType<typeof sightingHabitat>;
export function createGathering(){
  return {turn:0,age:0,count:0,arrival:0,open:0,scatter:0,opacity:0,rare:false};
}
type Gathering=ReturnType<typeof createGathering>;

// Members drift in, gather, then depart. Time is the world's existing Kai
// projection. Crossing a region edge or reopening cannot restart the visit.
export function writeGathering(out:Gathering,home:SightingHabitat,seconds:number,distance:number,disturbance:number){
  const era=seconds/home.period+home.seed/4294967296;
  const visit=Math.floor(era);
  const phase=era-visit;
  let seed=Math.imul(visit^home.seed,0x45d9f3b);
  seed=Math.imul(seed^(seed>>>16),0x45d9f3b)>>>0;
  out.rare=seed%13===0;
  out.turn=(seed%360)*Math.PI/180;
  out.count=out.rare?maxVisitors:7+((seed>>>8)%10);
  out.age=phase*home.period;
  out.arrival=smooth(phase/.25)*(1-smooth((phase-.55)/.24));
  out.opacity=smooth(phase/.105)*(1-smooth((phase-.65)/.14))*smooth((sightingRange-distance)/6);
  const near=smooth((8-distance)/5);
  out.scatter=near*disturbance;
  out.open=near*out.arrival*(1-disturbance);
  return out;
}

export function createVisitor(){
  return {x:0,y:0,z:0,yaw:0,flap:0,size:0};
}
export function writeVisitor(out:ReturnType<typeof createVisitor>,home:SightingHabitat,g:Gathering,i:number,windX:number,windZ:number){
  const wing=i*GOLDEN_ANGLE;
  const ratio=i/g.count;
  const wave=g.age*(home.underwater?.69:1.36)+wing;
  const spread=1-g.arrival;
  // Reef rays travel in a wave, high fliers ride thermals and moths
  // break formation to hover. Their path changes with every visit.
  const curl=home.underwater?.19:home.sky?.58:.42;
  const beat=Math.sin(wave+g.turn);
  const glide=home.sky?Math.sin(g.age*.84+ratio*3)*1.35:0;
  const spiral=g.turn+wing+g.age*(curl+.24*ratio);
  const radius=(.55+ratio*1.28)*(1-.52*g.open)+.21*beat+(home.sky?.85:0)+g.scatter*2.4;
  const sweep=spread*(5+ratio*4)*(g.age<home.period*.4?1:-1);
  const drift=home.underwater?0:.045*(1-g.open);
  out.x=Math.cos(spiral)*radius+Math.cos(g.turn)*sweep+windX*drift;
  out.z=Math.sin(spiral)*radius*(home.underwater?.48:1)+Math.sin(g.turn)*sweep+windZ*drift;
  const bob=beat*.31+Math.sin(wing+g.age*INV_PHI)*.18;
  out.y=home.y+(home.underwater?home.rise*(bob-g.scatter*.33):bob+g.scatter*1.8+spread*2.7+glide)
    +g.open*(ratio-.5)*.7;
  out.yaw=-spiral+g.scatter*1.3;
  out.flap=.23+Math.sin(g.age*(home.underwater?2.7:home.sky?6:14+ratio*3)+wing)*(home.underwater?.4:.87);
  out.size=home.scale*g.opacity*(home.underwater?1.75:1)*(i===0 && g.rare?2.2:.78+.36*ratio);
  return out;
}

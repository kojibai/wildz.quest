import {GOLDEN_ANGLE} from "./wilds-natural-form";
import type {Flight} from "./dream-flight";

// Start at the same personal bearing and advance one golden angle per
// chapter. Keep the phase bounded through long, uninterrupted flights.
export function dreamTurn(seed:number,chapter:number){
  return ((seed>>>0)/4294967296*Math.PI*2+chapter*GOLDEN_ANGLE)%(Math.PI*2);
}

// Waterline, height of the peaks, frequency of the spires, aurora,
// visible rings, eclipse and solar heating for the six realms in route order.
const terrain=[
  [.76,.09,0,.14,.9,0,.04],
  [.18,.17,.32,0,0,.06,1],
  [0,.25,1,.09,.68,0,.1],
  [.26,.12,.13,1,0,.16,0],
  [.48,.085,.08,.12,.12,1,.1],
  [.9,.055,0,.03,0,0,.76]
] as const;

export function dreamLandscape(f:Pick<Flight,"landscape"|"realm"|"sky"|"bearing"|"total">){
  const {sides,arkIndex,dayProgress}=f.sky.moment;
  let seed=f.landscape;
  // Draw once at the realm boundary. The sky keeps its shape through
  // subsequent gate rolls and does not drift when a frame is missed.
  function sample(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const [water,peaks,spires,veil,rings,eclipse,heat]=terrain[f.realm]!;
  const sign=sample()<.5?-1:1;
  const angle=dreamTurn(f.bearing,Math.floor(f.total/3));
  const tilt=Math.sin(angle)*.69;
  return {
    offset:sample()*72,scale:1.6+sample()*2.6,roughness:sample()*1.9+.5,
    horizon:-.13-sample()*.115,water,peaks:peaks*(.75+sample()*.55),spires,veil,heat,
    x:sign*(.08+sample()*.19),y:f.realm===5?-.054:.105+sample()*.13,
    radius:(f.realm===5?.38:.18)+sample()*.19,
    tilt,rings,eclipse,lightAngle:dayProgress*Math.PI*2+sample()*1.4,
    moons:1+Math.floor(sample()*3),stripe:sample()*2-1,
    hue:(sample()-.5)*.118,
    facets:sides, current:(arkIndex+1)*.16, starAngle:angle
  };
}

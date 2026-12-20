import {admitWildsDiscoveryNeighborhood, wildsDiscoverySiteRegionForPosition} from "./wilds-discovery-sites";
import {projectWildsMonuments} from "./wilds-discovery-monuments";
import {wildsExplorationContainsWorld, type WildsExplorationAtlas} from "./wilds-exploration-atlas";
import type {WorldPoint} from "./wilds-world-frame";
import {caveName} from "./wilds-cave-chart";

export function nearbyAtlasDiscoveries(atlas:WildsExplorationAtlas, focus:WorldPoint) {
  const region=wildsDiscoverySiteRegionForPosition(focus);
  const sites=admitWildsDiscoveryNeighborhood(region.x,region.z,focus.origin);
  const monuments=projectWildsMonuments(sites);
  const markers:{key:string;position:WorldPoint;name:string;kind:"cave"|"falls"|"monument";distance:number}[]=[];
  for(const site of sites) {
    const chart=atlas.caves?.[site.key];
    const monument=monuments.find(m=>m.siteKey===site.key);
    // A visible waterfall can hint at a secret, but cannot reveal its door.
    const kind=chart && site.interior.kind==="cave" ? "cave" : site.waterfall ? "falls" :
      monument && atlas.siteKeys.includes(site.key) ? "monument" : null;
    if (!kind) continue;
    const position=kind==="cave" ? site.waterfall?.hiddenEntrance ?? site.entrance :
      kind==="falls" ? site.waterfall!.pool : monument!.position;
    if(!wildsExplorationContainsWorld(atlas,{...position,origin:focus.origin})) continue;
    const distance=Math.hypot(position.x-focus.x,position.z-focus.z);
    if(distance>160)continue;
    const name=kind==="cave"?caveName(site.key):kind==="falls"?"Waterfall":monument!.name;
    markers.push({key:site.key,position,name,kind,distance});
  }
  return markers.sort((a,b)=>a.distance-b.distance).filter((m,i,all)=>
    !all.slice(0,i).some(a=>Math.hypot(m.position.x-a.position.x,m.position.z-a.position.z)<32)).slice(0,4);
}

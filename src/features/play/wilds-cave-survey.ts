import { caveFloor, isCaveGround } from "./wilds-cave-floor";
import { composeWildsBurrowPhysical, type WildsBurrows } from "./wilds-burrow";
import { caveEntrance } from "./wilds-cave-chart";
import { admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySiteRegionForPosition, WILDS_DISCOVERY_SITE_REGION_SIZE } from "./wilds-discovery-sites";
import { gridPoint } from "./wilds-world-frame";
import { naturalWildsCaveWalls } from "./wilds-cave-geometry";
import { surveyed, type CavePoint } from "./wilds-cave-view";
import type { WildsExplorationRow } from "./wilds-exploration-atlas";

export function caveSurvey(key:string, burrows?:WildsBurrows) {
  const root=key.startsWith("wildz.burrow.site.v1:") ? burrows?.[key.slice("wildz.burrow.site.v1:".length)] : undefined;
  const [,x,z]=key.split(":");
  const region=root ? {...wildsDiscoverySiteRegionForPosition(root.from),origin:undefined}
    : caveEntrance(key) && gridPoint(x,z,WILDS_DISCOVERY_SITE_REGION_SIZE);
  if(!region)return;
  const physical=composeWildsBurrowPhysical(admitWildsDiscoveryPhysicalNeighborhood(region.x,region.z,region.origin),burrows);
  const portal=physical.portals.find(p=>p.siteKey===key);
  if(!portal)return;
  const floors=physical.surfaces.filter(f=>f.spaceId===portal.toSpaceId);
  const ceilings=physical.ceilings.filter(f=>f.spaceId===portal.toSpaceId);
  const walls=physical.solids.filter(f=>f.spaceId===portal.toSpaceId && f.id.startsWith("burrow-wall:"));
  return {door:{...portal.position,origin:region.origin},exit:portal.returnPassage?.position,floors,ceilings,ground:caveFloor(physical,portal.toSpaceId),
    walls:walls.length ? walls : naturalWildsCaveWalls(floors,ceilings),
    pools:physical.waterVolumes.filter(w=>w.spaceId===portal.toSpaceId && w.kind==="flooded-interior")};
}

export type CaveSurvey=ReturnType<typeof caveSurvey>;

export function inspectCave(survey:CaveSurvey,rows:readonly WildsExplorationRow[],point:CavePoint) {
  if(!survey || !surveyed(rows,point))return;
  const contains=(box:{center:CavePoint;halfExtents:CavePoint})=>
    Math.abs(point.x-box.center.x)<=box.halfExtents.x && Math.abs(point.z-box.center.z)<=box.halfExtents.z;
  let floor=-Infinity,ceiling=Infinity,water=-Infinity;
  for(const f of survey.floors)if(contains(f))floor=Math.max(floor,
    survey.ground && isCaveGround(f) ? survey.ground.height(point.x,point.z) : f.center.y);
  if(!Number.isFinite(floor))return;
  for(const c of survey.ceilings)if(contains(c) && c.center.y-c.halfExtents.y>=floor)ceiling=Math.min(ceiling,c.center.y-c.halfExtents.y);
  for(const w of survey.pools)if(contains(w))water=Math.max(water,w.center.y+w.halfExtents.y);
  return {floor,headroom:ceiling-floor,depth:Math.max(0,water-floor)};
}

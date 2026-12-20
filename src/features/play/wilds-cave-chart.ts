import type { WildsExplorationRow } from "./wilds-exploration-atlas";
import { gridPoint } from "./wilds-world-frame";
import { admitWildsDiscoveryPhysicalNeighborhood, type WildsSiteSurface, wildsDiscoverySitesForRegion, WILDS_DISCOVERY_SITE_REGION_SIZE } from "./wilds-discovery-sites";

export function caveEntrance(key:string) {
  const [,x,z,slot] = key.split(":");
  if (!key.startsWith("wildz.site.v1:")) return;
  const cell=gridPoint(x,z,WILDS_DISCOVERY_SITE_REGION_SIZE);
  if (!cell) return;
  const site=wildsDiscoverySitesForRegion(cell.x,cell.z,cell.origin)[Number(slot)];
  if (site?.key!==key || site.interior.kind!=="cave") return;
  return {...(site.waterfall?.hiddenEntrance ?? site.entrance),origin:cell.origin};
}

export function caveSurvey(key:string) {
  const entrance=caveEntrance(key);
  if (!entrance) return;
  const [,x,z]=key.split(":");
  const region=gridPoint(x,z,WILDS_DISCOVERY_SITE_REGION_SIZE)!;
  const physical=admitWildsDiscoveryPhysicalNeighborhood(region.x,region.z,region.origin);
  const portal=physical.portals.find(p=>p.siteKey===key);
  if(!portal)return;
  return {door:{...portal.position,origin:region.origin},floors:physical.surfaces.filter(s=>s.spaceId===portal.toSpaceId)};
}

export function caveName(key:string) {
  const n = Number.parseInt(key.slice(-8),16);
  const first = ["Amber","Moon","Fern","Echo","Ember","Opal","Mist","Silk","Reed","Frost","Jade","Star","Veil","Moss","Dawn","Pearl"];
  const last = ["fall","stone","root","water","light","briar","glass","bloom","crest","song","pool","veil","wind","mist","bell","haven"];
  const form = ["Grotto","Depths","Hollow","Caverns","Vault","Halls","Reach","Galleries"];
  return first[n&15]+last[(n>>>4)&15]+" "+form[(n>>>8)&7];
}

// Draw only surveyed metres. Runs stay compact even for a long straight passage.
export function drawCaveChart(ctx:CanvasRenderingContext2D, rows:readonly WildsExplorationRow[], size:number, center?:{x:number;z:number}, span?:number, floors?:readonly WildsSiteSurface[]) {
  let left=Infinity,right=-Infinity;
  if (!center) for (const row of rows) {
    left=Math.min(left,row.ranges[0]!.minX);
    right=Math.max(right,row.ranges.at(-1)!.maxX+1);
  }
  const north=rows[0]!.z,south=rows.at(-1)!.z+1;
  const scale=size/(span??Math.max(24,right-left+12,south-north+12));
  const x=center?.x??(left+right)/2,z=center?.z??(north+south)/2;
  ctx.save();
  ctx.translate(size/2,size/2);
  ctx.scale(scale,scale);
  if (floors?.length) {
    ctx.beginPath();
    for (const floor of floors) {
      const {center:p,halfExtents:h}=floor;
      ctx.rect(p.x-x-h.x,p.z-z-h.z,h.x*2,h.z*2);
    }
    ctx.clip();
  }
  ctx.beginPath();
  for (const row of rows) {
    if (span && Math.abs(row.z-z)>span/2+3) continue;
    for (const range of row.ranges) {
      ctx.moveTo(range.minX+.48-x,row.z+.5-z);
      ctx.lineTo(range.maxX+.52-x,row.z+.5-z);
    }
  }
  ctx.lineCap="round";
  // The contour follows the explored corridor, clipped to actual rock.
  // A short taper separates its edge from the unsurveyed darkness.
  ctx.lineWidth=6.7;ctx.strokeStyle="#88a797";ctx.stroke();
  ctx.lineWidth=6.5;ctx.strokeStyle="#294745";ctx.stroke();
  ctx.lineWidth=5.7;ctx.strokeStyle="#315b52";ctx.stroke();
  ctx.lineWidth=3.3;ctx.strokeStyle="#3b7366";ctx.stroke();
  ctx.lineWidth=1.46;ctx.strokeStyle="#92d4ad";ctx.stroke();
  ctx.restore();
  return {x,z,scale};
}

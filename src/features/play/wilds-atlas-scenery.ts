import { WILDS_REGION_SIZE } from "./multiplayer-core";
import type { AtlasSurface } from "./wilds-atlas-surface";
import { filterWildsBuildScenery, type WildsBuildSceneryFootprint } from "./wilds-build-scenery";
import { WILDS_TERRAIN_TILE_SIZE as TILE } from "./wilds-terrain-authority";
import { wildsTerrainObstaclesForTile, type WildsTerrainObstacle } from "./wilds-terrain-obstacles";

// Visit the actual physical tiles outward from the settled camera. Never
// scatter proxy trees or expand a whole imported territory to decorate it.
export function atlasScenery(surface: AtlasSurface, x:number, z:number, budget:number,
  clearance: readonly WildsBuildSceneryFootprint[] = [],
  detail?: readonly {regionX:number;regionZ:number}[]) {
  const result: WildsTerrainObstacle[]=[];
  const cx=Math.floor(x/TILE), cz=Math.floor(z/TILE);
  for(let r=0;r<=6;r++) for(let dz=-r;dz<=r;dz++) for(let dx=-r;dx<=r;dx++){
    if (Math.max(Math.abs(dx),Math.abs(dz))!==r) continue;
    const tx=cx+dx, tz=cz+dz;
    // Atlas cells are aligned multiples of the smaller terrain tiles.
    const wx=(tx+.5)*TILE, wz=(tz+.5)*TILE;
    if (!surface.ground(wx,wz)) continue;
    if (detail && !detail.some(node=>node.regionX===Math.floor(wx/WILDS_REGION_SIZE)
      && node.regionZ===Math.floor(wz/WILDS_REGION_SIZE))) continue;
    const tile=wildsTerrainObstaclesForTile(tx,tz,surface.origin);
    for(const obstacle of filterWildsBuildScenery(tile,clearance)) {
      result.push(obstacle);
      if(result.length===budget) return result;
    }
  }
  return result;
}

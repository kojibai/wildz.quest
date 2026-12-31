import { WILDS_REGION_SIZE } from "./multiplayer-core";
import type { WildsAtlasRenderTile } from "./wilds-atlas-render-tiles";
import { mapFloor, mapMountainCell, type MapMountainCell } from "./wilds-map-terrain";
import { addressedTerrainWindow, frameHeight } from "./wilds-addressed-terrain";
import { shiftWorldAddress, worldAddress, worldDistanceBands, type WildsWorldAddress } from "./wilds-world-address";

type Cell = { regionX: number; regionZ: number; spanX: number; spanZ: number };

/** Split only the camera neighborhood out of compact, possibly enormous runs.
 * Every neighboring patch uses the same integer grid and the same vertex IDs. */
export function* atlasSurfaceSteps(tiles: readonly WildsAtlasRenderTile[], centerX: number, centerZ: number, limit: number, origin?: WildsWorldAddress, mountains?: Set<MapMountainCell>) {
  const radius = 12, width = radius * 2 + 1;
  const left = Math.floor(centerX) - radius, top = Math.floor(centerZ) - radius;
  const right = left + width, bottom = top + width;
  const distant: Cell[] = [], known = new Uint8Array(width * width);
  let count = 0;
  function outer(x: number, z: number, endX: number, endZ: number) {
    if (x < endX && z < endZ) distant.push({regionX:x, regionZ:z, spanX:endX-x, spanZ:endZ-z});
  }
  function split(x: number, z: number, endX: number, endZ: number) {
    const x0 = Math.max(x,left), x1 = Math.min(endX,right), z0 = Math.max(z,top), z1 = Math.min(endZ,bottom);
    if (x0 >= x1 || z0 >= z1) return outer(x,z,endX,endZ);
    outer(x,z,endX,z0);
    outer(x,z1,endX,endZ);
    outer(x,z0,x0,z1);
    outer(x1,z0,endX,z1);
    for (let j=z0; j<z1; j++) for (let i=x0; i<x1; i++) {
      known[(j-top)*width+i-left] = 1;
      count++;
    }
  }
  for (const tile of tiles) {
    if (!tile.cells) split(tile.minRegionX,tile.minRegionZ,tile.maxRegionX+1,tile.maxRegionZ+1);
    else for (const cell of tile.cells) split(cell.regionX,cell.regionZ,cell.regionX+(cell.spanX??1),cell.regionZ+(cell.spanZ??1));
  }
  const available = limit - (distant.length ? 4 : 0);
  // Spend spare vertices on small charts, keeping the same hard budget.
  let steps = mountains && count > 0 && count <= 32 ? 12 : 8;
  while (steps > 1 && Math.min((width*steps+1)**2,count*(steps+1)**2)>available) steps--;
  const stride = width*steps+1;
  // With a distant address, the tile coordinates are relative to that address.
  const unit = BigInt(WILDS_REGION_SIZE * 1_000_000);
  const sample = addressedTerrainWindow(shiftWorldAddress(origin ?? worldAddress(0,0), BigInt(left)*unit, BigInt(top)*unit));
  const vertexMap = new Uint16Array(count ? stride*stride : 0);
  const indices = new Uint16Array(count*steps*steps*6);
  const vertices: {x:number; z:number; height:number; edge:number; elevation:number; sun:number; slope:number}[] = [];
  const seen = (x:number,z:number) => x>=0 && z>=0 && x<width && z<width && known[z*width+x]===1;
  // Most interior cells have no coastline. Classify the surrounding
  // nine cells once per region, instead of once per vertex. A missing
  // neighbor still uses the full distance calculation, including holes.
  const interior = new Uint8Array(known.length);
  for (let j=0;j<width;j++) for (let i=0;i<width;i++) {
    let covered = true;
    for (let row=j-1; row<=j+1 && covered; row++) for (let col=i-1; col<=i+1; col++) {
      if (!seen(col,row) && !(distant.length && (col<0 || row<0 || col>=width || row>=width))) {
        covered = false;
        break;
      }
    }
    if (covered) interior[j*width+i] = 1;
  }
  function vertex(x:number,z:number) {
    const key = z*stride+x;
    if (vertexMap[key]) return vertexMap[key]-1;
    const rx=x/steps, rz=z/steps, worldX=rx*WILDS_REGION_SIZE, worldZ=rz*WILDS_REGION_SIZE;
    let elevation=sample.height(worldX,worldZ);
    if (mountains) {
      const wx=worldX+left*WILDS_REGION_SIZE, wz=worldZ+top*WILDS_REGION_SIZE;
      const cell=mapMountainCell(wx,wz,origin);
      mountains.add(cell);
      elevation=mapFloor(cell,wx,wz,elevation);
    }
    const distance = Math.min(rx,rz,width-rx,width-rz);
    // The far overview is a single plane. Ease the final region down to its
    // exact edge so even kilometer-long neighboring runs cannot leave cracks.
    const weight = distant.length ? Math.min(1,distance) : 1;
    // Measure the nearest uncharted corner in region units. Curved,
    // feathered borders stay inside the known area, including around holes.
    const i=Math.min(width-1,Math.floor(rx)), j=Math.min(width-1,Math.floor(rz));
    let across = 1, along = 1, diagonal = 1;
    if (!interior[j*width+i]) for (let row=j-1; row<=j+1; row++) for (let col=i-1; col<=i+1; col++) {
      if (seen(col,row) || (distant.length && (col<0 || row<0 || col>=width || row>=width))) continue;
      const dx=Math.max(col-rx,0,rx-col-1), dz=Math.max(row-rz,0,rz-row-1);
      if (!dx) along = Math.min(along, dz*3);
      if (!dz) across = Math.min(across, dx*3);
      if (dx && dz) diagonal = Math.min(diagonal, (dx*dx+dz*dz)*9);
    }
    // Round exposed right angles within the explored cell. Internal edges
    // retain full coverage, including through a one-cell-wide passage.
    const round = Math.max(0, .95 - Math.abs(across-along));
    const edge = Math.min(Math.sqrt(diagonal), Math.min(across,along) - round*round*.25*(1-Math.min(across,along)));
    const id = vertices.length;
    vertices.push({x:rx,z:rz,height:elevation*weight,edge,elevation,sun:0,slope:0});
    vertexMap[key]=id+1;
    return id;
  }
  let next=0;
  for(let j=0;j<width;j++) for(let i=0;i<width;i++) if(seen(i,j)) {
    for(let z=j*steps;z<(j+1)*steps;z++) for(let x=i*steps;x<(i+1)*steps;x++) {
      const a=vertex(x,z), b=vertex(x+1,z), c=vertex(x,z+1), d=vertex(x+1,z+1);
      indices[next++]=a; indices[next++]=c; indices[next++]=b;
      indices[next++]=b; indices[next++]=c; indices[next++]=d;
    }
    yield;
  }
  // Shade at the resolution of the displayed mesh. Use one-sided differences
  // at uncovered borders so the sea or the unknown never pulls a ridge down.
  const spacing = WILDS_REGION_SIZE / steps;
  function rise(before: number, center: number, after: number) {
    if (before && after) return (vertices[after-1].elevation - vertices[before-1].elevation) / (2*spacing);
    if (after) return (vertices[after-1].elevation - center) / spacing;
    if (before) return (center - vertices[before-1].elevation) / spacing;
    return 0;
  }
  for (let at=0; at<vertices.length; at++) {
    if ((at & 511) === 0) yield;
    const v = vertices[at];
    const i = Math.round(v.x*steps), key = Math.round(v.z*steps)*stride+i;
    const dx = rise(i ? vertexMap[key-1] : 0,v.elevation,i+1<stride ? vertexMap[key+1] : 0);
    const dz = rise(vertexMap[key-stride], v.elevation, vertexMap[key+stride]);
    const slope2 = dx*dx + dz*dz;
    v.slope = Math.sqrt(slope2);
    v.sun = (.58 + dx*.66 + dz*.47) / Math.sqrt(1+slope2);
  }
  function ground(worldX:number,worldZ:number) {
    const x=(worldX/WILDS_REGION_SIZE-left)*steps, z=(worldZ/WILDS_REGION_SIZE-top)*steps;
    if (!seen(Math.floor(x/steps),Math.floor(z/steps))) return null;
    const base=Math.floor(z)*stride+Math.floor(x), u=x-Math.floor(x), v=z-Math.floor(z);
    const reverse=u+v>1;
    const a=vertices[vertexMap[base+(reverse?stride+1:0)]-1];
    const b=vertices[vertexMap[base+1]-1], c=vertices[vertexMap[base+stride]-1];
    const wb=reverse?1-v:u, wc=reverse?1-u:v, wa=1-wb-wc;
    return {height:a.height*wa+b.height*wb+c.height*wc,
      elevation:a.elevation*wa+b.elevation*wb+c.elevation*wc};
  }
  return {left,top,steps,vertices,indices,ground,distant,origin,focusX:left+radius+.5,focusZ:top+radius+.5};
}

// Synchronous callers and the first chart render use exactly the same
// sampler, vertex order, triangles and derivatives.
export function atlasSurface(...args: Parameters<typeof atlasSurfaceSteps>) {
  const work = atlasSurfaceSteps(...args);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

export type AtlasSurface = ReturnType<typeof atlasSurface>;

/** Refine long overview strips from the camera end. Keep fragments inside
 * the original explored interval. The last fragment carries any remainder. */
export function atlasOverview(cells: readonly Cell[], focusX: number, focusZ: number) {
  const result: Cell[] = [];
  let extra = 384;
  for (const cell of cells) {
    const horizontal = cell.spanX >= cell.spanZ;
    const length = horizontal ? cell.spanX : cell.spanZ;
    if (!extra || length <= 8) {
      result.push(cell);
      continue;
    }
    const base = horizontal ? cell.regionX : cell.regionZ;
    const reverse = (horizontal ? focusX : focusZ) - base > length / 2;
    // Relative distances are bounded by a validated legacy atlas range.
    // Never convert an absolute v11 address to a floating-point position.
    for (const band of worldDistanceBands(BigInt(length))) {
      const start = Number(band.start), end = extra ? Number(band.end) : length;
      const coord = base + (reverse ? length-end : start);
      result.push(horizontal ? {...cell, regionX: coord, spanX: end-start}
        : {...cell, regionZ: coord, spanZ: end-start});
      if (end === length) break;
      extra--;
    }
  }
  return result;
}

// Concentric square grids. Every level uses the same spacing on BOTH
// axes even if the explorer has only travelled along one axis. The fixed
// texture never grows with the length of the journey.
export function atlasOverviewHeights({distant, focusX, focusZ, origin}: AtlasSurface) {
  const half = 32, width = half*2+1, levels = 7;
  let reach = 0;
  for (const {regionX:x,regionZ:z,spanX:w,spanZ:h} of distant)
    reach = Math.max(reach,focusX-x,focusZ-z,x+w-focusX,z+h-focusZ);
  const growth = Math.max(2, (reach/15)**(1/(levels-1)));
  const data = new Uint8Array(width*width*levels);
  for (let level=0;level<levels;level++) {
    const start=level*width*width, spacing=.5*growth**level;
    // Only sample charted strips plus the neighbors needed by the linear
    // filter. Adjacent ranges share the exact same texels at their seam.
    for (const {regionX:x,regionZ:z,spanX:w,spanZ:h} of distant) {
      const left=Math.max(-half,Math.floor((x-focusX)/spacing));
      const right=Math.min(half,Math.ceil((x+w-focusX)/spacing));
      if (left>right) continue;
      const top=Math.max(-half,Math.floor((z-focusZ)/spacing));
      const bottom=Math.min(half,Math.ceil((z+h-focusZ)/spacing));
      for (let j=top;j<=bottom;j++) {
        const row=start+(j+half)*width+half;
        data.fill(1,row+left,row+right+1);
      }
    }
    for (let j=-half;j<=half;j++) for (let i=-half;i<=half;i++) {
      const at=start+(j+half)*width+i+half;
      const radius=Math.max(Math.abs(i),Math.abs(j));
      const rim=level===0 && radius>=23 && radius<=25;
      if (!rim && (!data[at] || (level>0 && radius<Math.floor(25/growth)))) {
        data[at]=0;
        continue;
      }
      const x=(focusX+i*spacing)*WILDS_REGION_SIZE;
      const z=(focusZ+j*spacing)*WILDS_REGION_SIZE;
      data[at]=Math.round((frameHeight(x,z,origin)+8)*255/36);
    }
  }
  // The inner rim sits on half-region knots. Blend the last few detail
  // samples into this same grid without changing the actual physical height.
  function rimElevation(x:number,z:number,elevation:number) {
    const weight = Math.min(1, Math.max(Math.abs(x),Math.abs(z))-11.5);
    if (weight<=0) return elevation;
    const u=half+x*2, v=half+z*2;
    const i=Math.floor(u), j=Math.floor(v);
    const a=j*width+i;
    const north=data[a]+(data[a+1]-data[a])*(u-i);
    const south=data[a+width]+(data[a+width+1]-data[a+width])*(u-i);
    return elevation+( (north+(south-north)*(v-j))*36/255-8-elevation )*weight;
  }
  return {data,width,levels,growth,rimElevation};
}

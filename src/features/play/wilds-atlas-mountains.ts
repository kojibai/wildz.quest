import { DataTexture, FloatType, RGBAFormat } from "three";
import { WILDS_REGION_SIZE } from "./multiplayer-core";
import { WILDS_DISCOVERY_SITE_REGION_SIZE as SIZE } from "./wilds-discovery-sites";
import type { AtlasSurface } from "./wilds-atlas-surface";
import { mapMountainCell, type MapMountainCell } from "./wilds-map-terrain";

// One sparse texture for both the raised detail mesh and the flat overview.
// Index only charted cells. Never allocate the bounding box of a shared map.
// Each immutable field is packed once even if it straddles several cells.
const WIDTH = 256;
export function packAtlasMountains(cells: ReadonlySet<MapMountainCell>) {
  const offsets = new Map<string, number>();
  const unique = new Set<MapMountainCell["fields"][number]>();
  let slots = 1;
  while (slots < cells.size * 2) slots *= 2;
  let end = slots;
  for (const {fields} of cells) end += fields.length * 2;
  for (const {fields} of cells) for (const field of fields) {
    if (offsets.has(field.id)) continue;
    offsets.set(field.id, end);
    unique.add(field);
    end += Math.ceil(field.nodes.length / 4);
  }
  const height = Math.ceil(end / WIDTH);
  const data = new Float32Array(WIDTH * height * 4);
  for (const field of unique) {
    const start = offsets.get(field.id)! * 4;
    for (let i=0;i<field.nodes.length;i++) data[start+i] = field.nodes[i].topY;
  }
  let record = slots;
  for (const {x,z,fields} of cells) {
    if (!fields.length) continue;
    let slot = (Math.imul(x,73856093) ^ Math.imul(z,19349663)) & (slots-1);
    while (data[slot*4+3]) slot = (slot+1) & (slots-1);
    data.set([x,z,record,fields.length], slot*4);
    for (const field of fields) {
      const {center,halfExtents,columns,rows} = field;
      const start = offsets.get(field.id)!;
      // Store relative bounds so sub-metre shores survive a floating origin.
      data.set([center.x-halfExtents.x-x*SIZE, center.z-halfExtents.z-z*SIZE,
        (columns-1)/(2*halfExtents.x), (rows-1)/(2*halfExtents.z),
        columns,rows,start,0], record*4);
      record += 2;
    }
  }
  const texture = new DataTexture(data,WIDTH,height,RGBAFormat,FloatType);
  texture.needsUpdate = true;
  return { texture, mask: slots-1 };
}

// Process distant shared strips incrementally. The camera's detailed grid
// always has priority, even after a jump to a distant part of a huge atlas.
export function *overviewMountainCells(surface: AtlasSurface, known: ReadonlySet<MapMountainCell>) {
  const {focusX,focusZ,origin} = surface;
  const distance = (cell: AtlasSurface["distant"][number]) => Math.max(
    cell.regionX-focusX,focusX-cell.regionX-cell.spanX,cell.regionZ-focusZ,focusZ-cell.regionZ-cell.spanZ);
  const seen = new Set([...known].map(c=>c.x+":"+c.z));
  const scale = WILDS_REGION_SIZE / SIZE;
  for (const cell of [...surface.distant].sort((a,b)=>distance(a)-distance(b))) {
    const left = Math.floor(cell.regionX*scale), right = Math.ceil((cell.regionX+cell.spanX)*scale);
    const top = Math.floor(cell.regionZ*scale), bottom = Math.ceil((cell.regionZ+cell.spanZ)*scale);
    const cx = Math.min(right-1,Math.max(left,Math.floor(focusX*scale)));
    const cz = Math.min(bottom-1,Math.max(top,Math.floor(focusZ*scale)));
    for (let j=0; j<bottom-top; j++) {
      const z = cz+j<bottom ? cz+j : top+j-(bottom-cz);
      for (let i=0; i<right-left; i++) {
        const x = cx+i<right ? cx+i : left+i-(right-cx);
        const key = x+":"+z;
        if (seen.has(key)) continue;
        if (seen.size >= 768) return;
        seen.add(key);
        yield mapMountainCell(x*SIZE,z*SIZE,origin);
      }
    }
  }
}

export const atlasMountainGLSL = `
  uniform highp sampler2D ridgeGrid;
  uniform int ridgeMask;
  uniform vec2 ridgeAnchor;
  vec4 ridgeRead(int i) {
    return texelFetch(ridgeGrid, ivec2(i % ${WIDTH}, i / ${WIDTH}), 0);
  }
  float ridgeNode(int start, int index) {
    return ridgeRead(start+index/4)[index%4];
  }
  float ridgeHeight(vec2 point, float base) {
    vec2 p = point + mod(ridgeAnchor, ${SIZE}.);
    vec2 cell = floor(p / ${SIZE}.);
    p -= cell * ${SIZE}.;
    ivec2 key = ivec2(cell + floor(ridgeAnchor / ${SIZE}.));
    int slot = int((uint(key.x)*73856093u) ^ (uint(key.y)*19349663u)) & ridgeMask;
    vec4 bucket = ridgeRead(slot);
    for (int probe=0; probe<ridgeMask && bucket.w>0. && any(notEqual(ivec2(bucket.xy),key)); ++probe) {
      slot = (slot+1) & ridgeMask;
      bucket = ridgeRead(slot);
    }
    float h = base;
    for (int i=0; i<int(bucket.w); ++i) {
      int field = int(bucket.z)+2*i;
      vec4 box = ridgeRead(field);
      vec2 q = (p-box.xy)*box.zw;
      vec3 layoutInfo = ridgeRead(field+1).xyz;
      vec2 last = layoutInfo.xy-1.;
      if (any(lessThan(q,vec2(0.))) || any(greaterThan(q,last))) continue;
      // Same northwest/southeast diagonal as wildsMountainFieldValue.
      vec2 corner = min(floor(q),last-1.);
      vec2 uv = q-corner;
      int row = int(layoutInfo.x), start = int(layoutInfo.z);
      int a = int(corner.y)*row+int(corner.x);
      bool reverse = uv.x+uv.y>1.;
      float y = ridgeNode(start,reverse ? a+row+1 : a);
      vec2 weights = reverse ? 1.-uv.yx : uv;
      h=max(h,y+dot(vec2(ridgeNode(start,a+1),ridgeNode(start,a+row))-y,weights));
    }
    return h;
  }
`;

export type RidgeUniforms = {
  ridgeGrid: {value: DataTexture};
  ridgeMask: {value: number};
  ridgeAnchor: {value:[number,number]};
};

import { CAVE_WALL_RELIEF, type CaveExit } from "./wilds-cave-boundaries";
import * as THREE from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";

type Box = Readonly<{center:{x:number;y:number;z:number};halfExtents:{x:number;y:number;z:number}}>;
export { naturalWildsCaveWalls } from "./wilds-cave-boundaries";
/** One draw per surface role, independent of tunnel length. Built only when source geometry changes. */
export function createWildsCaveBatch(boxes:readonly Box[], role:"wall"|"floor"|"ceiling") {
  const unit = new THREE.BoxGeometry(1,1,1,1,role==="wall"?4:1,1).toNonIndexed();
  const source = unit.getAttribute("position"), normals = unit.getAttribute("normal");
  const positions = new Float32Array(boxes.length * source.count * 3);
  const normal = new Float32Array(positions.length), colors = new Float32Array(positions.length);
  const uv = new Float32Array(boxes.length * source.count * 2);
  const origin = boxes[0]?.center ?? {x:0,y:0,z:0};
  boxes.forEach((box,index)=>{
    // Vary mineral tint across the wall without another material or draw.
    const tint = .5 + .5*Math.sin(box.center.x*.22 + box.center.z*.17);
    for(let i=0;i<source.count;i++) {
      const vertex=index*source.count+i,offset=vertex*3;
      let x=box.center.x+source.getX(i)*box.halfExtents.x*2;
      const y=box.center.y+source.getY(i)*box.halfExtents.y*2;
      let z=box.center.z+source.getZ(i)*box.halfExtents.z*2;
      const nx=normals.getX(i),ny=normals.getY(i),nz=normals.getZ(i);
      if(role==="wall") {
        const band = source.getY(i)+.5;
        const relief = Math.sin(y*3.7+x*2.1+z*1.3)*CAVE_WALL_RELIEF*Math.sin(band*Math.PI);
        // Rock flares inward only overhead. Keep the path and camera clear.
        const overhang = Math.max(0,band-.66)*Math.max(0,box.halfExtents.y-2)*.7;
        x+=nx*(relief+overhang);z+=nz*(relief+overhang);
      }
      positions[offset]=x-origin.x;positions[offset+1]=y-origin.y;positions[offset+2]=z-origin.z;
      normal[offset]=nx;normal[offset+1]=ny;normal[offset+2]=nz;
      uv[vertex*2]=(nx ? z : x)/2;
      uv[vertex*2+1]=(ny ? z : y)/2;
      // Baked foot darkening and sediment tint, without extra lights or frame work.
      const shade=role==="wall" ? .68+(source.getY(i)+.5)*.24 : role==="ceiling" ? .72 : .88;
      const sediment = .94 + Math.sin(y * 6.7 + x * .13 + z * .19) * .06;
      const vein=role==="wall" && source.getY(i)===0 ? tint*.21 : 0;
      colors[offset]=shade*sediment*(1-vein);
      colors[offset+1]=shade*sediment*(.97+vein*.65);
      colors[offset+2]=shade*sediment*(.91+vein);
    }
  });
  unit.dispose();
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
  geometry.setAttribute("normal",new THREE.BufferAttribute(normal,3));
  geometry.setAttribute("uv",new THREE.BufferAttribute(uv,2));
  geometry.setAttribute("color",new THREE.BufferAttribute(colors,3));
  geometry.computeBoundingSphere();
  if(role!=="ceiling")return {geometry,origin};
  // A bounded mineral fringe remains well above standing clearance; merged into the ceiling draw.
  const details=[geometry];
  for(const box of boxes.filter(b=>Math.min(b.halfExtents.x,b.halfExtents.z)>2).slice(0,16)) {
    for(let i=0;i<4;i++) {
      const seed=Math.sin(box.center.x*12.9898+box.center.z*78.233+i*31.7)*43758.5453;
      const fraction=seed-Math.floor(seed),height=.18+fraction*.22;
      const crystal=new THREE.ConeGeometry(.09+fraction*.06,height,5).toNonIndexed();
      crystal.rotateZ(Math.PI);
      crystal.translate(box.center.x-origin.x+(i%2?1:-1)*box.halfExtents.x*.7,box.center.y-box.halfExtents.y-origin.y-height/2,box.center.z-origin.z+(i<2?-1:1)*box.halfExtents.z*.7);
      const p=crystal.getAttribute("position"),tint=new Float32Array(p.count*3);
      for(let j=0;j<p.count;j++)tint.set([.78,.75,.67],j*3);
      crystal.setAttribute("color",new THREE.BufferAttribute(tint,3));details.push(crystal);
    }
  }
  if(details.length===1)return {geometry,origin};
  const merged=mergeGeometries(details,false)!;
  for(const detail of details)detail.dispose();
  merged.computeBoundingSphere();return {geometry:merged,origin};
}

/** A continuous, recessed opening. Coordinates are relative to the center
 * of the doorway, one metre above the approach. The skirt beds into rock. */
export function createWildsCaveMouth(siteKey:string){
  const seed=parseInt(siteKey.slice(siteKey.lastIndexOf(":")+1).slice(-8),16) || 1;
  const slices=18;
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  // Radius, crown, footing, depth and reflected light, from throat to back.
  const bands=[
    [0,0,0,-.38,.006],[.65,.66,1.08,-.34,.012],
    [.79,.8,1.11,.09,.16],[1.04,1.11,1.36,.27,.68],
    [1.51,1.47,1.83,-.28,1],[1.58,1.41,2.08,-1.29,.84],
    [1.2,1.04,1.96,-2.13,.62],[0,0,0,-2.21,.54]
  ] as const;
  const lean=.13*Math.sin(seed);
  for(const [row,[radius,crown,foot,z,shade]] of bands.entries()){
    for(let i=0;i<slices;i++){
      const theta=i*Math.PI*2/slices;
      const rough=Math.sin(seed+i*13.41+row*1.73);
      const s=Math.sin(theta),c=Math.cos(theta);
      const x=c*radius*(1+.085*rough)+lean*radius*Math.max(0,s);
      const y=s*(s>0?crown:foot)*(1+.09*Math.sin(i*32.5+seed));
      positions.push(x,y,z+radius*.1*rough);
      const k=shade*(.95+.11*rough);
      colors.push(.24*k,.217*k,.189*k);
      if(row===0)continue;
      const a=row*slices+i,b=row*slices+(i+1)%slices;
      if(row>1)indices.push(a-slices,a,b-slices);
      if(row<bands.length-1)indices.push(b-slices,a,b);
    }
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  mesh.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  mesh.setIndex(indices);
  const flat=mesh.toNonIndexed();
  mesh.dispose();
  flat.computeVertexNormals();
  return flat;
}

/** Shared vertices carry the sediment and rock texture across chamber joins. */
export function createCaveGroundGeometry(floor: import("./wilds-cave-floor").CaveFloor) {
  const { origin, heights, xs, zs, triangles } = floor;
  const positions = new Float32Array(heights.length * 3);
  const colors = new Float32Array(positions.length);
  const uv = new Float32Array(heights.length * 2);
  for (let i = 0; i < heights.length; i++) {
    const x = xs[i % xs.length]!, z = zs[Math.floor(i / xs.length)]!, y = heights[i]!;
    const shade = .88 * (.94 + Math.sin(y * 6.7 + x * .13 + z * .19) * .06);
    positions[3*i] = x-origin.x;
    positions[3*i+1] = y-origin.y;
    positions[3*i+2] = z-origin.z;
    uv[2*i] = (x-origin.x)/2;
    uv[2*i+1] = (z-origin.z)/2;
    colors[3*i] = shade;
    colors[3*i+1] = shade*.97;
    colors[3*i+2] = shade*.91;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return { geometry, origin };
}

/** Cut a rectangular rough opening. Keep the original face in the collision
 * index so travel still goes through the admitted portal. */
export function cutCaveExits(walls:readonly Box[], exits:readonly CaveExit[]) {
  let result=walls;
  for (const {center:p,axis,sign,width} of exits) {
    const along=axis==="x"?"z":"x";
    const next:Box[]=[];
    for (const wall of result) {
      const {center:c,halfExtents:h}=wall;
      const lo=c[along]-h[along], hi=c[along]+h[along], top=c.y+h.y;
      if (Math.abs(c[axis]+sign*h[axis]-p[axis])>.001 || lo>=p[along]+width || hi<=p[along]-width ||
          top<=p.y || c.y-h.y>=p.y+2.36) {
        next.push(wall);
        continue;
      }
      function piece(a:number,b:number,base:number) {
        if (b-a<.00001 || top<=base) return;
        next.push({center:{...c,[along]:(a+b)/2,y:(top+base)/2},halfExtents:{...h,[along]:(b-a)/2,y:(top-base)/2}});
      }
      piece(lo,p[along]-width,c.y-h.y);
      piece(Math.max(lo,p[along]-width),Math.min(hi,p[along]+width),p.y+2.36);
      piece(p[along]+width,hi,c.y-h.y);
    }
    result=next;
  }
  return result;
}

/** A broken lintel, two jambs and an inclined stone floor lead out to
 * reflected light. The reveal extends behind the wall, open at ground level. */
export function createCaveExitGeometry(exit:CaveExit) {
  const points:number[]=[], colors:number[]=[];
  const profiles=[
    [[-1.15,-.24],[-1.15,1.23],[-1.15,2.5],[-.45,2.5],[.49,2.5],[1.15,2.5],[1.15,1.08],[1.15,-.24]],
    [[-.92,-.18],[-.82,1.06],[-.9,1.66],[-.43,2.21],[.24,2.24],[.71,1.87],[.96,.73],[.88,-.18]],
    [[-.79,-.09],[-.72,1.1],[-.64,1.48],[-.5,1.88],[.08,1.97],[.58,1.74],[.79,.89],[.71,-.09]],
    [[-.62,.22],[-.51,.92],[-.55,1.44],[-.22,1.73],[.1,1.75],[.48,1.62],[.61,.71],[.57,.22]]
  ];
  function vertex(row:number,i:number) {
    const [x,y]=profiles[row]![i]!;
    points.push(x!*exit.width,y!,[-.14,.08,-.46,-1.56][row]!);
    const light= [.19,.24,.045,.34][row]!*(.72+.25*Math.sin(i*47));
    if (exit.flooded) colors.push(light*(exit.flooded?.07:.7),light*.88,light);
    else colors.push(light,light*.9,light*.76);
  }
  for (let row=1;row<profiles.length;row++) for(let i=0;i<8;i++) {
    const j=(i+1)%8;
    vertex(row-1,i); vertex(row,i); vertex(row,j);
    vertex(row-1,i); vertex(row,j); vertex(row-1,j);
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  mesh.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  mesh.computeVertexNormals();
  return mesh;
}

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { HotspotCover } from "./wilds-creature-habitat";
import { GOLDEN_ANGLE } from "./wilds-natural-form";
import { createWildsOrganicGeometry } from "./wilds-organic-geometry";

export const habitatTones: Record<HotspotCover, string> = {
  grass: "#2f8d51", flowers: "#ff8dad", tree: "#236b43", rock: "#7f827d",
  cave: "#3b3446", water: "#45aee7", ruin: "#b49b75", energy: "#f7c948"
};

export function stoneCover(cover: HotspotCover) {
  return cover === "rock" || cover === "cave" || cover === "ruin";
}

// A tapered cane, four folded leaves and a bud use the old capsule's
// triangle budget. Each blade starts on the cane and has a closed back so
// both sides shade and cast shadows with the ordinary opaque program.
function shoot(cover: HotspotCover, index: number, offset: number) {
  const flower = cover === "flowers", tree = cover === "tree";
  const base = -.37 - Math.abs(offset)*.08, tip = .225 + .028*Math.sin(index*2.7);
  const points: number[] = [], colors: number[] = [], uv: number[] = [], triangles: number[] = [];
  const leaf = new THREE.Color(flower ? "#4d953c" : habitatTones[cover]);
  const stem = tree ? new THREE.Color("#896545") : leaf;
  const bud = flower ? new THREE.Color(habitatTones.flowers) : leaf;
  function vertex(x:number, y:number, z:number, u:number, v:number, tone:THREE.Color, light:number) {
    points.push(x,y,z);
    colors.push(tone.r*light, tone.g*light, tone.b*light);
    uv.push(u,v);
    return points.length/3-1;
  }
  for (let row=0; row<3; row++) {
    const h = row*.5, r = (tree ? .044 : .024) * (1-.69*h);
    for (let i=0; i<5; i++) {
      const a = i*Math.PI*2/5, k = row*5+i, next = row*5+(i+1)%5;
      vertex(Math.cos(a)*r,base+(tip-base)*h,Math.sin(a)*r,i/5,h,stem,.37+h*.76);
      if (row<2) triangles.push(k,k+5,next, next,k+5,next+5);
    }
  }
  for (let i=1; i<4; i++) triangles.push(0,i,i+1, 10,11+i,10+i);
  for (let i=0; i<4; ++i) {
    const a = (i+index*.65)*GOLDEN_ANGLE, x = Math.cos(a), z = Math.sin(a);
    const y = -.13+i*.084, reach = (tree ? .17 : .13) - i*.011;
    const rise = (tree ? .063 : .131) + .026*Math.cos(3*a), width = tree ? .064 : .046;
    const root = vertex(0,y,0,.5,0,leaf,.52);
    const end = vertex(x*reach,y+rise,z*reach,.5,1,leaf,1.56);
    for (let j=0; j<4; ++j) {
      const side = j===1 ? width : j===3 ? -width : 0;
      const lift = j===0 ? .037 : j===2 ? .009 : .022;
      vertex(x*reach*.48-z*side,y+rise*.58+lift,z*reach*.48+x*side,.5+.5*side/width,.5,
        leaf, j===0 ? 1.33 : j===2 ? .71 : 1);
      const p = root+2+j, q = root+2+(j+1)%4;
      triangles.push(root,q,p, end,p,q);
    }
  }
  const throat = vertex(0,tip-.004,0,.5,0,bud,.83);
  const crown = vertex(0,tip+.035,0,.5,1,bud,1.6);
  for (let i=0; i<5; i++) {
    const a = i*Math.PI*2/5, r = flower ? .071 : .029;
    const p = crown+1+i, q = crown+1+(i+1)%5;
    vertex(Math.cos(a)*r,tip+.018,Math.sin(a)*r,.5+.5*Math.cos(a),.5+.5*Math.sin(a),bud,1.18);
    triangles.push(crown,q,p,throat,p,q);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(points,3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(triangles);
  g.computeVertexNormals();
  return g;
}

// The five pieces always rustle together. Bake their original offsets and
// rotations once and draw them with one material, including the PCF pass.
export function createWildsHabitatCover(cover: HotspotCover) {
  const pieces: THREE.BufferGeometry[] = [];
  const color = new THREE.Color(habitatTones[cover]);
  for (let i=0; i<5; i++) {
    const offset = (i-2)*.5;
    let part: THREE.BufferGeometry;
    if (stoneCover(cover)) {
      part = createWildsOrganicGeometry("stone").scale(.24,.27,.24);
      const tint = part.getAttribute("color");
      for (let j=0; j<tint.count; j++) {
        tint.setXYZ(j,tint.getX(j)*color.r,tint.getY(j)*color.g,tint.getZ(j)*color.b);
      }
    } else if (cover === "water" || cover === "energy") {
      part = new THREE.IcosahedronGeometry(.19,1);
      const p = part.getAttribute("position"), tint = new THREE.BufferAttribute(new Float32Array(p.count*3),3);
      for (let j=0; j<p.count; j++) {
        const h = p.getY(j)/.19, shade = .91+h*.5;
        tint.setXYZ(j,color.r*shade,color.g*shade,color.b*shade);
      }
      part.setAttribute("color",tint);
    } else part = shoot(cover,i,offset);
    const rotation = new THREE.Euler(.12,offset*.4,offset*-.32);
    part.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rotation));
    part.translate(offset*.25,.2+Math.abs(offset)*.08,i%2 ? -.1 : .08);
    pieces.push(part);
  }
  const geometry = mergeGeometries(pieces,false);
  for (const part of pieces) part.dispose();
  geometry.computeBoundingSphere();
  return geometry;
}

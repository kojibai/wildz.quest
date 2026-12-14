import * as THREE from "three";

// Raised centre ridges catch the light from either side. North is negative Z.
export function commonsCompassRose() {
  const vertices: number[] = [], colors: number[] = [];
  for (let point = 0; point < 8; point++) {
    const angle = point * Math.PI / 4;
    const dx = Math.sin(angle), dz = -Math.cos(angle);
    const length = point === 0 ? .84 : point % 2 ? .52 : .73;
    const width = point % 2 ? .075 : .125;
    for (const side of [-1,1]) {
      const edge = [dx*.27 - dz*width*side, .015, dz*.27 + dx*width*side];
      const tip = [dx*length, .016, dz*length];
      vertices.push(0,.135,0,...(side === 1 ? edge : tip),...(side === 1 ? tip : edge));
      const color = new THREE.Color(point === 0 ? "#ff8352" : point % 2 ? "#78e2cc" : "#ffe09c");
      if (side < 0) color.multiplyScalar(.55);
      for (let i=0; i<3; i++) colors.push(color.r,color.g,color.b);
    }
  }
  const rose = new THREE.BufferGeometry();
  rose.setAttribute("position", new THREE.Float32BufferAttribute(vertices,3));
  rose.setAttribute("color", new THREE.Float32BufferAttribute(colors,3));
  rose.computeVertexNormals();
  return rose;
}

// A woven chevron and scalloped hem share one cloth mesh across the four gates.
export function echoStandard() {
  const cloth = new THREE.PlaneGeometry(2.8,1.25,24,12);
  const positions = cloth.getAttribute("position");
  const colors = new THREE.BufferAttribute(new Float32Array(positions.count * 3),3);
  for (let i=0; i<positions.count; i++) {
    const u = i % 25, v = Math.floor(i/25);
    const distance = Math.abs(u-12);
    const hem = 1 - distance/12;
    const drop = v/12;
    positions.setY(i,positions.getY(i)-.28*hem*drop);
    positions.setZ(i,Math.sin(u*Math.PI/4)*(.032+.055*drop));
    const gold = v === 0 || v === 12 || u === 0 || u === 24 ||
      (distance <= 6 && (v === 8-distance || v === 9-distance));
    colors.setXYZ(i,1, gold ? .86 : .33, gold ? .52 : .5);
  }
  cloth.setAttribute("color",colors);
  cloth.computeVertexNormals();
  return cloth;
}

// The same encounter keeps its orientation across camera moves and revisits.
export function encounterBearing(seedDigest: string) {
  const seed = parseInt(seedDigest.slice(-8),16);
  return Number.isFinite(seed) ? seed / 0x100000000 * Math.PI * 2 : 0;
}

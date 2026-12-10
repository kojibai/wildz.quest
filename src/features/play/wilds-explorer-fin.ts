import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** One boot-mounted fin. Both sides share this mesh, with independent blade flex. */
export function createWildsExplorerFin() {
  const stations = [
    [.16, .078, .012], [.24, .081, .021], [.32, .106, .024],
    [.46, .136, .017], [.59, .151, .005], [.69, .145, -.015], [.735, .114, -.027]
  ];
  const columns = 11;
  const layer = stations.length * columns;
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const dark = new THREE.Color("#143941"), rail = new THREE.Color("#67deca");
  const panel = new THREE.Color("#2aaba3"), color = new THREE.Color();

  for (const face of [1, -1]) {
    for (const [length, width, camber] of stations) {
      for (let column = 0; column < columns; column++) {
        const u = column / (columns - 1) * 2 - 1;
        const edge = Math.abs(u);
        const rib = Math.exp(-((edge - .6) ** 2) / .024);
        const tip = THREE.MathUtils.smoothstep(length, .59, .735);
        const scoop = tip * (.035 * (1 - edge) ** 2 + .063 * edge ** 5);
        const thickness = (.014 - .009 * tip) * (1 - edge * .5);
        positions.push(u * width, camber - .019 + face * thickness + .009 * rib, -length + scoop);
        color.copy(panel).lerp(rail, rib * .85).lerp(dark, Math.max(edge ** 9, 1 - THREE.MathUtils.smoothstep(length, .17, .31)));
        if (face < 0) color.multiplyScalar(.7);
        colors.push(color.r, color.g, color.b);
      }
    }
  }

  for (let row = 0; row < stations.length - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const a = row * columns + column, b = a + columns;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
      indices.push(a + layer, b + layer, a + 1 + layer, a + 1 + layer, b + layer, b + 1 + layer);
    }
  }
  const rim = (a: number, b: number) => indices.push(b, a, a + layer, b, a + layer, b + layer);
  for (let column = 0; column < columns - 1; column++) {
    rim(column, column + 1);
    rim(layer - columns + column + 1, layer - columns + column);
  }
  for (let row = 0; row < stations.length - 1; row++) {
    rim((row + 1) * columns, row * columns);
    rim((row + 1) * columns - 1, (row + 2) * columns - 1);
  }

  const blade = new THREE.BufferGeometry();
  blade.setIndex(indices);
  blade.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  blade.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  blade.computeVertexNormals();

  // The rubber toe pocket overlaps the front of the existing boot. A heel strap
  // runs around the boot instead of adding a second foot silhouette.
  const pocket = new THREE.SphereGeometry(1, 16, 10).scale(.095, .049, .131).translate(0, -.012, -.115);
  const strap = new THREE.TorusGeometry(1, .15, 6, 16).rotateX(Math.PI / 2).scale(.084, .058, .102).translate(0, .011, -.021);
  for (const part of [pocket, strap]) {
    part.deleteAttribute("uv");
    const count = part.getAttribute("position").count;
    const rubber = new Float32Array(count * 3);
    for (let i = 0; i < rubber.length; i += 3) dark.toArray(rubber, i);
    part.setAttribute("color", new THREE.BufferAttribute(rubber, 3));
  }
  const geometry = mergeGeometries([blade, pocket, strap])!;
  for (const part of [blade, pocket, strap]) part.dispose();

  const base = geometry.getAttribute("position");
  geometry.morphAttributes.position = [];
  geometry.morphAttributes.normal = [];
  // Two absolute shapes avoid moving any part of the boot pocket at all.
  for (const direction of [1, -1]) {
    const bent = base.clone();
    for (let i = 0; i < layer * 2; i++) {
      const lever = Math.max(0, -base.getZ(i) - .25);
      bent.setY(i, base.getY(i) + direction * lever * lever * .66);
      bent.setZ(i, base.getZ(i) + lever * lever * .12);
    }
    const shape = new THREE.BufferGeometry();
    shape.setIndex(geometry.getIndex());
    shape.setAttribute("position", bent);
    shape.computeVertexNormals();
    geometry.morphAttributes.position.push(bent);
    geometry.morphAttributes.normal.push(shape.getAttribute("normal"));
    shape.dispose();
  }
  return geometry;
}

import * as THREE from "three";

type Renderer = Pick<THREE.WebGLRenderer, "compile" | "getRenderTarget" | "setRenderTarget" | "shadowMap">;

// Three's compile() prepares the display material only. The first PCF pass
// otherwise links depth programs and immediately reflects their uniforms.
// Mirror r182's directional caster flags in a scratch scene. No shadow draw,
// light reparenting, mutation of live materials or readback is needed.
export function prepareWildsShadowPrograms(renderer: Renderer, scene: THREE.Scene, camera: THREE.Camera) {
  if (!renderer.shadowMap?.enabled || renderer.shadowMap.type !== THREE.PCFShadowMap || renderer.getRenderTarget()) return;
  const lighting = new THREE.Scene();
  const variants = new Set<string>();
  const temporary: THREE.MeshDepthMaterial[] = [];
  const casters = new THREE.Object3D();
  let sun = false;
  scene.traverseVisible(object => {
    if (!object.layers.test(camera.layers)) return;
    if ((object as THREE.Light).isLight) {
      // compile() only traverses these references to collect lights. Keep
      // the same light counts as the display scene, without its fog.
      lighting.children.push(object);
      if ((object as THREE.DirectionalLight).isDirectionalLight && object.castShadow) sun = true;
      return;
    }
    const mesh = object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (!mesh.isMesh || (!mesh.castShadow && !mesh.customDepthMaterial) || Array.isArray(mesh.material)) return;
    const m = mesh.material;
    if (!m.visible || m.displacementMap || m.clipShadows || m.alphaMap) return;
    const custom = mesh.customDepthMaterial;
    if (custom && !(custom instanceof THREE.MeshDepthMaterial)) return;
    const side = m.shadowSide ?? (m.side === THREE.FrontSide ? THREE.BackSide :
      m.side === THREE.BackSide ? THREE.FrontSide : THREE.DoubleSide);
    const instances = object as THREE.InstancedMesh;
    const skin = (object as THREE.SkinnedMesh).isSkinnedMesh;
    const morph = mesh.geometry.morphAttributes;
    const alphaTest = m.alphaToCoverage ? .5 : m.alphaTest;
    // A ridge owns one depth material even at its distant LOD. Link it
    // once with the actual shadow flags and let the scene release it.
    // Never edit a live material just to make it match a proxy.
    const retained = custom && custom.side === side && custom.map === (m.map ?? null)
      && custom.alphaTest === alphaTest ? custom : undefined;
    if (!mesh.castShadow && !retained) return;
    const key = [custom?.uuid, side, m.map?.channel, alphaTest > 0, instances.isInstancedMesh,
      !!instances.instanceColor, skin, morph.position?.length, morph.normal?.length].join("/");
    if (variants.has(key)) return;
    variants.add(key);
    let depth = retained;
    if (!depth) {
      depth = new THREE.MeshDepthMaterial({ side, map: m.map ?? null, alphaTest });
      if (custom) {
        depth.depthPacking = custom.depthPacking;
        depth.onBeforeCompile = custom.onBeforeCompile;
      }
      temporary.push(depth);
    }
    // compile reads mesh flags and geometry but never draws these proxies.
    const proxy = Object.create(mesh) as THREE.Mesh;
    proxy.material = depth;
    proxy.children = [];
    casters.children.push(proxy);
  });
  const release = () => {
    for (const material of temporary) material.dispose();
    temporary.length = 0;
  };
  if (!sun || !variants.size) { release(); return; }
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  try {
    renderer.setRenderTarget(target);
    renderer.compile(casters, camera, lighting);
    return release;
  } catch (error) {
    release();
    throw error;
  } finally {
    renderer.setRenderTarget(null);
    target.dispose();
  }
}

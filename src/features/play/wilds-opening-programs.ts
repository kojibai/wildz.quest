import * as THREE from "three";
import { yieldWildzForeground } from "../../lib/performance/wildz-foreground-yield";
import { createWildsFaceMaterial } from "./wilds-face-geometry";
import { createWildsAmbientFishMaterial } from "./wilds-ambient-fish";
import { createWildsAmbientBirdMaterial } from "./wilds-ambient-birds";
import { wildsBarkRelief } from "./wilds-natural-material";
import { weatherWildsStone } from "./wilds-rock-material";
import { createWildsWaterSurface } from "./wilds-water-surface";
import { createReef } from "./wilds-seabed";
import { WILDS_MAJOR_ROUTES } from "./wilds-world-geography";
import { createGroundWeather } from "./wilds-ground-weather";
import { createWildsFlowMaterial, createWildsMonumentStoneMaterial } from "./wilds-monument-geometry";
import { createWildsFoliageBreeze } from "./use-wilds-foliage-breeze";

type Renderer = Pick<THREE.WebGLRenderer, "compile" | "getContext" | "extensions">;
type Compile = THREE.Material["onBeforeCompile"];

// These shaders normally start linking only after the last component mounts.
// Let the same renderer link common outdoor variants during React's render
// slices. Three owns all program matching. No uniforms, pixels, inventory or
// geometry from this scratch scene are used in the displayed world.
function outdoorPrograms(coat: Compile) {
  const lighting = new THREE.Scene();
  lighting.fog = new THREE.Fog(0, 1, 2);
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  // Outdoor atmosphere, lantern and local actor lights. A different light
  // count simply misses Three's program cache and compiles as usual.
  lighting.add(sun, new THREE.DirectionalLight(), new THREE.HemisphereLight(), new THREE.SpotLight());
  for (let i = 0; i < 5; i++) lighting.add(new THREE.PointLight());

  const geometry = new THREE.BufferGeometry();
  const map = new THREE.Texture();
  const side = THREE.DoubleSide;
  const time = { value: 0 };
  const water = createWildsWaterSurface();
  const breeze = createWildsFoliageBreeze();
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[] = [];
  const standard = (props: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial(props);
  function add(material: THREE.Material, kind: "mesh" | "instances" | "colored" | "skin" = "mesh", compile?: Compile) {
    if (compile) material.onBeforeCompile = compile;
    if (kind === "instances" || kind === "colored") {
      const mesh = new THREE.InstancedMesh(geometry, material, 1);
      if (kind === "colored") mesh.setColorAt(0, new THREE.Color());
      meshes.push(mesh);
    } else if (kind === "skin") meshes.push(new THREE.SkinnedMesh(geometry, material));
    else meshes.push(new THREE.Mesh(geometry, material));
  }
  add(standard({ map, vertexColors: true }), "mesh", createGroundWeather(WILDS_MAJOR_ROUTES).compile);
  add(new THREE.MeshPhysicalMaterial({ side, clearcoat: 1, transparent: true, forceSinglePass: true }), "mesh", water.compile);
  add(new THREE.MeshPhysicalMaterial({ clearcoat: 1, transparent: true, alphaTest: .001 }), "mesh", water.compile);
  add(standard());
  add(standard({ map }));
  add(standard({ map, vertexColors: true }));
  add(standard({ map, vertexColors: true, side }));
  add(createWildsMonumentStoneMaterial(map));
  add(createWildsFlowMaterial(time));
  add(standard({ map, vertexColors: true }), "instances", wildsBarkRelief);
  add(standard({ map, vertexColors: true }), "instances", weatherWildsStone);
  add(standard({ map, vertexColors: true, side, alphaTest: .42 }), "instances", breeze.canopy);
  const flowers = standard({ side, vertexColors: true }), grass = standard({ map, side, vertexColors: true, alphaTest: .36 });
  flowers.customProgramCacheKey = () => "wilds-flower";
  grass.customProgramCacheKey = () => "wilds-grass";
  add(flowers, "instances", breeze.flower);
  add(grass, "instances", breeze.grass);
  add(standard(), "instances");
  add(createWildsAmbientFishMaterial(time), "instances");
  add(createWildsAmbientBirdMaterial(time), "instances");
  add(standard({ map, side }), "instances");
  add(standard({ map, side }), "colored");
  add(standard({ map }), "colored");
  add(standard({ map }), "skin");
  add(standard({ map, vertexColors: true, bumpMap: map }));
  add(standard({ map, emissiveMap: map }));
  add(createWildsFaceMaterial(map, .68, 1).material);
  add(createWildsFaceMaterial(map, .68, 1, false, true).material);
  add(standard({ map, vertexColors: true, bumpMap: map }), "mesh", coat);
  add(standard({ map, vertexColors: true }), "mesh", coat);
  add(standard({ transparent: true }));
  return { lighting, meshes, dispose() {
    for (const mesh of meshes) {
      mesh.material.dispose();
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    }
    geometry.dispose();
    map.dispose();
  }};
}

const active = new WeakMap<Renderer, () => void>();

// Drop speculative references after the live materials acquire their
// programs, before the completion poll snapshots the renderer's handles.
export function releaseOpeningPrograms(renderer: Renderer) {
  active.get(renderer)?.();
}

export function startOpeningPrograms(renderer: Renderer, camera: THREE.Camera, coat: Compile,
  yieldTask = yieldWildzForeground) {
  releaseOpeningPrograms(renderer);
  let batch: ReturnType<typeof outdoorPrograms> | undefined;
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    active.delete(renderer);
    batch?.dispose();
    batch = undefined;
  }
  active.set(renderer, stop);
  async function submit() {
    if (!renderer.extensions.has("KHR_parallel_shader_compile")) return stop();
    const context = renderer.getContext();
    await yieldTask();
    if (stopped || context.isContextLost()) return stop();
    batch = outdoorPrograms(coat);
    let until = performance.now() + 3;
    for (const mesh of batch.meshes) {
      renderer.compile(mesh, camera, batch.lighting);
      if (performance.now() >= until) {
        context.flush();
        await yieldTask();
        if (stopped || context.isContextLost()) return stop();
        until = performance.now() + 3;
      }
    }
    context.flush();
  }
  void submit().catch(stop);
  return stop;
}

// These material variants come and go as landmarks and wet tiles stream.
// Keep their program references across boundaries. Nothing is added to the
// scene or uploaded as geometry. The normal idle queue submits one at a time.
export function createWildsTravelPrograms() {
  const geometry = new THREE.BufferGeometry(), map = new THREE.Texture();
  const wood = new THREE.MeshStandardMaterial({ map });
  wood.onBeforeCompile = wildsBarkRelief;
  const pool = new THREE.MeshPhysicalMaterial({ clearcoat: .8 });
  // Shoreline crossings unmount the last kelp patch on dry ground. Keep
  // the colored instancing variant linked across that boundary. Reflecting
  // a freshly linked reef on first draw can block WebKit for multiple frames.
  const kelp = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  kelp.onBeforeCompile = createReef().compile;
  const reef = new THREE.InstancedMesh(geometry, kelp, 1);
  reef.setColorAt(0, new THREE.Color());
  const meshes = [reef, new THREE.Mesh(geometry, wood), new THREE.Mesh(geometry, pool)];
  return { meshes, dispose() {
    reef.dispose();
    kelp.dispose();
    wood.dispose();
    pool.dispose();
    map.dispose();
    geometry.dispose();
  }};
}

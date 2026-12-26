import * as THREE from "three";
import { GROUND_CLEARANCE } from "./wilds-natural-form";
import { WILDS_TERRAIN_WATER_SURFACE_ELEVATION as sea } from "./wilds-terrain-authority";

// Project the actual graded shoreline and a low-poly canopy into lake space.
// The image and its projector stay together between updates. The water samples
// them in patch coordinates so walking doesn't drag a stale screen-space image.
export function createLakeMirror() {
  const projector = { value: new THREE.Matrix4() };
  const map = { value: null as THREE.Texture | null };
  const strength = { value: 0 };
  const uniforms = { lakeProjector: projector, lakeMirror: map, lakeStrength: strength };
  const candidate = new THREE.Matrix4();
  let pass: ReturnType<typeof createPass> | undefined;
  let ground: THREE.BufferGeometry | undefined;
  let groundPositions: ArrayLike<number> | undefined;
  let due = 0, time = 0, recovery = 0;
  function prepare(patch: THREE.BufferGeometry | undefined, seconds: number, dt: number,
    gl?: THREE.WebGLRenderer, camera?: THREE.Camera) {
    time = seconds;
    const positions = patch?.getAttribute("position")?.array;
    if (ground !== patch || groundPositions !== positions) {
      groundPositions = positions;
      ground = patch;
      strength.value = 0;
      map.value = null;
    }
    // Leave slow frames and the first draw to the world. Under load,
    // smoothly return to the sky reflection rather than blocking a step.
    if (dt > .024) recovery = time + .24;
    // Submit both variants ahead of the first capture, outside the main
    // render. Compiling inside onBeforeRender would disturb its light state.
    if (ground && !pass && time >= .3 && time >= recovery && gl && camera
      && !gl.xr.isPresenting && !gl.getRenderTarget() && gl.extensions.has("KHR_parallel_shader_compile")) {
      pass = createPass();
      try {
        gl.setRenderTarget(pass.target);
        gl.compile(pass.scene, camera);
      } finally {
        gl.setRenderTarget(null);
      }
      due = time + .1;
    }
    strength.value = THREE.MathUtils.damp(strength.value, ground && map.value && time >= recovery ? 1 : 0, 8, dt);
  }
  const draw: THREE.Material["onBeforeRender"] = (gl, scene, camera, _geometry, object) => {
    if (!ground || time < due || time < recovery || time < .45 || gl.xr.isPresenting || gl.getRenderTarget()) return;
    const height = camera.matrixWorld.elements[13] - object.matrixWorld.elements[13] - sea;
    if (height <= 0 || height > 12) { strength.value = 0; return; }
    due = time + .1;
    candidate.multiplyMatrices(camera.projectionMatrix, object.modelViewMatrix);
    pass ??= createPass();
    const trees = scene.getObjectByName("ecology-upper") as THREE.InstancedMesh | undefined;
    if (map.value && pass.bank.geometry === ground && candidate.equals(projector.value)
      && trees?.instanceMatrix === pass.source && (trees?.instanceMatrix.version ?? -1) === pass.version) return;
    pass.bank.geometry = ground;
    pass.bank.matrix.copy(object.matrixWorld);
    pass.bank.matrixWorldNeedsUpdate = true;
    const canopy = pass.canopy;
    canopy.count = Math.min(trees?.count ?? 0, canopy.instanceMatrix.count);
    if (!trees) { pass.source = undefined; pass.version = -1; }
    if (trees && canopy.count) {
      canopy.matrix.copy(trees.matrixWorld);
      canopy.matrixWorldNeedsUpdate = true;
      if (trees.instanceMatrix !== pass.source || trees.instanceMatrix.version !== pass.version) {
        pass.source = trees.instanceMatrix;
        pass.version = pass.source.version;
        canopy.instanceMatrix.array.set(pass.source.array.subarray(0,canopy.count * 16));
        canopy.instanceMatrix.clearUpdateRanges();
        canopy.instanceMatrix.addUpdateRange(0, canopy.count * 16);
        canopy.instanceMatrix.needsUpdate = true;
      }
    }
    pass.plane.value = object.matrixWorld.elements[13] + sea;
    const alpha = gl.getClearAlpha(), reset = gl.info.autoReset;
    try {
      // Keep the two mirror draws in the frame's diagnostics. This isolated
      // scene owns no lights, shadows, actors, effects or recursive water.
      gl.info.autoReset = false;
      gl.setClearAlpha(0);
      gl.setRenderTarget(pass.target);
      gl.render(pass.scene, camera);
      projector.value.copy(candidate);
      map.value = pass.target.texture;
    } finally {
      gl.setRenderTarget(null);
      gl.setClearAlpha(alpha);
      gl.info.autoReset = reset;
    }
  };
  function dispose() {
    pass?.target.dispose();
    pass?.bank.material.dispose();
    pass?.canopy.geometry.dispose();
    pass?.canopy.dispose();
    pass = undefined;
    map.value = null;
    strength.value = 0;
  }
  return { uniforms, prepare, draw, dispose };
}

function createPass() {
  const target = new THREE.WebGLRenderTarget(192, 128, { stencilBuffer: false });
  const plane = { value: 0 };
  const scene = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    uniforms: { plane }, vertexColors: true, side: THREE.DoubleSide,
    vertexShader: `
      uniform float plane;
      varying vec4 reflectedBank;
      void main() {
        vec4 local = vec4(position,1.);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
          // Reflected groves follow the actual crown scale and yaw.
          float shoot = smoothstep(-.44,.69,position.y);
          vec3 tone = mix(vec3(.019,.049,.029),vec3(.085,.165,.052),shoot);
          tone *= 1. + .21 * clamp(instanceMatrix[0].x,-1.,1.);
        #else
          local.y -= ${GROUND_CLEARANCE};
          // Use the same surface pigments as the displayed terrain.
          float turf = smoothstep(.01,.13,color.g-color.r);
          float stone = smoothstep(.0,.08,color.b-color.r);
          vec3 tone = mix(vec3(.187,.126,.078),vec3(.092,.169,.051),turf);
          tone = mix(tone,vec3(.135,.148,.155),stone);
        #endif
        vec4 world = modelMatrix * local;
        float height = world.y - plane;
        world.y -= 2. * height;
        vec4 view = viewMatrix * world;
        float bankLight = .68 + .26 * normal.y + .14 * normal.x;
        reflectedBank = vec4(tone * bankLight * (.71 + .29*smoothstep(.0,.95,height)),height);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec4 reflectedBank;
      void main() {
        if (reflectedBank.w < 0.) discard;
        gl_FragColor = vec4(reflectedBank.rgb,1.);
      }`
  });
  const bank = new THREE.Mesh(undefined, material);
  const canopy = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.57).scale(1,1.45,1),material,128);
  bank.matrixAutoUpdate = canopy.matrixAutoUpdate = false;
  bank.frustumCulled = canopy.frustumCulled = false;
  scene.add(bank,canopy);
  return { target, scene, bank, canopy, plane, source: undefined as THREE.InstancedBufferAttribute | undefined, version: -1 };
}

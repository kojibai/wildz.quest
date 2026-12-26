import { LinearSRGBColorSpace, NoToneMapping, Object3D, type Camera, type Scene, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { prepareWildsShadowPrograms } from "./wilds-shadow-programs";
import { releaseOpeningPrograms } from "./wilds-opening-programs";
import { yieldWildzForeground } from "../../lib/performance/wildz-foreground-yield";

type PrewarmRenderer = Pick<WebGLRenderer, "extensions" | "compile" | "getRenderTarget" | "getActiveCubeFace" | "getActiveMipmapLevel" | "setRenderTarget" | "toneMapping">;

/** Submit as soon as the scene commit unwinds. Subsequent completion probes
 * yield to the browser, without an additional timer turn after each frame. */
export function scheduleFirstDrawWork(runtime: Pick<Window, "queueMicrotask" | "requestAnimationFrame" | "cancelAnimationFrame"> = window) {
  let submitted = false;
  return (task: () => void) => {
    if (!submitted) {
      submitted = true;
      let cancelled = false;
      runtime.queueMicrotask(() => { if (!cancelled) task(); });
      return () => { cancelled = true; };
    }
    const frame = runtime.requestAnimationFrame(task);
    return () => runtime.cancelAnimationFrame(frame);
  };
}

/** Prepare only the initial display programs, between paints. Poll native GPU
 * completion without reflecting uniforms or reading mutable material state.
 * The normal renderer still owns the first full draw and world readiness. */
export function prepareWildsFirstDraw(
  renderer: Pick<WebGLRenderer, "extensions" | "compile" | "getContext" | "info" | "shadowMap" | "getRenderTarget" | "setRenderTarget">,
  scene: Scene,
  camera: Camera,
  schedule: (task: () => void) => () => void,
  onPrepared: (linked: boolean) => void,
  now: () => number = () => performance.now(),
  yieldSubmission: () => Promise<void> = yieldWildzForeground
): () => void {
  let cancelled = false, finished = false;
  let cancelScheduled: (() => void) | undefined;
  let pending: WebGLProgram[] = [];
  let releaseShadows: (() => void) | undefined;
  const finish = (linked = false) => {
    if (cancelled || finished) return;
    finished = true;
    releaseOpeningPrograms(renderer);
    pending = [];
    // The first draw is queued by onPrepared. Keep these references alive
    // until the real depth materials can acquire the linked programs.
    try { onPrepared(linked); }
    finally { if (releaseShadows) queueMicrotask(releaseShadows); }
  };
  const stop = () => { cancelled = true; cancelScheduled?.(); pending = []; releaseShadows?.(); };
  try {
    if (!renderer.extensions.has("KHR_parallel_shader_compile")) { finish(); return stop; }
    const extension = renderer.extensions.get("KHR_parallel_shader_compile") as KHR_parallel_shader_compile | null;
    if (!extension) { finish(); return stop; }
    const context = renderer.getContext();
    const check = () => {
      cancelScheduled = undefined;
      if (cancelled || finished) return;
      try {
        if (context.isContextLost()) { finish(); return; }
        const live = new Set(renderer.info.programs?.map(program => program.program));
        pending = pending.filter(program => live.has(program)
          && !context.getProgramParameter(program, extension.COMPLETION_STATUS_KHR));
        if (pending.length === 0) finish(true);
        else cancelScheduled = schedule(check);
      } catch { finish(); }
    };
    const submitted = new WeakSet<Object3D>();
    const submit = () => {
      cancelScheduled = undefined;
      if (cancelled) return;
      try {
        if (context.isContextLost()) { finish(); return; }
        // Start linking in the commit microtask. Bound this first slice so
        // mounting meshes and compiling every program cannot monopolize the
        // same frame. Revisit the live scene, never detached mesh references.
        if (scene.children.length) {
          const deadline = now() + 4;
          let spent = false, more = false;
          const visible = new Object3D();
          visible.traverse = visit => scene.traverseVisible(object => {
            if (more || !object.layers.test(camera.layers) || submitted.has(object)) return;
            const drawable = object as Object3D & { material?: unknown };
            if (!drawable.material) return;
            if (spent) { more = true; return; }
            visit(object);
            submitted.add(object);
            spent = now() >= deadline;
          });
          renderer.compile(visible, camera, scene);
          if (more) {
            context.flush?.();
            // Linking can overlap the next batch. Only the GPU completion
            // probe needs a display frame. submit checks cancellation again.
            void yieldSubmission().then(submit, () => finish());
            return;
          }
        } else {
          renderer.compile(scene, camera);
        }
        releaseOpeningPrograms(renderer);
        releaseShadows = prepareWildsShadowPrograms(renderer, scene, camera);
        pending = (renderer.info.programs ?? []).map(program => program.program as WebGLProgram).filter(Boolean);
        // No draw is scheduled while the GPU is preparing. Submit now
        // instead of relying on the browser to flush on another frame.
        if (pending.length) context.flush?.();
        check();
      } catch { finish(); }
    };
    cancelScheduled = schedule(submit);
  } catch { finish(); }
  return stop;
}

/** Three r182 compile() queues getProgram/acquireProgram without reflecting
 * uniforms. With KHR_parallel_shader_compile this submits linking ahead of use;
 * compileAsync adds material polling that races with streamed material disposal.
 * Never draw, reflect uniforms, poll completion, or use an extension fallback. */
export function prewarmWildsSceneShaders(
  renderer: PrewarmRenderer,
  scene: Scene,
  camera: Camera,
  transmissionTarget: WebGLRenderTarget,
  signal: AbortSignal,
  source: Object3D = scene
): void {
  if (signal.aborted || !renderer.extensions.has("KHR_parallel_shader_compile")) return;
  renderer.compile(source, camera, scene);
  if (signal.aborted) return;

  // Three's transmission pass draws opaque materials into linear working color
  // space with tone mapping disabled. Compile that same variant without a draw.
  const target = renderer.getRenderTarget();
  const cubeFace = renderer.getActiveCubeFace();
  const mipLevel = renderer.getActiveMipmapLevel();
  const toneMapping = renderer.toneMapping;
  try {
    transmissionTarget.texture.colorSpace = LinearSRGBColorSpace;
    renderer.setRenderTarget(transmissionTarget);
    renderer.toneMapping = NoToneMapping;
    renderer.compile(source, camera, scene);
  } finally {
    renderer.toneMapping = toneMapping;
    renderer.setRenderTarget(target, cubeFace, mipLevel);
  }
}

function transmits(material?: import("three").Material) {
  return !!(material as import("three").MeshPhysicalMaterial | undefined)?.transmission;
}

// Three r182 records the active display program on the material when it
// actually draws. Never ask WebGL for link status here. Unknown layouts,
// new materials, shadow-only and transmission variants still get prepared.
function alreadyDrawn(renderer: Partial<Pick<WebGLRenderer, "properties" | "outputColorSpace">>, object: Object3D) {
  const mesh = object as import("three").InstancedMesh;
  const material = mesh.material;
  if (!material || Array.isArray(material) || !renderer.properties?.has(material)) return false;
  const state = renderer.properties.get(material) as {
    currentProgram?: unknown; __version?: number; outputColorSpace?: string;
    instancing?: boolean; instancingColor?: boolean; instancingMorph?: boolean; skinning?: boolean;
  };
  return !!state.currentProgram && state.__version === material.version
    && state.outputColorSpace === renderer.outputColorSpace
    && state.instancing === !!mesh.isInstancedMesh
    && (!mesh.isInstancedMesh || (state.instancingColor === !!mesh.instanceColor && state.instancingMorph === !!mesh.morphTexture))
    && state.skinning === !!(object as import("three").SkinnedMesh).isSkinnedMesh;
}

// compile() sets currentProgram but only a real draw writes __version.
// Keep this record local to the mounted renderer. Never mark a material
// drawn in Three or hold a streamed mesh alive for a later sweep.
export type WildsPreparedDisplay = WeakMap<Object3D, {
  program: unknown; version: number; variant: string;
}>;

function objectFlags(object: Object3D) {
  const mesh = object as import("three").InstancedMesh;
  return +!!mesh.isInstancedMesh | (+!!(object as import("three").SkinnedMesh).isSkinnedMesh << 1)
    | (+!!mesh.instanceColor << 7) | (+!!mesh.morphTexture << 8);
}

function displayVariant(mesh: import("three").Mesh, material: import("three").Material, lights: string) {
  const surface = material as import("three").MeshPhysicalMaterial;
  return `${lights}|${mesh.geometry.id}|${objectFlags(mesh)}|${material.uuid}|${material.side}|${material.transparent}|${material.alphaTest}|${surface.map?.id}|${surface.normalMap?.id}|${surface.alphaMap?.id}|${+material.depthWrite}|${+material.toneMapped}|${surface.clearcoat > 0}`;
}

/** Submit one renderable between paints, then let its asynchronous GPU work
 * complete before submitting more. Background priority alone cannot prevent a
 * whole-scene compile from starving the compositor after the HUD appears. */
export function prewarmWildsSceneShadersCooperatively(
  renderer: PrewarmRenderer & Pick<WebGLRenderer, "getContext" | "info"> & Partial<Pick<WebGLRenderer, "properties" | "outputColorSpace">>,
  scene: Scene,
  camera: Camera,
  target: WebGLRenderTarget,
  signal: AbortSignal,
  schedule: (task: () => void) => () => void,
  onComplete: () => void,
  transmission: boolean | "auto" = true,
  travel: readonly Object3D[] = [],
  prepared: WildsPreparedDisplay = new WeakMap()
): () => void {
  let cancelled = false, finished = false, index = 0;
  let cancelScheduled: (() => void) | undefined;
  let pending: WebGLProgram[] = [];
  const objects: Object3D[] = [];
  const stop = () => {
    cancelled = true; cancelScheduled?.(); cancelScheduled = undefined;
    objects.length = 0; pending = []; signal.removeEventListener("abort", stop);
  };
  const finish = () => {
    if (cancelled || finished) return;
    finished = true; objects.length = 0; pending = [];
    signal.removeEventListener("abort", stop); onComplete();
  };
  if (signal.aborted) { stop(); return stop; }
  signal.addEventListener("abort", stop, { once: true });
  try {
    if (!renderer.extensions.has("KHR_parallel_shader_compile")) { finish(); return stop; }
    const extension = renderer.extensions.get("KHR_parallel_shader_compile") as KHR_parallel_shader_compile | null;
    if (!extension) { finish(); return stop; }
    const context = renderer.getContext();
    // Check once during collection. One transmitting material makes Three
    // draw the entire opaque list in linear color, even for a tiny lens.
    let includeTransmission = transmission === true;
    scene.traverse(object => {
      if (transmission === "auto" && !includeTransmission) {
        const m = (object as import("three").Mesh).material;
        includeTransmission = Array.isArray(m) ? m.some(transmits) : transmits(m);
      }
      const renderable = object as Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
      if (renderable.isMesh || renderable.isPoints || renderable.isLine || renderable.isSprite) objects.push(object);
    });
    const lighting = `${camera.layers.mask}|${renderer.toneMapping}|${renderer.outputColorSpace}|${wildsLightingSignature(scene)}`;
    // Attach no placeholders to the playable scene. These owned scratch
    // materials outlive this batch and release with the world canvas.
    objects.unshift(...travel);
    // compile(source, camera, scene) retains the actual world's lights, fog,
    // environment, and object flags without moving or cloning scene children.
    const source = new Object3D();
    const previous = new Set<WebGLProgram>();
    const run = () => {
      cancelScheduled = undefined;
      if (cancelled || finished) return;
      try {
        if (context.isContextLost()) { finish(); return; }
        if (pending.length) {
          const live = new Set(renderer.info.programs?.map(program => program.program));
          pending = pending.filter(program => live.has(program)
            && !context.getProgramParameter(program, extension.COMPLETION_STATUS_KHR));
          if (pending.length) { cancelScheduled = schedule(run); return; }
        }
        let object: Object3D | undefined;
        while (index < objects.length) {
          const candidate = objects[index++]!;
          // Most of the scene has already rendered by this idle turn.
          // Skip redundant full light traversals and per-object frame jobs.
          const mesh = candidate as import("three").Mesh;
          const material = mesh.material;
          // A hidden object can become visible on the next step. Only
          // omit materials explicitly excluded from rendering (hit proxies).
          if (material && !Array.isArray(material) && !material.visible) continue;
          if (!includeTransmission) {
            if (alreadyDrawn(renderer, candidate)) continue;
            const prior = prepared.get(candidate);
            if (prior && material && !Array.isArray(material) && prior.version === material.version
              && renderer.properties?.has(material)
              && (renderer.properties.get(material) as { currentProgram?: unknown }).currentProgram === prior.program
              && prior.variant === displayVariant(mesh, material, lighting)) continue;
          }
          let root = candidate;
          while (root.parent) root = root.parent;
          if (root === scene || travel.includes(candidate)) { object = candidate; break; }
        }
        if (!object) { finish(); return; }
        source.traverse = visit => { visit(object!); };
        previous.clear();
        for (const entry of renderer.info.programs ?? []) previous.add(entry.program as WebGLProgram);
        if (includeTransmission) prewarmWildsSceneShaders(renderer, scene, camera, target, signal, source);
        else renderer.compile(source, camera, scene);
        if (cancelled || signal.aborted) return;
        for (const entry of renderer.info.programs ?? []) {
          const program = entry.program as WebGLProgram;
          if (program && !previous.has(program)) pending.push(program);
        }
        // Only remember hits on an existing program. New links must
        // still go through the cooperative completion probe above.
        const mesh = object as import("three").Mesh;
        const material = mesh.material;
        if (!includeTransmission && !pending.length && material && !Array.isArray(material)
          && renderer.properties?.has(material)) {
          const program = (renderer.properties.get(material) as { currentProgram?: unknown }).currentProgram;
          if (program) prepared.set(object, { program, version: material.version, variant: displayVariant(mesh, material, lighting) });
        }
        cancelScheduled = schedule(run);
      } catch { finish(); }
    };
    cancelScheduled = schedule(run);
  } catch { finish(); }
  return stop;
}

/** Changes that can introduce a new program. Excludes animated transforms,
 * colors/intensities, and uniform-only clock updates. */
export function wildsSceneShaderSignature(scene: Scene): string {
  // Two independent 32-bit streams keep the retained signature small. Visit
  // existing values directly: no per-mesh arrays, strings, or joined buffers.
  let first = 0x811c9dc5, second = 0x9e3779b9, count = 0;
  const numberBits = new DataView(new ArrayBuffer(8));
  const word = (value: number) => {
    first = Math.imul(first ^ value, 0x01000193);
    second = Math.imul(second ^ value, 0x85ebca6b);
    second = (second << 13) | (second >>> 19);
  };
  const text = (value: string) => {
    word(value.length);
    for (let index = 0; index < value.length; index++) word(value.charCodeAt(index));
  };
  const materialEntry = (material: import("three").Material, objectFlags: number) => {
    if (!material.visible) return;
    const surface = material as import("three").MeshPhysicalMaterial;
    count++;
    word(1);
    text(material.uuid);
    text(material.type);
    word(material.side);
    word(objectFlags | (+material.transparent << 2) | (+material.depthWrite << 3)
      | (+material.toneMapped << 4) | (+!!surface.transmission << 5) | (+!!surface.clearcoat << 6));
    numberBits.setFloat64(0, material.alphaTest);
    word(numberBits.getUint32(0));
    word(numberBits.getUint32(4));
    // Material version is deliberately excluded: compile() itself changes it
    // for double-sided transparent passes. Texture IDs catch late maps.
    word(surface.map?.id ?? -1);
    word(surface.normalMap?.id ?? -1);
    word(surface.alphaMap?.id ?? -1);
  };
  scene.traverse(object => {
    const mesh = object as typeof object & {
      material?: import("three").Material | import("three").Material[];
    };
    if (!mesh.material) return;
    const flags = objectFlags(mesh);
    if (Array.isArray(mesh.material)) {
      for (const material of mesh.material) materialEntry(material, flags);
    } else materialEntry(mesh.material, flags);
  });
  return `${first >>> 0}:${second >>> 0}:${count}|${wildsLightingSignature(scene)}`;
}

function wildsLightingSignature(scene: Scene) {
  let key = `${scene.environment?.id}|${scene.fog?.constructor.name}`;
  scene.traverseVisible(object => {
    const light = object as import("three").Light;
    if (light.isLight) key += `|${light.type}:${+light.castShadow}:${light.layers.mask}`;
  });
  return key;
}

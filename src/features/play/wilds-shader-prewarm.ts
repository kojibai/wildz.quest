import { primeWildsMesh } from "./wilds-prime-mesh";
import { observeWildsFirstFrame } from "./wilds-first-frame";
import { LinearSRGBColorSpace, NoToneMapping, Object3D, type Camera, type Scene, type Texture, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { prepareWildsShadowPrograms } from "./wilds-shadow-programs";
import { releaseOpeningPrograms } from "./wilds-opening-programs";
import { yieldWildzForeground } from "../../lib/performance/wildz-foreground-yield";

type PrewarmRenderer = Pick<WebGLRenderer, "extensions" | "compile" | "getRenderTarget" | "getActiveCubeFace" | "getActiveMipmapLevel" | "setRenderTarget" | "toneMapping">;

// A transparent pick target can be raycastable with a hidden material.
// Three.compile bypasses the normal draw-time material visibility test.
function hasVisibleMaterial(object: Object3D) {
  const material = (object as import("three").Mesh).material;
  return Array.isArray(material) ? material.some(m => m.visible) : material?.visible;
}

// Three has rebuilt its caches by the time our context-restored listener
// runs. Submit the live display and shadow programs together before the
// renderer starts reflecting them one by one. Never wait for link status,
// draw a hidden frame, or hold up the normal loop on a recovery flag.
export function prewarmRestoredWildsScene(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
  if (!renderer.extensions.has("KHR_parallel_shader_compile") || renderer.getRenderTarget()) return;
  const context = renderer.getContext();
  if (context.isContextLost()) return;
  const visible = new Object3D();
  visible.traverse = visit => scene.traverseVisible(object => {
    if (!object.layers.test(camera.layers)) return;
    if (hasVisibleMaterial(object)) visit(object);
  });
  let release: (() => void) | undefined;
  try {
    // Three caches this per context. Looking up the filter extension for
    // the first shadow target after queuing links can serialize the whole
    // queue on Chrome, blocking visibility and input events in the meantime.
    renderer.capabilities.getMaxAnisotropy();
    renderer.compile(visible, camera, scene);
    if (context.isContextLost()) return;
    release = prepareWildsShadowPrograms(renderer, scene, camera);
    context.flush();
  } catch {
    // Prewarming is optional. Three can still acquire programs on demand.
    release?.();
    return;
  }
  if (!release) return;
  // Keep the depth programs alive until the real casters have drawn.
  // A second loss or unmount can cancel this before the tab is shown.
  const cancel = observeWildsFirstFrame(scene, release);
  return () => { cancel(); release(); };
}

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

type ProgramEntry = NonNullable<WebGLRenderer["info"]["programs"]>[number];
type PendingLink = { owner: ProgramEntry; handle: WebGLProgram };

// A native handle alone is not a lease. Recheck both the Three wrapper and
// its handle before every probe, including after context restoration. Stop
// at a pending pair instead of polling every unfinished link on every paint.
function pollLinks(renderer: Pick<WebGLRenderer, "info">, context: WebGLRenderingContext,
  status: number, pending: PendingLink[]) {
  const live = renderer.info.programs;
  let waiting = 0;
  for (let i = pending.length - 1; i >= 0; --i) {
    const { owner, handle } = pending[i]!;
    if (live?.includes(owner) && owner.program === handle && owner.usedTimes !== 0) {
      const ready = context.getProgramParameter(handle, status);
      // Invalidated queries can return null without throwing. Do not
      // resubmit them indefinitely or signal a successful link.
      if (ready == null) return false;
      if (!ready) {
        if (++waiting === 2) break;
        continue;
      }
    }
    pending[i] = pending[pending.length - 1]!;
    pending.pop();
  }
  return true;
}

// Three lazily builds the program's uniform/attribute location tables on
// its first use. The completion probe works backwards from the newest link.
// Use idle time in the opposite order, only for older, completed programs.
// Never wait on a location or read a material’s values.
export function openingLocationWarmup(renderer: Pick<WebGLRenderer, "info">, context: WebGLRenderingContext,
  status: number, now: () => number) {
  const generation = renderer.info.programs;
  let cursor = 0;
  return () => {
    if (!generation || cursor >= generation.length) return false;
    let primed = false;
    const until = now() + 2;
    while (cursor < generation.length && generation === renderer.info.programs && !context.isContextLost()) {
      const owner = generation[cursor]!;
      const handle = owner.program as WebGLProgram | undefined;
      if (handle && owner.usedTimes > 0 && typeof owner.getUniforms === "function") {
        if (context.getProgramParameter(handle, status) !== true) break;
        if (context.isContextLost() || generation !== renderer.info.programs) return;
        if (generation[cursor] === owner && owner.program === handle && owner.usedTimes > 0) {
          owner.getUniforms();
          primed = true;
        }
      }
      cursor++;
      if (now() >= until) break;
    }
    return primed;
  };
}

/** Prepare only the initial display programs, between paints. Poll native GPU
 * completion without reading pending programs or mutable material state.
 * The normal renderer still owns the first full draw and world readiness. */
export function prepareWildsFirstDraw(
  renderer: Pick<WebGLRenderer, "extensions" | "compile" | "getContext" | "info" | "shadowMap" | "getRenderTarget" | "setRenderTarget"> & Partial<Pick<WebGLRenderer, "initTexture">>,
  scene: Scene,
  camera: Camera,
  schedule: (task: () => void) => () => void,
  onPrepared: (linked: boolean) => void,
  now: () => number = () => performance.now(),
  yieldSubmission: () => Promise<void> = yieldWildzForeground,
  surface: "foreground" | "atlas" = "foreground"
): () => void {
  let cancelled = false, finished = false;
  let cancelScheduled: (() => void) | undefined;
  let pending: PendingLink[] = [];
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
    const generation = renderer.info.programs;
    // Some drivers keep returning pending even after the shader is usable.
    // Bound only the optional probe, starting after the final submission.
    // The normal renderer must still draw before revealing any controls.
    let pollDeadline = Infinity;
    // While shader links are outstanding, move small, already-generated
    // maps off the first draw. Revisit live meshes after each paint so a
    // removed object cannot upload a stale map. Never wait on texture work.
    const warmed = new WeakMap<Texture, number>();
    let canUpload = !!renderer.initTexture;
    const upload = () => {
      const deadline = now() + 2;
      let more = false;
      scene.traverseVisible(object => {
        if (more || !object.layers.test(camera.layers)) return;
        const material = (object as import("three").Mesh).material;
        if (!material || Array.isArray(material) || !material.visible || !("map" in material)) return;
        const map = material.map as import("three").DataTexture | null;
        if (!map?.version || warmed.get(map) === map.version) return;
        if (map.isDataTexture) {
          if (!map.image?.data || map.image.data.byteLength > 256 * 1024) return;
        } else {
          const image = (map as Texture).image;
          if (typeof HTMLImageElement === "undefined" || !(image instanceof HTMLImageElement) ||
              !image.complete || !image.naturalWidth || !image.naturalHeight ||
              image.naturalWidth > 512 || image.naturalHeight > 512) return;
        }
        const version = map.version;
        renderer.initTexture!(map);
        warmed.set(map, version);
        more = now() >= deadline;
      });
      canUpload = more;
    };
    let reflected = false;
    let warmLocations: ReturnType<typeof openingLocationWarmup> | undefined = openingLocationWarmup(renderer, context, extension.COMPLETION_STATUS_KHR, now);
    const primeLinkedLocations = () => {
      if (cancelled || finished || context.isContextLost() || renderer.info.programs !== generation) return;
      try { if (warmLocations?.()) reflected = true; } catch { warmLocations = undefined; }
      if (canUpload && !cancelled && !finished && renderer.info.programs === generation && !context.isContextLost()) {
        try { upload(); } catch { canUpload = false; }
      }
    };
    let subsequent = false;
    const check = () => {
      cancelScheduled = undefined;
      if (cancelled || finished) return;
      try {
        if (context.isContextLost() || renderer.info.programs !== generation) { finish(); return; }
        if (!pollLinks(renderer, context, extension.COMPLETION_STATUS_KHR, pending)) { finish(); return; }
        if (pending.length === 0) {
          // A cold program set can finish linking on a late animation
          // frame. Finish its bounded cache slice here, then let input
          // and paint run before the full draw. No extra RAF or timer.
          if (!subsequent || !generation?.some(owner => owner.usedTimes > 0 && typeof owner.getUniforms === "function")) {
            finish(true);
            return;
          }
          primeLinkedLocations();
          if (!reflected) { finish(true); return; }
          void yieldSubmission().then(() => {
            if (cancelled || finished) return;
            finish(!context.isContextLost() && renderer.info.programs === generation);
          }).catch(() => finish());
        } else if (now() >= pollDeadline) finish();
        else {
          // Never wait for optional work. A fast link may complete and
          // trigger the real draw before this continuation gets a turn.
          // With depth and display links queued together, even an older
          // completed program's getUniforms() can synchronize the driver
          // behind the pending batch. Use the existing completion slice
          // above for that scene. The atlas also shares the GPU with the
          // running world. Reading ACTIVE_UNIFORMS for an early link can
          // block that world behind the rest of the atlas command queue.
          if (!releaseShadows && surface !== "atlas") {
            if (subsequent) primeLinkedLocations();
            else void yieldSubmission().then(primeLinkedLocations).catch(() => {});
          }
          subsequent = true;
          cancelScheduled = schedule(check);
        }
      } catch { finish(); }
    };
    const submitted = new WeakSet<Object3D>();
    let shadowPassSubmitted = false;
    const submit = () => {
      cancelScheduled = undefined;
      if (cancelled) return;
      try {
        if (context.isContextLost() || renderer.info.programs !== generation) { finish(); return; }
        // Depth programs are independent of the display materials. Queue
        // them before the sliced traversal so they can link during those
        // yields. Hold their references through the first real shadow pass.
        if (!shadowPassSubmitted) {
          shadowPassSubmitted = true;
          releaseShadows = prepareWildsShadowPrograms(renderer, scene, camera);
          if (releaseShadows) context.flush?.();
        }
        // Start linking in the commit microtask. Bound this first slice so
        // mounting meshes and compiling every program cannot monopolize the
        // same frame. Revisit the live scene, never detached mesh references.
        if (scene.children.length) {
          const deadline = now() + 4;
          let spent = false, more = false;
          const visible = new Object3D();
          visible.traverse = visit => scene.traverseVisible(object => {
            if (more || !object.layers.test(camera.layers) || submitted.has(object)) return;
            if (!hasVisibleMaterial(object)) return;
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
        for (const owner of renderer.info.programs ?? []) {
          if (owner.program) pending.push({ owner, handle: owner.program as WebGLProgram });
        }
        // No draw is scheduled while the GPU is preparing. Submit now
        // instead of relying on the browser to flush on another frame.
        if (pending.length) {
          context.flush?.();
          pollDeadline = now() + 2000;
        }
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

// A link alone leaves attribute discovery and Metal's indexed pipeline
// creation until first sight. Let the GPU clip one real static landmark
// for a single paint. Never change visibility, transforms or picking.
function firstUseKind(mesh: Object3D) {
  if (mesh.name === "visiting-wildlife" || mesh.name === "wilds-contact-particles") return "locations";
  // Drei Sparkles are Points, including the off-camera clue emitters.
  // Warm their linked program without exposing a clue or drawing a particle.
  const points = mesh as import("three").Points;
  if (points.isPoints && points.geometry.hasAttribute("noise")
    && points.geometry.hasAttribute("speed") && points.geometry.hasAttribute("opacity")) return "locations";
  if (mesh.parent?.name === "root-arch" || mesh.parent?.name === "spring-landmark"
    || mesh.name.startsWith("waterfall-water:")) return "landmark";
}

function eligibleProgram(
  renderer: Pick<WebGLRenderer, "info"> & Partial<Pick<WebGLRenderer, "properties" | "outputColorSpace">>,
  mesh: import("three").Mesh, scene: Scene, camera: Camera, kind: ReturnType<typeof firstUseKind>
) {
  const material = mesh.material;
  if (!kind || !mesh.layers.test(camera.layers) || Array.isArray(material) || !material.visible
    || !renderer.properties?.has(material) || alreadyDrawn(renderer, mesh)) return;
  if (kind === "landmark" && !mesh.frustumCulled) return;
  let node: Object3D = mesh;
  while (node.parent) {
    if (kind === "landmark" && !node.visible) return;
    node = node.parent;
  }
  if (node !== scene || !scene.visible) return;
  const { currentProgram } = renderer.properties.get(material) as { currentProgram?: ProgramEntry };
  if (currentProgram?.program && currentProgram.usedTimes > 0
    && renderer.info.programs?.includes(currentProgram)) return currentProgram;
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
  prepared: WildsPreparedDisplay = new WeakMap(),
  primed = new WeakSet<ProgramEntry>()
): () => void {
  let cancelled = false, finished = false, index = 0;
  let cancelScheduled: (() => void) | undefined;
  let pending: PendingLink[] = [];
  const objects: Object3D[] = [];
  let firstUse: Object3D | undefined;
  let cancelDraw: (() => void) | undefined;
  const restore = () => {
    cancelDraw?.();
    cancelDraw = firstUse = undefined;
  };
  const stop = () => {
    cancelled = true; cancelScheduled?.(); cancelScheduled = undefined;
    restore(); objects.length = 0; pending = []; signal.removeEventListener("abort", stop);
  };
  const finish = () => {
    if (cancelled || finished) return;
    restore(); finished = true; objects.length = 0; pending = [];
    signal.removeEventListener("abort", stop); onComplete();
  };
  if (signal.aborted) { stop(); return stop; }
  signal.addEventListener("abort", stop, { once: true });
  try {
    if (!renderer.extensions.has("KHR_parallel_shader_compile")) { finish(); return stop; }
    const extension = renderer.extensions.get("KHR_parallel_shader_compile") as KHR_parallel_shader_compile | null;
    if (!extension) { finish(); return stop; }
    const context = renderer.getContext();
    const generation = renderer.info.programs;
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
        if (context.isContextLost() || renderer.info.programs !== generation) { finish(); return; }
        if (pending.length) {
          if (!pollLinks(renderer, context, extension.COMPLETION_STATUS_KHR, pending)) { finish(); return; }
          if (pending.length) { cancelScheduled = schedule(run); return; }
        }
        if (cancelDraw) restore();
        if (firstUse) {
          const mesh = firstUse as import("three").Mesh;
          firstUse = undefined;
          const kind = firstUseKind(mesh);
          const owner = eligibleProgram(renderer, mesh, scene, camera, kind);
          if (owner && !primed.has(owner)
            && context.getProgramParameter(owner.program as WebGLProgram, extension.COMPLETION_STATUS_KHR) === true) {
            if (kind === "locations") {
              // Cache locations without ever drawing an inactive pool.
              owner.getUniforms();
              primed.add(owner);
            } else {
              cancelDraw = primeWildsMesh(mesh, () => primed.add(owner));
            }
            cancelScheduled = schedule(run);
            return;
          }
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
          if (program && !previous.has(program)) pending.push({ owner: entry, handle: program });
        }
        if (!includeTransmission && firstUseKind(object)) firstUse = object;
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

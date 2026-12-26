import type { Mesh } from "three";

/** Let the GPU clip one real submission, then restore Three's CPU culling.
 * Always return a cleanup in case the view is suspended before drawing. */
export function primeWildsMesh(mesh: Mesh, done: () => void) {
  const previous = mesh.onAfterRender;
  const culled = mesh.frustumCulled;
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    mesh.frustumCulled = culled;
    if (mesh.onAfterRender === submitted) mesh.onAfterRender = previous;
  };
  const submitted: Mesh["onAfterRender"] = (...args) => {
    restore();
    done();
    previous.apply(mesh, args);
  };
  mesh.frustumCulled = false;
  mesh.onAfterRender = submitted;
  return restore;
}

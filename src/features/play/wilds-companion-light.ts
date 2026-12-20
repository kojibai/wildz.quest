import type { Object3D, PointLight } from "three";

// Keep one light on the scene. Match the old child transform, including
// flight and scale, and never illuminate the field from a hidden companion.
export function followCompanionLight(light: PointLight, companion: Object3D | null, intensity: number) {
  if (intensity && companion) {
    let node: Object3D | null = companion;
    while (node?.visible) node = node.parent;
    if (!node) {
      companion.localToWorld(light.position.set(0, .75, 0));
      light.intensity = intensity;
      return;
    }
  }
  light.intensity = 0;
}

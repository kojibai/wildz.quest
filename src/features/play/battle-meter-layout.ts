import { Vector3, type Camera, type Object3D } from "three";

type Side = "player" | "wild";
type Screen = { width: number; height: number };

// Both labels use the same pair of projected anchors. Keep their order through
// close contact so a small recoil cannot swap the labels back and forth.
export function createBattleMeterLayout() {
  const anchors: Partial<Record<Side, Object3D>> = {};
  const point = new Vector3();
  let playerLeft = true;
  function position(side: Side) {
    return (anchor: Object3D, camera: Camera, {width, height}: Screen) => {
      anchors[side] = anchor;
      const other = anchors[side === "wild" ? "player" : "wild"];
      const half = Math.min(78, Math.max(59, width * .09));
      const margin = half + 10;
      const clamp = (x: number) => Math.min(width - margin, Math.max(margin, x));
      point.setFromMatrixPosition(anchor.matrixWorld).project(camera);
      const x = clamp((1 + point.x) * width / 2);
      const compact = height <= 520 && width > height;
      const y = Math.max(compact ? 88 : 145, Math.min(height * (compact ? .49 : .54), (1 - point.y) * height / 2));
      if (!other) return [x, y];
      other.updateWorldMatrix(true, false);
      point.setFromMatrixPosition(other.matrixWorld).project(camera);
      const peer = clamp((1 + point.x) * width / 2);
      const dx = side === "player" ? peer - x : x - peer;
      const gap = half + 5;
      if (Math.abs(dx) > gap) playerLeft = dx > 0;
      if (Math.abs(dx) >= 2 * gap) return [x, y];
      const center = Math.max(margin + gap, Math.min(width - margin - gap, (x + peer) / 2));
      return [center + ((side === "player") === playerLeft ? -gap : gap), y];
    };
  }
  return {player: position("player"), wild: position("wild")};
}

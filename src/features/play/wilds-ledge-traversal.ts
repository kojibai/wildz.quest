/** A lip with a landing on the same physical geometry. Heading faces its front. */
export type WildsClimbLedge = Readonly<{
  id: string; spaceId: string; x: number; y: number; z: number; heading: number; halfWidth: number;
  /** Short obstructions let a running jump continue as a vault. */
  vault?: boolean;
  /** The dry landing beyond an obstruction, measured from its front lip. */
  vaultOver?: Readonly<{ inset: number; landingY: number }>;
}>;

type Point = Readonly<{ x: number; y: number; z: number }>;
type Horizontal = Readonly<{ x: number; z: number }>;

export type WildsLedgeTraversal = {
  edge: WildsClimbLedge;
  source: Horizontal;
  x: number; y: number; z: number; heading: number;
  approachHeading: number;
  actorX: number; actorZ: number; worldY: number;
  along: number;
  targetAlong: number;
  initialAlong: number;
  phase: 'hang' | 'mantle';
  progress: number;
  elapsed: number;
  contact: Point;
  landing: Point;
  shimmy: number;
  pending: boolean;
  vineAssist?: boolean;
};

export const WILDS_LEDGE_HANG_HEIGHT = 1.43;
export const WILDS_LEDGE_STAND_OFF = .40;
const MAX_CATCH_DISTANCE = .91;
const WRIST_EDGE_MARGIN = .24;
const TOP_INSET = .80;

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const shimmyLimit = (edge: WildsClimbLedge) => edge.vaultOver ? 0 : edge.halfWidth - WRIST_EDGE_MARGIN;
const q = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
const ease = (n: number) => { const t = clamp(n, 0, 1); return t * t * (3 - 2 * t); };

/** Along-lip coordinate and signed distance out from the rock face. */
export function wildsLedgeCoordinates(edge: WildsClimbLedge, point: Horizontal) {
  const sin = Math.sin(edge.heading), cos = Math.cos(edge.heading);
  const dx = point.x - edge.x, dz = point.z - edge.z;
  return { along: dx * cos - dz * sin, out: dx * sin + dz * cos };
}

export function wildsLedgeLanding(edge: WildsClimbLedge, along: number): Point {
  const sin = Math.sin(edge.heading), cos = Math.cos(edge.heading);
  const inset = edge.vaultOver?.inset ?? TOP_INSET;
  return { x: q(edge.x + cos * along - sin * inset), y: edge.vaultOver?.landingY ?? edge.y, z: q(edge.z - sin * along - cos * inset) };
}

export function canFinishWildsLedgeFrom(edge: WildsClimbLedge, origin: Horizontal, along: number) {
  const coordinates = wildsLedgeCoordinates(edge, origin);
  return Number.isFinite(along) && Math.abs(along) <= shimmyLimit(edge) + .000001
    && coordinates.out >= .22 && coordinates.out <= MAX_CATCH_DISTANCE + .000001
    && Math.abs(coordinates.along) <= edge.halfWidth + .20;
}

export function findWildsJumpLedge(
  ledges: readonly WildsClimbLedge[], spaceId: string, feet: Point, heading: number
) {
  let best: { edge: WildsClimbLedge; along: number } | null = null;
  let nearest = Infinity;
  for (const edge of ledges) {
    if (spaceId !== edge.spaceId || Math.cos(edge.heading - heading) < .44 || edge.halfWidth < .45) continue;
    const height = edge.y - feet.y;
    if (height > 1.73 || height < (edge.vault ? -.12 : 1.10)) continue;
    const coordinates = wildsLedgeCoordinates(edge, feet);
    const limit = shimmyLimit(edge);
    const along = clamp(coordinates.along, -limit, limit);
    if (!canFinishWildsLedgeFrom(edge, feet, along)) continue;
    const reach = Math.hypot(coordinates.out, coordinates.along - along);
    if (reach > MAX_CATCH_DISTANCE) continue;
    const cost = reach + .28 * Math.abs(height - WILDS_LEDGE_HANG_HEIGHT);
    if (cost < nearest) { best = { edge, along }; nearest = cost; }
  }
  return best;
}

export function startWildsLedgeTraversal(edge: WildsClimbLedge, along: number, feet: Point, approachHeading = edge.heading): WildsLedgeTraversal {
  const grip: WildsLedgeTraversal = {
    edge, source: { x: feet.x, z: feet.z }, x: edge.x, y: edge.y, z: edge.z, heading: edge.heading, approachHeading,
    actorX: feet.x, actorZ: feet.z, worldY: feet.y, along, targetAlong: along, initialAlong: along,
    phase: edge.vault ? 'mantle' : 'hang', progress: 0, elapsed: 0, contact: feet,
    landing: wildsLedgeLanding(edge, along), shimmy: 0, pending: false
  };
  writeWildsLedgePose(grip, 0);
  return grip;
}

export function beginWildsMantle(grip: WildsLedgeTraversal, vineAssist = false) {
  if (grip.phase === 'mantle') return;
  grip.vineAssist = vineAssist;
  grip.contact = { x: grip.actorX, y: grip.worldY, z: grip.actorZ };
  grip.landing = wildsLedgeLanding(grip.edge, grip.along);
  grip.phase = 'mantle'; grip.elapsed = 0; grip.progress = 0;
}

export function steerWildsLedge(grip: WildsLedgeTraversal, dx: number, dz: number) {
  if (grip.phase !== 'hang') return 'hold';
  const dxFacing = -Math.sin(grip.heading), dzFacing = -Math.cos(grip.heading);
  const toward = dx * dxFacing + dz * dzFacing;
  const right = dx * -dzFacing + dz * dxFacing;
  if (grip.elapsed >= .19 && Math.abs(toward) > Math.max(.56, Math.abs(right) * 1.1)) return toward > 0 ? 'mantle' : 'drop';
  if (Math.abs(right) > .2) {
    const limit = shimmyLimit(grip.edge);
    grip.targetAlong = clamp(grip.targetAlong + right * .043, -limit, limit);
  }
  return 'hold';
}

/** The arms take the load first; hips follow across the lip after it clears the knee. */
export function writeWildsLedgePose(grip: WildsLedgeTraversal, deltaSeconds: number) {
  const dt = Math.max(0, Math.min(.10, deltaSeconds));
  grip.elapsed += dt;
  if (grip.phase === 'hang') grip.along += (grip.targetAlong - grip.along) * (1 - Math.exp(-16 * dt));
  const { edge, along } = grip;
  const sin = Math.sin(edge.heading), cos = Math.cos(edge.heading);
  grip.x = edge.x + cos * along; grip.z = edge.z - sin * along;
  grip.shimmy = along - grip.initialAlong;
  if (grip.phase === 'hang') {
    const settle = ease(grip.elapsed / .115);
    grip.actorX = grip.contact.x * (1 - settle) + (grip.x + sin * WILDS_LEDGE_STAND_OFF) * settle;
    grip.actorZ = grip.contact.z * (1 - settle) + (grip.z + cos * WILDS_LEDGE_STAND_OFF) * settle;
    grip.worldY = grip.contact.y * (1 - settle) + (edge.y - WILDS_LEDGE_HANG_HEIGHT) * settle;
    return false;
  }

  const progress = grip.progress = Math.min(1, grip.elapsed / (edge.vault ? .47 : grip.vineAssist ? .55 : .76));
  const stepStart = edge.vaultOver ? .30 : edge.vault ? .08 : .44;
  const stepEnd = edge.vaultOver ? .86 : edge.vault ? .90 : .95;
  const raiseEnd = edge.vaultOver ? .33 : edge.vault ? .46 : .59;
  const lowerStart = edge.vaultOver ? .86 : .78;
  const step = ease((progress - stepStart) / (stepEnd - stepStart));
  const raise = ease(progress / raiseEnd);
  const lower = ease((progress - lowerStart) / (1 - lowerStart));
  const landing = grip.landing;
  grip.actorX = grip.contact.x * (1 - step) + landing.x * step;
  grip.actorZ = grip.contact.z * (1 - step) + landing.z * step;
  grip.worldY = grip.contact.y * (1 - raise) + (edge.y + .13) * raise + (landing.y - edge.y - .13) * lower;
  return progress === 1;
}

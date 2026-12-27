export type WorldCompassLandmark = {
  id: string;
  name: string;
  position: { x: number; z: number };
};

export type WorldCompassTick = {
  degrees: number;
  slot: number;
  label: string;
  offsetDegrees: number;
};

const CARDINALS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
const VISIBLE_ARC_DEGREES = 60;
const TICK_DEGREES = 15;
const normalizeDegrees = (degrees: number) => ((degrees % 360) + 360) % 360;

export function headingRadiansToDegrees(heading: number) {
  return Math.round(normalizeDegrees(heading * 180 / Math.PI) * 10) / 10;
}

export function shortestHeadingDelta(targetDegrees: number, originDegrees: number) {
  const delta = normalizeDegrees(targetDegrees) - normalizeDegrees(originDegrees);
  return delta > 180 ? delta - 360 : delta < -180 ? delta + 360 : delta;
}

// Leave the graduations in place between tick crossings. One compositor
// transform carries both the scale and the landmarks around the dial.
export function compassTrackMotion(degrees: number) {
  const anchor = TICK_DEGREES * Math.round(degrees / TICK_DEGREES);
  return { anchor, percent: (anchor - degrees) * 50 / VISIBLE_ARC_DEGREES };
}

export function cardinalForDegrees(degrees: number) {
  return CARDINALS[Math.round(normalizeDegrees(degrees) / 45) % CARDINALS.length];
}

function bearingTo(position: { x: number; z: number }, landmark: WorldCompassLandmark) {
  return normalizeDegrees(Math.atan2(landmark.position.x - position.x, -(landmark.position.z - position.z)) * 180 / Math.PI);
}

// Extend the fixed scale past north on both sides so turning never needs
// new tick labels or different font metrics under a stationary pointer.
export const compassScale = Array.from({ length: (360 + 2 * VISIBLE_ARC_DEGREES) / TICK_DEGREES + 1 }, (_, i) => {
  const slot = i * TICK_DEGREES - VISIBLE_ARC_DEGREES;
  const degrees = normalizeDegrees(slot);
  return { slot, degrees, label: degrees % 45 === 0 ? cardinalForDegrees(degrees) : `${degrees}°` };
});

export function projectWorldHeadingCompass({ heading, x, z, landmarks }: {
  heading: number;
  x: number;
  z: number;
  landmarks: readonly WorldCompassLandmark[];
}, includeTicks = true) {
  const degrees = headingRadiansToDegrees(heading);
  const track = compassTrackMotion(degrees);
  const ticks: WorldCompassTick[] = [];
  // Stable left-to-right slots survive a turn through north or a reversal.
  if (includeTicks) for (let slot = -VISIBLE_ARC_DEGREES; slot <= VISIBLE_ARC_DEGREES; slot += TICK_DEGREES) {
    const offsetDegrees = track.anchor + slot - degrees;
    if (Math.abs(offsetDegrees) <= VISIBLE_ARC_DEGREES) {
      const tick = normalizeDegrees(track.anchor + slot);
      ticks.push({
        degrees: tick,
        slot,
        label: tick % 45 === 0 ? cardinalForDegrees(tick) : `${tick}°`,
        offsetDegrees
      });
    }
  }

  const position = { x, z };
  const projectedLandmarks = landmarks.map((landmark) => {
    const bearing = bearingTo(position, landmark);
    return {
      id: landmark.id,
      name: landmark.name,
      bearing,
      distance: Math.hypot(landmark.position.x - x, landmark.position.z - z),
      offsetDegrees: shortestHeadingDelta(bearing, degrees)
    };
  }).filter((landmark) => Math.abs(landmark.offsetDegrees) <= VISIBLE_ARC_DEGREES)
    .sort((left, right) => left.distance - right.distance)
    .slice(0, 3);

  return { degrees, cardinal: cardinalForDegrees(degrees), track, ticks, landmarks: projectedLandmarks };
}

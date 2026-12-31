// The pad and keyboard use the same 60 Hz simulation as contact. Positive
// screen Z points down. Only a fresh, deliberate change of direction counts.
type Direction = "up" | "back" | "left" | "right";
export type Footwork = Readonly<{ held: Direction | null; direction: Direction; tick: number }>;

export function stepFootwork(previous: Footwork | undefined, x: number, z: number, tick: number): Footwork | undefined {
  const horizontal = Math.abs(x), vertical = Math.abs(z);
  const held = Math.max(horizontal, vertical) < (previous?.held ? .36 : .62) ? null
    : vertical >= horizontal ? z < 0 ? "up" : "back" : x < 0 ? "left" : "right";
  if (held === (previous?.held ?? null)) return previous;
  // Track switches during recovery too, so holding the new direction cannot
  // silently trigger another step when recovery ends.
  if (held && (!previous || tick - previous.tick >= 15)) return { held, direction: held, tick };
  return previous && { ...previous, held };
}

export function driveStrike(step: Footwork | undefined, start: number, impact: number) {
  return step?.direction === "up" && step.tick <= impact &&
    (Math.abs(start - step.tick) <= 5 || impact - step.tick <= 5);
}
export function softenHit(step: Footwork | undefined, tick: number) {
  if (!step || tick < step.tick || tick - step.tick > 5 || step.direction === "up") return 1;
  return step.direction === "back" ? .7 : .78;
}

// The first six frames carry the weight. Ease back to the existing pose.
export function stepWeight(step: Footwork | undefined, tick: number) {
  const age = step ? tick - step.tick : -1;
  return age >= 0 && age < 12 ? Math.sin(Math.PI * (age + 1) / 13) : 0;
}

// Express the existing attack window as a fraction of start → impact.
// A cross rotates out of the previous hit, with less time spent resetting.
export function strikeLoadFraction(windup: number, heavy: boolean, cross: boolean) {
  return heavy ? (cross ? .23 : .32) + windup * .6 : .14 + windup * .5;
}

// Ease into compression and release without snapping the torso at either end.
export function strikeCompression(phase: number, load: number) {
  if (phase <= 0 || phase >= load) return 0;
  const t = phase / load;
  const pulse = 4 * t * (1 - t);
  return pulse * pulse;
}

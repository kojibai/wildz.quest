// One feathered strip at each wingtip. The transparent edges and ends
// dissolve into the sky without textures, emitters or a growing trail.
const steps = 18;
export function createFlightWake() {
  const positions = new Float32Array(2 * (steps + 1) * 3 * 3);
  const colors = new Float32Array(2 * (steps + 1) * 3 * 4);
  const indices = new Uint16Array(2 * steps * 12);
  let index = 0;
  for (let wing = 0; wing < 2; wing++) {
    for (let i = 0; i <= steps; i++) {
      const row = (wing * (steps + 1) + i) * 3;
      const t = i / steps;
      for (let j = 0; j < 3; j++) {
        const v = row + j;
        colors.set([.77, .93, 1, j === 1 ? Math.min(1, t * 6) * (1 - t) ** 1.5 : 0], v * 4);
        if (j < 2 && i < steps) {
          indices.set([v, v + 1, v + 3, v + 3, v + 1, v + 4], index);
          index += 6;
        }
      }
    }
  }
  return { positions, colors, indices };
}

// Distance advects the curl. No frame timer, so a hover never emits wind.
export function writeFlightWake(out: Float32Array, speed: number, distance: number, glide: boolean) {
  const flow = Math.min(1, (speed - .4) / 7);
  if (!(flow > 0)) return 0;
  const length = .6 + 2.8 * flow;
  let offset = 0;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const phase = (distance - length * t) * 2.4 + side * .23;
      const curl = Math.sin(phase);
      const x = side * (.58 + t * (.27 + .075 * Math.cos(phase)));
      const y = .62 - t * t * .26 + curl * (glide ? .035 : .085) * (.5 + t);
      const width = (.015 + t * .06) * flow;
      for (let edge = -1; edge <= 1; edge++) {
        out[offset++] = x + edge * width;
        out[offset++] = y + edge * width * side * (.55 + curl * .35);
        out[offset++] = -.09 - length * t;
      }
    }
  }
  return flow * (glide ? .19 : .27);
}

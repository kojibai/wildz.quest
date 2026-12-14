export function seededNoise(seed: number) {
  let state = seed || 0x6d2b79f5;
  return () => {
    state = Math.imul(state ^ state >>> 15, state | 1);
    state ^= state + Math.imul(state ^ state >>> 7, state | 61);
    return (((state ^ state >>> 14) >>> 0) / 0xffffffff) * 2 - 1;
  };
}

export function resonator(frequency: number, sampleRate: number, q: number) {
  const omega = 2 * Math.PI * Math.min(frequency, sampleRate * .45) / sampleRate;
  const alpha = Math.sin(omega) / (2 * q);
  const a0 = 1 + alpha;
  return { b0: alpha / a0, b2: -alpha / a0, a1: -2 * Math.cos(omega) / a0, a2: (1 - alpha) / a0, x1: 0, x2: 0, y1: 0, y2: 0 };
}

export function filterSample(filter: ReturnType<typeof resonator>, input: number) {
  const output = filter.b0 * input + filter.b2 * filter.x2 - filter.a1 * filter.y1 - filter.a2 * filter.y2;
  filter.x2 = filter.x1;
  filter.x1 = input;
  filter.y2 = filter.y1;
  filter.y1 = output;
  return output;
}

// A single unvoiced /ʃ/. Shape air through two broad resonances, with
// a quick intake and a longer taper. Never send initials to the tokenizer.
export function hushAudio(seed:number, length = 12000) {
  const sampleRate = 24000;
  const samples = new Float32Array(length);
  const noise = seededNoise(seed);
  const scale = .93 + (seed >>> 0) % 15 / 100;
  const low = resonator(2450 * scale, sampleRate, 2.1);
  const high = resonator(4400 * scale, sampleRate, 1.6);
  for (let i=0; i<length; i++) {
    const air = noise();
    const x = i / Math.max(1, length - 1);
    const fade = Math.min(1, x * 7, (1 - x) * 2.4);
    samples[i] = (filterSample(low,air) * .19 + filterSample(high,air) * .095)
      * fade * fade * (3 - 2 * fade) * (1 - .26 * x);
  }
  return {samples, sampleRate};
}

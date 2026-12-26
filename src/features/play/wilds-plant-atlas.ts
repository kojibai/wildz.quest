// Linear geometry in texels, baked once per shared sRGB map. Edges carry
// leaf colour even at zero coverage so minification doesn't add black rims.
const size = 128;
const byte = (n: number) => Math.round(Math.max(0, Math.min(255, n)));
const noise = (i: number) => ((Math.imul(i ^ 913, 2654435761) >>> 12) & 255) / 255;

export function grassAtlas() {
  const pixels = new Uint8Array(size * size * 4);
  for (let i=0; i<pixels.length; i+=4) { pixels[i]=192; pixels[i+1]=211; pixels[i+2]=163; }
  // Crossed sheets each carry a stand of independently bending blades.
  // Paint from the short sheltered back layer to the long sunlit tips.
  for (let k=0; k<24; k++) {
    const root = 14 + 99 * noise(7*k), height = 53 + 74 * noise(7*k+1);
    const lean = (root-64)*.45 + 16*(noise(7*k+2)-.5);
    const width = 2.2 + 1.8*noise(7*k+3), bend = 14 * (noise(7*k+4)-.5);
    const gold = noise(7*k+5) > .8;
    for (let y=0; y<height; y++) {
      const v = y / height;
      const axis = root + lean*v*v + bend*v*(1-v)*4;
      const half = width * (1 - .94*v*v);
      const light = 128 + 76*v + 46*noise(7*k+6);
      for (let x=Math.max(0,Math.floor(axis-half)); x<=Math.min(127,axis+half+1); x++) {
        const d = Math.abs(x-axis);
        const alpha = byte((half+.5-d)*255);
        if (!alpha) continue;
        const i = (y*size+x)*4;
        const shade = light * (d < .74 ? 1.16 : x < axis ? .88 : 1);
        pixels[i] = byte(shade * (gold ? 1.22 : .95));
        pixels[i+1] = byte(shade * (gold ? .91 : 1));
        pixels[i+2] = byte(shade * (gold ? .6 : .86));
        pixels[i+3] = Math.max(pixels[i+3],alpha);
      }
    }
  }
  return pixels;
}

export function branchAtlas() {
  const pixels = new Uint8Array(size * size * 4);
  // The narrow opaque centre doubles as the UV strip for the crown core.
  for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
    const i = (y*size+x)*4;
    const d = Math.abs(x-63.5);
    const lateral = y - d*.69 - (x<64 ? 5 : 0) + 3*Math.sin(d*.09+y*.06);
    const pair = Math.floor(lateral/16);
    const span = (pair>=0 && pair<7) ? 63 - 3*(pair-2)**2 - 7*noise(pair+(x<64?13:0)) : 0;
    const u = Math.min(1,d/Math.max(1,span));
    const mid = lateral - 16*pair - 7 + 3*u*u;
    const edge = 7.6 * Math.sqrt(Math.max(0,4*u*(1-u))) - Math.abs(mid) - .65*noise(i);
    const alpha = Math.max(4-d,edge);
    // Secondary veins curve away from each leaflet's central ridge.
    const vein = (d - Math.abs(mid)*.81 + 8) % 6 < 1.1;
    const light = 156 + y*.46 + u*23 + 18*noise(i) + (mid>0 ? 16 : -13)
      + (vein ? 16 : 0) + 23*(noise(pair+31)-.5)
      + (Math.abs(mid)<.85 ? 22 : 0) - (d<3 ? 32 : 0);
    pixels[i] = byte(light*(d<3 ? 1.07 : .97));
    pixels[i+1] = byte(light);
    pixels[i+2] = byte(light*.91);
    pixels[i+3] = byte(255*(alpha+.5));
  }
  return pixels;
}

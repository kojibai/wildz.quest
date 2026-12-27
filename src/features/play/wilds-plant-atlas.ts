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
  for (let k=0; k<30; k++) {
    const root = 14 + 99 * noise(7*k), height = 53 + 74 * noise(7*k+1);
    const lean = (root-64)*.45 + 16*(noise(7*k+2)-.5);
    const width = 1.95 + 1.64*noise(7*k+3), bend = 14 * (noise(7*k+4)-.5);
    const gold = noise(7*k+5) > .8;
    // The edges change exposure as each blade rolls about its midrib.
    const twist = (noise(7*k+6)-.5)*5;
    // Adjacent ridges on a blade catch light differently. A weathered
    // break cuts across a few older tips without changing their outline.
    const nick = .59 + .33*noise(7*k+4);
    for (let y=0; y<height; y++) {
      const v = y / height;
      const axis = root + lean*v*v + bend*v*(1-v)*4;
      // Narrow individual stems at ground level so the roots of each
      // broad fan don't merge into a continuous stripe across the soil.
      const half = width * (1 - .94*v*v) * (.51 + .49*Math.min(1, v*4.3));
      const edgeLight = Math.sin(twist+v*(2.4 + twist));
      const light = 124 + 81*v + 45*noise(7*k+6);
      const dryTip = v*v*v * (gold ? .56 : .23);
      for (let x=Math.max(0,Math.floor(axis-half)); x<=Math.min(127,axis+half+1); x++) {
        const d = Math.abs(x-axis);
        const alpha = byte((half+.5-d)*255);
        if (!alpha) continue;
        const i = (y*size+x)*4;
        const fold = d < .62 ? 1.22 : .96 + (x < axis ? -.22 : .22)*edgeLight;
        const scar = gold ? Math.max(0, 1 - Math.abs(v-nick)*48) : 0;
        const rim = Math.max(0, d-half+.9) * (.12 + .11*v);
        // Narrow parallel fibres and the shaded side of the rolled tip.
        // The two halves of each blade age at different rates.
        const fibre = noise(k*127 + Math.round((x-axis)*2));
        const worn = dryTip * (x < axis ? .44 : .15);
        // Overlapping blades shade one another near their collars.
        // Use the accumulated coverage before compositing the next blade.
        const overlap = pixels[i+3]! / 255 * (1-v);
        const sheath = Math.max(0,1-Math.abs(v-.16-.12*fibre)*33);
        const shade = light * (fold + rim - .27*scar + .15*(fibre-.5) + .17*sheath)
          * (.81+.19*Math.min(1,3*v)) * (1-.24*overlap);
        pixels[i] = byte(shade * ((gold ? 1.18 : .91) + dryTip));
        pixels[i+1] = byte(shade * ((gold ? .91 : 1) - worn));
        pixels[i+2] = byte(shade * ((gold ? .63 : .86) - dryTip*.44));
        pixels[i+3] = Math.max(pixels[i+3],alpha);
      }
    }
  }
  // Seed heads above the blades. Bake the paired spikelets into the
  // cutout so every standing tuft keeps its original geometry and wind.
  for (const base of [36,83]) {
    const sign = base < 64 ? -1 : 1;
    for (let y=0; y<126; ++y) {
      const v = y/126;
      const stem = base + sign*15*v*v;
      const side = Math.floor(y/4)%2 ? -1 : 1;
      const grain = y>99 ? 1-(y%4)/4 : 0;
      for (let x=Math.floor(stem)-3; x<=Math.ceil(stem)+3; x++) {
        const d = Math.abs(x-stem);
        const bud = 1.38 - Math.abs(x-stem-side*grain*2.6);
        const a = Math.max(1.12-.39*v-d, grain ? bud : 0);
        if (a<=0) continue;
        const i = (y*size+x)*4;
        const light = .61+.39*v;
        pixels[i] = byte((grain ? 227 : 187)*light);
        pixels[i+1] = byte((grain ? 192 : 209)*light);
        pixels[i+2] = byte((grain ? 106 : 143)*light);
        pixels[i+3] = Math.max(pixels[i+3],byte(255*a));
      }
    }
  }
  return pixels;
}

// A petal is one triangle with its throat at (.5,0). Preserve colour
// behind the cut edge for the filtered silhouette at a distance.
export function petalAtlas() {
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; ++y) {
    const v = (y + .5) / size;
    const breadth = .16 + .68*v + .03*Math.sin(v*9);
    for (let x = 0; x < size; ++x) {
      const i = (y*size+x)*4;
      const u = (2*x+1)/size - 1;
      const radius = Math.sqrt(v*v + .76*u*u);
      // Rounded lobes with a small central notch and a lighter rim.
      const tip = .958 - .48*u*u - .038*Math.cos(12*u) + .01*noise(x);
      const edge = Math.min(tip-v, breadth-Math.abs(u));
      const rim = Math.max(0, Math.min(1, 1 - edge*23));
      const vein = Math.sin(19*u/(.38+v) + .92*Math.sin(v*5+u));
      const fold = .84 + .086*vein + .078*u + rim*.14 + .06*noise(i);
      const throat = Math.max(0, 1 - radius*2.35);
      // Saffron anthers on each side of the central disc.
      const pollen = Math.max(0, 1 - Math.abs(radius-.17)*25 - Math.abs(Math.abs(u)-.073)*24);
      pixels[i]   = byte(276*fold - 48*throat + 104*pollen);
      pixels[i+1] = byte(265*fold - 155*throat + 140*pollen);
      pixels[i+2] = byte(248*fold - 197*throat + 48*rim);
      pixels[i+3] = byte(255*(edge*size + .5));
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
    // A short notch at the end of each secondary vein breaks the edge
    // into individual teeth. Keep the opaque spine through all mip levels.
    const rib = (d - Math.abs(mid)*.81 + 8) % 6;
    const notch = Math.max(0, 1 - Math.abs(rib-2)*.58);
    const edge = 7.96 * Math.sqrt(Math.max(0,4*u*(1-u))) - Math.abs(mid) - .74*noise(i) - notch*1.16;
    const alpha = Math.max(4-d,edge);
    // Secondary veins curve away from each leaflet's central ridge.
    const vein = rib < 1.1;
    // Each leaf curves to a dark gutter beside its central vein. Break
    // up the green with capillaries and pale flecks at the margins.
    const gutter = Math.max(0,1-Math.abs(Math.abs(mid)-1.6));
    const capillary = Math.max(0,1-Math.abs(rib-3.4)*1.7);
    // Younger pairs sit over older leaves. Bake the occluded base and
    // a lighter fold that follows the ribs into each leaflet's colour.
    const overlap = Math.max(0,1-u*2.1) * (1-.56*capillary);
    const fold = Math.max(0,1-Math.abs(mid-3.3+u)*.62) * (1-gutter);
    const light = 156 + y*.46 + u*23 + 18*noise(i) + (mid>0 ? 20 : -16)
      + (d<3 ? 0 : 26*fold - 34*overlap)
      - 32*gutter + 15*capillary - 14*(1-u)*(1-u)
      + (vein ? 16 : 0) + 23*(noise(pair+31)-.5)
      + (Math.abs(mid)<.85 ? 22 : 0) - (d<3 ? 32 : 0);
    // Broad clusters of pale new growth give way to small patches of
    // weathering around the serrations. The cutout stays unchanged.
    const fleck = Math.max(0, noise((x>>1)+71*(y>>1))-.83) * u*u;
    const margin = Math.max(0,1-Math.abs(edge)*.64)*u;
    const aging = u*u * (.25 + .75*noise(pair+(x<64?57:97)));
    // Warm buds along the outer shoots, blue-green folds near the stem.
    const bud = u*u * Math.max(0, (y-57)/71) * (1-gutter);
    pixels[i] = byte(light*(d<3 ? 1.07 : .84 + .32*aging + .28*margin + fleck + .32*bud));
    pixels[i+1] = byte(light*(1 + .17*margin - 1.4*fleck + .18*bud));
    pixels[i+2] = byte(light*(1.03 - .34*aging - 1.9*fleck + .13*gutter - .26*bud));
    pixels[i+3] = byte(255*(alpha+.5));
  }
  return pixels;
}

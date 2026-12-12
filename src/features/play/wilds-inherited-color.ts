// Fusion stores CSS color-mix(in oklch, ...) in the sealed genome. Evaluate
// that grammar for presentation only, identically in Node, SVG and WebGL.
// Keep successive generations in polar OKLab until the final sRGB conversion.
type Polar = { l: number; c: number; h: number };
const tau = Math.PI * 2;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const linear = (v: number) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
function polar(red: number, green: number, blue: number): Polar {
  const r = linear(red), g = linear(green), b = linear(blue);
  const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b);
  const m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b);
  const s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
  const a = 1.9779984951*l - 2.428592205*m + .4505937099*s;
  const y = .0259040371*l + .7827717662*m - .808675766*s;
  return { l: .2104542553*l + .793617785*m - .0040720468*s, c: Math.hypot(a,y), h: Math.atan2(y,a) };
}
function hex({ l: light, c, h }: Polar) {
  const a = c * Math.cos(h), b = c * Math.sin(h);
  const l = (light + .3963377774*a + .2158037573*b) ** 3;
  const m = (light - .1055613458*a - .0638541728*b) ** 3;
  const s = (light - .0894841775*a - 1.291485548*b) ** 3;
  const channel = (v: number) => Math.round(255 * clamp(v <= .0031308 ? 12.92*v : 1.055*v**(1/2.4)-.055)).toString(16).padStart(2,"0");
  return "#" + channel(4.0767416621*l - 3.3077115913*m + .2309699292*s)
    + channel(-1.2684380046*l + 2.6097574011*m - .3413193965*s)
    + channel(-.0041960863*l - .7034186147*m + 1.707614701*s);
}

function blend(left: Polar, right: Polar, weight: number): Polar {
  const h = left.c < 1e-6 ? right.h : left.h;
  let arc = right.c < 1e-6 ? 0 : right.h - h;
  if (arc > Math.PI) arc -= tau;
  if (arc < -Math.PI) arc += tau;
  return { l: left.l*weight + right.l*(1-weight), c: left.c*weight + right.c*(1-weight), h: h + arc*(1-weight) };
}

const cache = new Map<string, string>();
const prefix = "color-mix(in oklch, ";
export function inheritedCreatureColor(value: string) {
  if (!value.startsWith(prefix)) return value;
  const hit = cache.get(value);
  if (hit) return hit;
  let cursor = 0;
  const token = (pattern: RegExp) => {
    pattern.lastIndex = cursor;
    const found = pattern.exec(value);
    if (found) cursor = pattern.lastIndex;
    return found;
  };
  function read(depth: number): Polar | undefined {
    if (depth > 128) return;
    if (value.startsWith(prefix, cursor)) {
      cursor += prefix.length;
      const first = read(depth+1);
      const ratio = token(/ (\d{1,3})%, /y);
      if (!first || !ratio || +ratio[1] > 100) return;
      const second = read(depth+1);
      if (second && value[cursor++] === ")") return blend(first, second, +ratio[1] / 100);
      return;
    }
    const hsl = token(/hsl\(\s*(-?[\d.]+)(?:,\s*|\s+)([\d.]+)%(?:,\s*|\s+)([\d.]+)%\s*\)/iy);
    if (hsl) {
      const hue = ((+hsl[1] % 360) + 360) % 360 / 30;
      const light = clamp(+hsl[3]/100), amp = clamp(+hsl[2]/100) * Math.min(light,1-light);
      const channel = (n: number) => {
        const k = (n + hue) % 12;
        return light - amp * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      };
      return polar(channel(0),channel(8),channel(4));
    }
    const code = token(/#([a-f\d]{6}|[a-f\d]{3})/iy);
    if (code) {
      const rgb = parseInt(code[1].length === 3 ? code[1].replace(/./g, "$&$&") : code[1],16);
      return polar((rgb>>16)/255, ((rgb>>8)&255)/255, (rgb&255)/255);
    }
  }
  const result = read(0);
  if (!result || cursor !== value.length || !Number.isFinite(result.l + result.c + result.h)) return value;
  const color = hex(result);
  if (value.length <= 4096) {
    if (cache.size >= 512) cache.delete(cache.keys().next().value!);
    cache.set(value, color);
  }
  return color;
}

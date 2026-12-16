import type { WildsAnimalSpecies } from "./wilds-animal-ecology";
import type { WildsKaiWeatherSample } from "./wilds-kai-wind";
import type { WildsFaunaAttentionPose } from "./wilds-presence-motion";
import { queryWildsObstacles, type WildsObstacleIndex, type WildsTerrainObstacle } from "./wilds-terrain-obstacles";
import { underWildsCover, writeWildsWeatherExposure } from "./wilds-weather-exposure";

// Stay on the cheap path in still, comfortable air. Outside that band
// animals tuck in against the cold or narrow their eyes in the heat.
export function weatherAffectsFauna(weather: WildsKaiWeatherSample) {
  return weather.precipitation > .04 || weather.windSpeed > 2.4 || weather.temperature < .3 || weather.temperature > .78;
}

type Point = { x:number; y:number; z:number };

export function createFaunaExposure() {
  return {
    point: {x:0,y:0,z:0}, cover: undefined as WildsObstacleIndex | undefined,
    solids: [] as readonly WildsTerrainObstacle[], anchorX: NaN, anchorZ: NaN,
    rainedOn:false, wet: 0, next: -Infinity, last: -Infinity, shedAt: -Infinity, load: 0,
    exposure: { rain:0, wind:1, sheltered:false }
  };
}

/**
 * Shelter is read from nearby completed geometry. Cache only the bounded
 * visual exposure of a visible resident. The admitted route, food, animal
 * position and contact volume never depend on the frame clock.
 */
function sampleExposure(
  state: ReturnType<typeof createFaunaExposure>, point: Point, groundY: number,
  weather: WildsKaiWeatherSample, cover: WildsObstacleIndex | undefined, now: number, variant: number
) {
  const gap = now - state.last;
  if (gap > 500 || gap < 0) {
    if (gap < 0 || now-state.shedAt < 675) state.shedAt = -Infinity;
    state.next = -Infinity;
  }
  const exposure = state.exposure;
  const relevant = weatherAffectsFauna(weather);
  if (state.next <= now || state.cover !== cover || Math.abs(state.point.y - groundY) > .45 ||
      Math.abs(point.x - state.point.x) > .6 || Math.abs(point.z - state.point.z) > .6) {
    const previouslyWet = state.wet > .28 && !exposure.sheltered;
    state.point.x = point.x; state.point.y = groundY; state.point.z = point.z;
    state.next = now + 225 + 160 * variant;
    // The wind shadow reaches 6 m. Keep another 2 m around that query so
    // taking a step doesn't allocate, sort and discard the same solids.
    if (cover !== state.cover) {
      state.cover = cover;
      state.solids = [];
      state.anchorX = NaN;
    }
    if (cover && relevant && !(Math.abs(point.x - state.anchorX) <= 2 && Math.abs(point.z - state.anchorZ) <= 2)) {
      state.anchorX = point.x; state.anchorZ = point.z;
      state.solids = queryWildsObstacles(cover, {minX:point.x-8,maxX:point.x+8,minZ:point.z-8,maxZ:point.z+8});
    }
    writeWildsWeatherExposure(exposure, weather, state.point, state.solids);
    // When a shower passes, wet residents shake off in a staggered
    // wave. Dry neighbours, snow and a resumed tab cannot start one.
    const cleared = state.rainedOn && weather.precipitation <= .04;
    if (previouslyWet && gap < 200 && (exposure.sheltered || cleared)) {
      state.shedAt = now + (exposure.sheltered ? 0 : 480*variant);
    }
    state.rainedOn = !weather.snow && !exposure.sheltered && weather.precipitation > .04;
  }
  state.last = now;
  const rain = exposure.sheltered ? 0 : weather.precipitation;
  const gust = Math.min(1, Math.max(0, weather.windSpeed * exposure.wind - 2.4) * .15);
  const chill = exposure.sheltered ? 0 : Math.max(0, .3-weather.temperature);
  const load = Math.min(1, rain * (weather.snow ? .75 : .93) + gust * .48 + chill * 1.25);
  const mix = gap > 500 ? 1 : 1 - Math.exp(-gap * .004);
  state.load += (load - state.load) * mix;
  state.wet += (rain - state.wet) * mix;
}

function shedWater(start: number, now: number) {
  const progress = (now - start) / 675;
  return progress >= 0 && progress < 1 ? Math.sin(progress * Math.PI) * Math.sin(progress * Math.PI * 7) : 0;
}

export function writeFaunaWeather(
  state: ReturnType<typeof createFaunaExposure>, pose: WildsFaunaAttentionPose, species: WildsAnimalSpecies,
  heading: number, point: Point, groundY: number, weather: WildsKaiWeatherSample,
  cover: WildsObstacleIndex | undefined, now: number, attentive: boolean
) {
  sampleExposure(state, point, groundY, weather, cover, now, pose.variant);
  const strength = state.load * (attentive ? .22 : 1);
  const cross = (weather.windX * Math.cos(heading) - weather.windZ * Math.sin(heading)) / Math.max(1, weather.windSpeed);
  // Hares flatten their ears, birds tuck their beak and goats dip their
  // brow. A nearby audible contact still gets priority over wind direction.
  pose.headPitch += strength * (species === "ground-bird" ? .22 : species === "meadow-goat" ? .15 : .09);
  pose.headYaw += strength * cross * .27;
  pose.ear -= strength * (species === "hare" ? .43 : .17);
  pose.tail *= 1 - .55 * strength;
  const glare = state.exposure.sheltered ? 0 : Math.max(0, weather.temperature-.78);
  pose.blink = Math.max(pose.blink, strength * .38, glare * 2);
  if (!attentive) {
    const shake = shedWater(state.shedAt, now);
    if (shake && species === "ground-bird") pose.tail += .17 * shake;
    if (shake && species === "meadow-goat") pose.headPitch += .10 * shake;
    pose.headYaw += .26 * shake;
    pose.ear += .19 * shake;
    pose.tail += .08 * shake;
  }
}

export type TrailWeatherPose = { pitch: number; lean: number; shake: number; squint: number };

export function createTrailWeather() {
  return { exposure: createFaunaExposure(), noticed: -Infinity, roofYaw: 0, pitch: 0, lean: 0, shake: 0, squint: 0 };
}

/** Each visible companion samples its own footing. A roof can cover the
 * explorer before the companion reaches it. Speech and sightings take priority. */
export function writeTrailWeather(
  pose: ReturnType<typeof createTrailWeather>, point: Point, heading: number,
  weather: WildsKaiWeatherSample, cover: WildsObstacleIndex | undefined, now: number,
  curious: boolean, careful: boolean, attentive: boolean, variant = 0
) {
  const state = pose.exposure;
  const wasWet = state.rainedOn, previous = state.last;
  sampleExposure(state, point, point.y, weather, cover, now, variant);
  // On the first drops, glance at a nearby finished roof. Reuse the
  // exposure query, and never redirect movement or interrupt speech.
  if (!state.rainedOn || attentive || previous > now || now - previous > 500) pose.noticed = -Infinity;
  if (state.rainedOn && !wasWet && !attentive && now - previous <= 500 && now >= previous) {
    let nearest = 36;
    for (const solid of state.solids) {
      if (solid.kind !== "structure" || solid.shape?.kind !== "box") continue;
      const shape = solid.shape;
      if (!underWildsCover(solid.position.y-shape.halfY-point.y,0,0,shape.halfX,shape.halfZ)) continue;
      const dx=solid.position.x-point.x, dz=solid.position.z-point.z, d=dx*dx+dz*dz;
      if (d >= nearest) continue;
      nearest=d;
      pose.roofYaw=Math.atan2(dx,dz);
      pose.noticed=now;
    }
  }
  const strength = state.load * (attentive ? .22 : 1);
  const cross = (weather.windX * Math.cos(heading) - weather.windZ * Math.sin(heading)) / Math.max(1, weather.windSpeed);
  const catchSnow = curious && !careful && weather.precipitation > .04 && weather.snow && !weather.storm && !state.exposure.sheltered;
  pose.pitch = strength * (catchSnow ? -.16 : careful ? .19 : .12);
  pose.lean = strength * cross * state.exposure.wind * .09;
  pose.shake = attentive ? 0 : shedWater(state.shedAt, now) * (careful ? .085 : .17);
  const glare = state.exposure.sheltered ? 0 : Math.max(0, weather.temperature-.78);
  pose.squint = Math.max(strength * (catchSnow ? .1 : .32), glare * 2);
}

/** Skip cover queries on calm days. Keep the trailing motion when the
 * weather clears or a wet creature reaches cover. */
export function trailWeatherAt(
  pose: ReturnType<typeof createTrailWeather>, point: Point, heading: number,
  weather: WildsKaiWeatherSample | undefined, cover: WildsObstacleIndex | undefined, now: number,
  curious: boolean, careful: boolean, attentive: boolean, variant = 0
) {
  if (!weather || (!weatherAffectsFauna(weather) &&
      pose.exposure.load <= .001 && now - pose.exposure.shedAt >= 675)) return undefined;
  writeTrailWeather(pose, point, heading, weather, cover, now, curious, careful, attentive, variant);
  return pose;
}

export function shelterGlance(pose: ReturnType<typeof createTrailWeather>, heading:number, now:number, bond:number) {
  const age=now-pose.noticed;
  if(age<=0 || age>=1360) return 0;
  const delta=pose.roofYaw-heading;
  const yaw=Math.atan2(Math.sin(delta),Math.cos(delta));
  const ease=Math.sin(Math.PI*age/1360);
  return Math.max(-.64, Math.min(.64,yaw))*ease*ease*(.6+.4*Math.min(1,bond/100));
}

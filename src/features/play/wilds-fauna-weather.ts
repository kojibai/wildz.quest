import type { WildsAnimalSpecies } from "./wilds-animal-ecology";
import type { WildsKaiWeatherSample } from "./wilds-kai-wind";
import type { WildsFaunaAttentionPose } from "./wilds-presence-motion";
import { queryWildsObstacles, type WildsObstacleIndex } from "./wilds-terrain-obstacles";
import { writeWildsWeatherExposure } from "./wilds-weather-exposure";

type Point = { x:number; y:number; z:number };

export function createFaunaExposure() {
  return {
    point: {x:0,y:0,z:0}, cover: undefined as WildsObstacleIndex | undefined,
    next: -Infinity, last: -Infinity, shedAt: -Infinity, load: 0,
    exposure: { rain:0, wind:1, sheltered:false }
  };
}

/**
 * Shelter is read from nearby completed geometry. Cache only the bounded
 * visual exposure of a visible resident. The admitted route, food, animal
 * position and contact volume never depend on the frame clock.
 */
export function writeFaunaWeather(
  state: ReturnType<typeof createFaunaExposure>, pose: WildsFaunaAttentionPose, species: WildsAnimalSpecies,
  heading: number, point: Point, groundY: number, weather: WildsKaiWeatherSample,
  cover: WildsObstacleIndex | undefined, now: number, attentive: boolean
) {
  const gap = now - state.last;
  const exposure = state.exposure;
  if (state.next <= now || state.cover !== cover || Math.abs(state.point.y - groundY) > .45) {
    const previouslyWet = state.load > .28 && !exposure.sheltered;
    state.point.x = point.x; state.point.y = groundY; state.point.z = point.z;
    state.next = now + 225 + 160 * pose.variant;
    state.cover = cover;
    const solids = cover && (weather.precipitation > .04 || weather.windSpeed > 2.4)
      ? queryWildsObstacles(cover, {minX:point.x-6,maxX:point.x+6,minZ:point.z-6,maxZ:point.z+6})
      : [];
    writeWildsWeatherExposure(exposure, weather, state.point, solids);
    if (previouslyWet && exposure.sheltered && gap < 200) state.shedAt = now;
  }
  state.last = now;
  const rain = exposure.sheltered ? 0 : weather.precipitation;
  const gust = Math.min(1, Math.max(0, weather.windSpeed * exposure.wind - 2.4) * .15);
  const load = Math.min(1, rain * (weather.snow ? .75 : .93) + gust * .48);
  state.load = gap > 500 ? load : state.load + (load - state.load) * (1 - Math.exp(-gap * .004));
  const strength = state.load * (attentive ? .22 : 1);
  const cross = (weather.windX * Math.cos(heading) - weather.windZ * Math.sin(heading)) / Math.max(1, weather.windSpeed);
  // Hares flatten their ears, birds tuck their beak and goats dip their
  // brow. A nearby audible contact still gets priority over wind direction.
  pose.headPitch += strength * (species === "ground-bird" ? .22 : species === "meadow-goat" ? .15 : .09);
  pose.headYaw += strength * cross * .27;
  pose.ear -= strength * (species === "hare" ? .43 : .17);
  pose.tail *= 1 - .55 * strength;
  pose.blink = Math.max(pose.blink, strength * .38);
  const progress = (now - state.shedAt) / 675;
  if (!attentive && progress >= 0 && progress < 1) {
    const shake = Math.sin(progress * Math.PI) * Math.sin(progress * Math.PI * 7);
    pose.headYaw += .26 * shake;
    pose.ear += .19 * shake;
    pose.tail += .08 * shake;
  }
}

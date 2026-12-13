import { trailCheckIn, trailWildlifeGaze, type TrailCharacter } from "./companion-presence";
import { createTrailWeather, trailWeatherAt, type TrailWeatherPose } from "./wilds-fauna-weather";
import type { WildsKaiWeatherSample } from "./wilds-kai-wind";
import { wildsFaunaSeesActor, wildsPresenceAngle, type WildsPresenceMotion } from "./wilds-presence-motion";
import type { WildsObstacleIndex } from "./wilds-terrain-obstacles";

export function createSupportPresence() {
  return {
    point: { x:0, y:0, z:0 }, head: { current:0 },
    expression: { start:0, end:0, mouth:0, weather:undefined as TrailWeatherPose | undefined },
    weather: createTrailWeather(), observed: -Infinity, nextSight: -Infinity,
    cover: undefined as WildsObstacleIndex | undefined, visible:false
  };
}

/** Listen to the same sighting as the leader, without publishing another
 * signal. Each follower has its own line of sight and its own footing. */
export function writeSupportPresence(
  state: ReturnType<typeof createSupportPresence>, friend: TrailCharacter, seed: number, slot: number,
  local: {x:number;y:number;z:number}, heading: number, speed: number,
  player: {x:number;z:number}, ground: number, sight: WildsPresenceMotion["attention"],
  weather: WildsKaiWeatherSample | undefined, cover: WildsObstacleIndex | undefined, now: number
) {
  const { point } = state;
  point.x = player.x + local.x; point.y = ground + local.y; point.z = player.z + local.z;
  const careful = friend.quiet || friend.tired || friend.healing;
  const delay = (careful ? 285 : friend.curious ? 75 : 150) + slot * 110 + seed % 85;
  const elapsed = now - sight.startedAt - delay;
  const age = now - sight.atMs;
  let gaze = 0;
  if (sight.spaceId === "wildz.space.outer.v1" && age >= 0 && age < 1450 && elapsed >= 0 && elapsed < 1680) {
    if (sight.startedAt !== state.observed || state.cover !== cover || now >= state.nextSight) {
      state.observed = sight.startedAt;
      state.cover = cover;
      state.nextSight = now + 175;
      state.visible = wildsFaunaSeesActor(point, heading, sight, .45, 7, cover);
    }
    if (state.visible) {
      gaze = trailWildlifeGaze(friend, elapsed, age,
        wildsPresenceAngle(heading, Math.atan2(sight.x-point.x, sight.z-point.z)),
        wildsPresenceAngle(heading, Math.atan2(-local.x,-local.z)));
    }
  } else if (speed <= .08) {
    const glance = trailCheckIn(friend, seed, now, speed);
    if (glance) gaze = glance * Math.max(-.85,Math.min(.85,wildsPresenceAngle(heading,Math.atan2(-local.x,-local.z))));
  }
  state.head.current = gaze;
  state.expression.weather = trailWeatherAt(state.weather, point, heading, weather, cover, now,
    friend.curious, careful, !!gaze, slot === 0 ? .4 : .8);
}

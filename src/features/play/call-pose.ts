// Visual state only. The camera, mic and conversation have already closed
// before the farewell starts. Both rigs sample the same monotonic clock.
export type CallPose = true | {endedAt:number};
export const farewellMs=740;
export function callMotion(call:CallPose, now:number, companion=false) {
  if (call===true) return {lift:1,tap:0,nod:0};
  const age=Math.max(0,now-call.endedAt);
  const progress=Math.min(1,Math.max(0,(age-(companion?195:135))/460));
  const lift=1-progress*progress*(3-2*progress);
  const tap=Math.sin(Math.PI*Math.min(1,age/200));
  const nod=Math.sin(Math.PI*Math.min(1,Math.max(0,(age-65)/430)));
  return {lift,tap,nod};
}

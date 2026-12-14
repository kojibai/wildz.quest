export type Gaze = {x:number;y:number;tilt:number};
export function faceDirection(points:readonly {x:number;y:number}[]):Gaze | null {
  const left=points[33], right=points[263], nose=points[1];
  if (!left || !right || !nose) return null;
  const unit=(n:number)=>Math.min(1,Math.max(-1,n));
  return {x:unit((.5-nose.x)*3),y:unit((nose.y-.5)*3),tilt:unit(Math.atan2(right.y-left.y,right.x-left.x))};
}


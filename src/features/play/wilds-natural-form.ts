// The same scale progression guides the silhouettes and the softer material
// transitions. Never use this variation to move a support or a swim boundary.
export const PHI = (1 + Math.sqrt(5)) / 2;
export const INV_PHI = 1 / PHI;
// Existing clearance between walkable elevation and the loam mesh.
export const GROUND_CLEARANCE = .04;
export const GOLDEN_ANGLE = Math.PI * 2 / (PHI * PHI);

// Each finer contour inherits the previous bend. Four terms make a fixed
// amount of work independent of how long the world has been running.
export function wildsPhiContour(x:number,phase:number){
  let bend=0,weight=1;
  for(let i=0;i<4;i++){
    bend+=weight*Math.sin(x+phase+bend);
    weight*=INV_PHI;
    x*=PHI;
    phase+=GOLDEN_ANGLE;
  }
  return bend;
}

// Successive Fibonacci frequencies keep the field periodic after a patch
// rebases by 192 m. Input is in radians, output stays in [-1, 1].
export const wildsSurfaceGLSL = `
  float wildsVariation(vec2 p) {
    float fold = sin(dot(p, vec2(21., 13.)));
    float bend = sin(dot(p, vec2(-34., 55.)) + fold);
    float grain = sin(dot(p, vec2(144., 89.)) + bend);
    return mix(fold, mix(grain, bend, ${INV_PHI}), ${INV_PHI});
  }
`;

// Surface-gradient bump mapping from the pigment already sampled by the
// material. Limit the slope at silhouettes and subpixel distances. No tangent
// buffers, neighbour samples, new samplers or displacement of physical ground.
export const wildsReliefGLSL = `
  vec3 wildsRelief(vec3 n, vec3 viewPoint, float height) {
    vec3 dx = dFdx(viewPoint), dy = dFdy(viewPoint);
    vec3 r1 = cross(dy, n), r2 = cross(n, dx);
    float det = dot(dx, r1);
    vec3 slope = (r1 * dFdx(height) + r2 * dFdy(height))
      * (sign(det) / max(abs(det), .0000001));
    return normalize(n - slope * inversesqrt(1. + 5. * dot(slope,slope)));
  }
`;

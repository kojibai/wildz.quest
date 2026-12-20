import { reliefBands, terrainMasks } from "./wilds-terrain-authority";

// Evaluate the terrain lattice at the fragment, including the authored
// trail grades and flat aprons. Coarse mesh interpolation is for relief only.
// The addressed SHA lattice beyond numeric space remains CPU sampled.
const {routeSegments,landmarkMasks,overlookMasks,maskExtent,routeBlend}=terrainMasks;
const masks=[...landmarkMasks,...overlookMasks.map(m=>({...m,innerRadius:3.25,outerRadius:4.4}))];
const n=(v:number)=>v.toFixed(8);
export const atlasCoastGLSL=`
  uniform vec2 atlasAnchor;
  float atlasCorner(ivec2 p,uint salt) {
    uint h=((uint(p.x)^salt)*0x85ebca6bu)^((uint(p.y)^(salt>>1u))*0xc2b2ae35u);
    h^=h>>16u;
    h*=0x7feb352du;
    h^=h>>15u;
    return float(h)*(2./4294967295.)-1.;
  }
  float atlasBand(vec2 point,float scale,uint salt) {
    vec2 q=point/scale;
    ivec2 p=ivec2(floor(q));
    vec2 t=smoothstep(vec2(0.),vec2(1.),fract(q));
    return mix(mix(atlasCorner(p,salt),atlasCorner(p+ivec2(1,0),salt),t.x),
               mix(atlasCorner(p+ivec2(0,1),salt),atlasCorner(p+ivec2(1),salt),t.x),t.y);
  }
  float atlasBase(vec2 p) {
    vec4 b=vec4(${reliefBands.map(([s,h])=>'atlasBand(p,'+n(s)+',0x'+h.toString(16)+'u)').join(',')});
    return clamp(b.x*6.2+b.y*8.4+pow(abs(b.z),1.65)*9.2-2.4+b.w*1.35,-8.,28.);
  }
  float atlasLand(vec2 p,out float route) {
    float h=atlasBase(p);
    route=${n(routeBlend)};
    if(max(abs(p.x),abs(p.y))>${n(maskExtent)})return h;
    const vec4 lines[${routeSegments.length}]=vec4[](${routeSegments.map(s=>'vec4('+[s.x,s.z,s.dx,s.dz].map(n).join(',')+')').join(',')});
    vec2 here=p;
    for(int i=0;i<${routeSegments.length};i++){
      vec4 line=lines[i];
      vec2 q=line.xy+line.zw*clamp(dot(p-line.xy,line.zw)/dot(line.zw,line.zw),0.,1.);
      float d=distance(p,q);
      if(d<route){route=d;here=q;}
    }
    if(route<${n(routeBlend)})h=mix(max(-.82,atlasBase(here)),h,smoothstep(0.,${n(routeBlend)},route));
    ${masks.map(m=>'h=mix('+n(m.centerElevation)+',h,smoothstep('+n(m.innerRadius)+','+n(m.outerRadius)+',distance(p,vec2('+n(m.x)+','+n(m.z)+'))));').join('\n')}
    return h;
  }
`;

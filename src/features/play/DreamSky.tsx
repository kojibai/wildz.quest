import {useFrame} from "@react-three/fiber";
import {useMemo,useRef} from "react";
import * as THREE from "three";
import type {Flight} from "./dream-flight";

// One sky pass. The light bands, star dust and eclipsing limb share the
// flight camera's horizon. No remote textures or post-processing targets.
const vertexShader=`varying vec2 pos;
void main(){pos=uv;gl_Position=vec4(position.xy,0.9999,1.);}`;
const fragmentShader=`
varying vec2 pos;
uniform float time,aspect,flash,breath,phase;
uniform vec3 tint,daylight;
uniform vec2 drift;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 x) {
  vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float cloud(vec2 p) {
  mat2 m=mat2(1.68,1.24,-1.24,1.68);
  float n=0.,w=.53;
  for(int i=0;i<5;i++){n+=w*noise(p);p=m*p+8.;w*=.49;}
  return n;
}
void main(){
  vec2 p=(pos-.5)*vec2(aspect,1.)+drift*.025;
  vec2 q=p*(2.36+breath*.16)+vec2(time*.021,phase);
  float n=cloud(q);
  float wave=cloud(q*1.5+vec2(n*2.,-time*.03));
  float lane=abs(p.y-.16-p.x*(.42+.27*sin(phase))+.34*(n-.5));
  vec3 c=vec3(.023,.026,.109)+vec3(.12,.06,.23)*n;
  c+=(tint*.78+vec3(.24,.09,.28))*pow(wave,2.)*exp(-lane*4.4)*2.5;
  c+=vec3(.13,.56,.86)*pow(n,3.)*exp(-abs(lane-.18)*12.);
  c+=vec3(.84,.45,.95)*exp(-lane*18.)*pow(wave,3.);
  for(int i=0;i<2;i++){
    vec2 cells=p*(i==0?82.:196.);float h=hash(floor(cells));
    vec2 point=fract(cells)-vec2(.23+.5*h,.44+.28*sin(h*85.));
    c+=smoothstep(.91,1.,h)*exp(-dot(point,point)*(i==0?138.:46.))*(.74+.26*sin(time*1.7+h*100.));
  }
  vec2 v=p-vec2(-min(.29,aspect*.23),.214);
  v=mat2(.94,.342,-.342,.94)*v;
  float r=clamp(.216*aspect,.09,.163),d=length(v)/r;
  float band=length(v*vec2(1.,4.8))/r;
  vec3 ring=mix(vec3(.97,.78,.62),daylight,.46)*(.67+.27*sin(113.*band))*(smoothstep(1.26,1.28,band)-smoothstep(1.77,1.8,band));
  ring+=vec3(.95,.87,1.)*exp(-abs(band-1.91)*136.);
  c+=tint*.42*exp(-abs(d-1.)*3.);
  if(d<1.){
    vec3 normal=vec3(v/r,sqrt(1.-d*d));
    float lit=smoothstep(-.35,.79,dot(normal,vec3(.92,.5,-.52)));
    float gas=noise(vec2(v.x*5.,v.y*94.+n*.82));
    c=mix(vec3(.046,.036,.14),mix(tint,vec3(1.,.61,.43),gas),lit);
    c+=vec3(.56,.8,1.)*pow(d,18.)*(.16+lit);
  }
  if(d>=1.||v.y<0.)c+=ring*.66;
  vec2 sun=p-vec2(min(.23,aspect*.27),.265);
  float corona=length(sun)-(.029+.008*breath);
  c+=daylight*(exp(-abs(corona)*355.)+.38*exp(-abs(corona)*41.));
  c+=daylight*exp(-abs(lane-.11)*18.)*wave*breath*.35;
  c+=flash*.4*tint+breath*.045*tint;
  c*=1.-.36*smoothstep(.22,.76,length(pos-.5));
  gl_FragColor=vec4(c,1.);
}`;
export function DreamSky({flight:f}:{flight:Flight}) {
  const material=useRef<THREE.ShaderMaterial>(null);
  const initial=useMemo(()=>({phase:{value:f.realm},breath:{value:0},time:{value:0},aspect:{value:1},flash:{value:0},
    daylight:{value:new THREE.Color(f.sky.light)},tint:{value:new THREE.Color(f.sky.color)},drift:{value:new THREE.Vector2()}}),[f]);
  const stars=useRef<THREE.Points>(null);
  const ark=useMemo(()=>new THREE.Color(),[]);
  const colors=useMemo(()=>["#419eff","#ff663e","#cb4bff","#36e4b9","#ff59aa","#ffab26"].map(v=>new THREE.Color(v)),[]);
  const positions=useMemo(()=>{
    const data=new Float32Array(1200*3);
    for(let i=0;i<data.length;i++)data[i]=Math.sin(i*713.61+Math.sin(i*12.3)*400)*18;
    return data;
  },[]);
  useFrame(({size},dt)=>{
    const uniforms=material.current!.uniforms;
    uniforms.aspect.value=size.width/size.height;
    uniforms.time.value+=Math.min(dt,.06);
    uniforms.phase.value+=(f.realm+f.sky.moment.arkProgress-uniforms.phase.value)*Math.min(1,dt*.42);
    uniforms.daylight.value.lerp(ark.set(f.sky.light),Math.min(1,dt));
    uniforms.breath.value+=(f.breath-uniforms.breath.value)*Math.min(1,dt*14);
    uniforms.tint.value.lerp(colors[f.realm],Math.min(1,dt*2));
    uniforms.tint.value.lerp(ark.set(f.sky.color),Math.min(1,dt*.65));
    uniforms.drift.value.set(f.x,f.y);
    uniforms.flash.value=f.burst*f.burst;
    const points=stars.current!;
    points.rotation.z+=dt*(.019+f.burst*.09);
    const z=points.geometry.getAttribute("position");
    for(let i=2;i<positions.length;i+=3){
      positions[i]+=Math.min(.08,dt)*(3+f.realm*1.2+f.burst*22+f.shield*3);
      if(positions[i]>7.5)positions[i]-=35;
    }
    z.needsUpdate=true;
  });
  return <>
    <mesh frustumCulled={false} renderOrder={-10}>
      <planeGeometry args={[2,2]}/>
      <shaderMaterial ref={material} uniforms={initial} vertexShader={vertexShader} fragmentShader={fragmentShader} depthWrite={false}/>
    </mesh>
    <points ref={stars} frustumCulled={false}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions,3]}/></bufferGeometry>
      <pointsMaterial size={.035} transparent opacity={.84} color="#daefff" depthWrite={false}/>
    </points>
  </>;
}

import {useFrame} from "@react-three/fiber";
import {useEffect,useMemo,useRef} from "react";
import * as THREE from "three";
import {GOLDEN_ANGLE,INV_PHI} from "./wilds-natural-form";
import {dreamLandscape} from "./dream-landscape";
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
  for(int i=0;i<4;i++){n+=w*noise(p);p=m*p+8.;w*=.49;}
  return n;
}
uniform vec4 planet,relief,weather,orbit,rock;
uniform vec3 dusk;
float profile(float x,float seed){
  float hill=noise(vec2(x,seed));
  float crag=1.-abs(fract(x*3.+hill)*2.-1.);
  return mix(hill+.16*noise(vec2(x*6.,seed)),crag*crag+.26*hill,relief.w);
}
void main(){
  vec2 p=(pos-.5)*vec2(aspect,1.)+drift*.024;
  float horizon=relief.x;
  vec2 q=p*(rock.y+breath*.105)+vec2(time*.015,phase);
  float n=cloud(q);
  float wave=cloud(q*1.45+vec2(n*1.8,-time*.026));
  float lane=abs(p.y-.13-p.x*(.32+.43*sin(phase))+.3*(n-.5));
  vec3 c=dusk+vec3(.09,.045,.16)*n;
  c+=(tint*.68+vec3(.19,.09,.23))*wave*wave*exp(-lane*4.4)*2.25;
  c+=vec3(.16,.47,.82)*n*n*n*exp(-abs(lane-.18)*12.);
  c+=vec3(.84,.45,.95)*exp(-lane*18.)*wave*wave*wave;
  float curtain=.17+.12*sin(8.*p.x+phase+time*(.15+.24*weather.x))+.053*sin(17.*p.x+phase);
  c+=weather.y*vec3(.21,1.,.73)*exp(-abs(p.y-curtain)*9.)*
    (.25+noise(vec2(p.x*75.+phase+time*.25,p.y*2.)));
  for(int i=0;i<2;i++){
    vec2 cells=p*(i==0?82.:196.)+phase;float h=hash(floor(cells));
    vec2 point=fract(cells)-vec2(.23+.5*h,.44+.28*sin(h*85.));
    c+=smoothstep(.91,1.,h)*exp(-dot(point,point)*(i==0?138.:46.))*(.74+.26*sin(time*1.7+h*100.));
  }
  float unit=min(aspect,.88);
  vec2 center=planet.xy*vec2(unit,1.);
  float radius=planet.z*unit;
  vec2 v=(p-center)/radius;
  float ct=cos(planet.w),st=sin(planet.w);
  v=mat2(ct,st,-st,ct)*v;
  float d=length(v);
  float band=length(v*vec2(1.,4.8));
  vec3 ring=mix(vec3(.97,.78,.62),daylight,.46)*(.67+.27*sin(113.*band))*(smoothstep(1.26,1.28,band)-smoothstep(1.77,1.8,band));
  ring+=vec3(.95,.87,1.)*exp(-abs(band-1.91)*136.);
  c+=tint*(.42+weather.z)*exp(-abs(d-1.)*3.);
  if(d<1.){
    vec3 normal=vec3(v,sqrt(1.-d*d));
    float lit=smoothstep(-.38,.88,dot(normal,vec3(cos(orbit.x),sin(orbit.x),rock.z*.64)));
    float gas=noise(vec2(v.x*1.8+phase,v.y*(9.+rock.w)+n*1.6));
    float cracks=abs(gas-.5);
    vec3 body=mix(tint,daylight*.75+.25,gas);
    body+=weather.w*vec3(1.,.26,.04)*exp(-cracks*24.);
    c=mix(dusk*.72,body,lit*(1.-weather.z));
    c+=mix(tint,vec3(1.),.4)*pow(d,18.)*(.24+lit*.54);
  }
  if(d>=1.||v.y<0.)c+=ring*.74*orbit.y;
  c+=weather.z*vec3(1.,.76,.55)*exp(-abs(d-1.025)*66.);
  for(int i=0;i<3;i++){
    float index=float(i);
    vec2 moon=vec2(-center.x+unit*(index-1.)*.118,.25-index*.054+.045*sin(orbit.w+index));
    vec2 m=(p-moon)/(unit*(.056-index*.014));
    float md=length(m);
    vec3 pearl=mix(dusk,daylight,smoothstep(.16,.97,dot(m,vec2(cos(orbit.x),sin(orbit.x)))));
    float amount=clamp(orbit.z-index,0.,1.);
    c=mix(c,pearl,(1.-smoothstep(.94,1.,md))*amount);
    c+=daylight*.32*exp(-abs(md-1.)*6.)*amount;
  }
  float height=p.y-horizon;
  float distanceX=p.x-center.x;
  c+=mix(tint,vec3(1.,.61,.31),weather.w)*.56*exp(-abs(height)*7.);
  float x=p.x*rock.x+phase+drift.x*.045;
  for(int i=0;i<2;i++){
    float layer=float(i);
    float h=profile(x*(2.+layer)+layer*5.+time*.009,phase+layer);
    float ridge=height-relief.y*(h-.14*layer);
    vec3 land=mix(dusk*.8,tint,.22-.15*layer)+.08*wave;
    land+=vec3(1.,.23,.05)*weather.w*exp(-abs(ridge)*115.);
    c=mix(c,land,1.-smoothstep(-.002,.002,ridge));
  }
  if(height<0.){
    float ripple=noise(vec2(x*3.,height*132.+time*.94));
    float beam=exp(-abs(distanceX+.12*(ripple-.5))*10.);
    vec3 sea=mix(dusk,tint,.5*exp(height*6.));
    sea+=mix(tint,vec3(1.,.6,.24),weather.w)*beam*(.18+1.6*ripple*ripple);
    sea+=tint*.44*exp(height*115.);
    c=mix(c,sea,relief.z*smoothstep(0.,.005,-height));
  }
  c+=flash*.24*tint+breath*.03*tint;
  c*=1.-.36*smoothstep(.22,.76,length(pos-.5));
  gl_FragColor=vec4(c,1.);
}`;
const colors=["#419eff","#ff663e","#cb4bff","#36e4b9","#ff59aa","#ffab26"].map(v=>new THREE.Color(v));
function view(f:Flight,a=dreamLandscape(f)){
  const tint=colors[f.realm]!.clone().offsetHSL(a.hue,0,0);
  return {
    planet:new THREE.Vector4(a.x,a.y,a.radius,a.tilt),
    relief:new THREE.Vector4(a.horizon,a.peaks,a.water,a.spires),
    weather:new THREE.Vector4(a.current,a.veil,a.eclipse,a.heat),
    orbit:new THREE.Vector4(a.lightAngle,a.rings,a.moons,a.starAngle),
    rock:new THREE.Vector4(a.roughness,a.scale,a.stripe,a.facets),
    dusk:tint.clone().multiplyScalar(.085).addScalar(.012),
    tint
  };
}
export function DreamSky({flight:f}:{flight:Flight}) {
  const material=useRef<THREE.ShaderMaterial>(null);
  const sky=useMemo(()=>{
    const seed=dreamLandscape(f);
    const target=view(f,seed);
    const positions=new Float32Array(1200*3);
    for(let i=0;i<positions.length;i++)positions[i]=Math.sin(i*713.61+Math.sin(i*12.3+seed.offset)*400)*18;
    return {id:f.landscape,target,positions,uniforms:{
      planet:{value:target.planet.clone()},relief:{value:target.relief.clone()},weather:{value:target.weather.clone()},
      orbit:{value:target.orbit.clone()},rock:{value:target.rock.clone()},dusk:{value:target.dusk.clone()},
      phase:{value:seed.offset},breath:{value:0},time:{value:0},aspect:{value:1},flash:{value:0},
      daylight:{value:new THREE.Color(f.sky.light)},tint:{value:target.tint.clone()},drift:{value:new THREE.Vector2()}
    }};
  },[f]);
  const stars=useRef<THREE.Points>(null);
  // Keep the 1,200 positions resident. The vertex shader wraps the same
  // star tunnel from a single travel distance instead of uploading it anew.
  const starField=useMemo(()=>{
    const distance={value:0};
    const material=new THREE.PointsMaterial({size:.035,transparent:true,opacity:.84,color:"#daefff",depthWrite:false});
    material.onBeforeCompile=shader=>{
      shader.uniforms.travel=distance;
      shader.vertexShader="uniform float travel;\n"+shader.vertexShader.replace("#include <begin_vertex>",
        "vec3 transformed=position; transformed.z=7.5-mod(7.5-position.z-travel,35.);");
    };
    return {material,distance};
  },[]);
  useEffect(()=>()=>starField.material.dispose(),[starField]);
  const ark=useMemo(()=>new THREE.Color(),[]);
  useFrame(({size},delta)=>{
    const dt=Math.min(.08,delta);
    if(sky.id!==f.landscape){
      sky.id=f.landscape;
      sky.target=view(f);
    }
    const uniforms=material.current!.uniforms, target=sky.target;
    const ease=1-Math.exp(-dt*2.2);
    uniforms.planet.value.lerp(target.planet,ease);
    uniforms.relief.value.lerp(target.relief,ease);
    uniforms.weather.value.lerp(target.weather,ease);
    uniforms.orbit.value.lerp(target.orbit,ease);
    uniforms.rock.value.lerp(target.rock,ease);
    uniforms.dusk.value.lerp(target.dusk,ease);
    uniforms.aspect.value=size.width/size.height;
    uniforms.time.value+=dt;
    uniforms.daylight.value.lerp(ark.set(f.sky.light),dt);
    uniforms.breath.value+=(f.breath-uniforms.breath.value)*Math.min(1,dt*14);
    uniforms.tint.value.lerp(target.tint,ease);
    uniforms.tint.value.lerp(ark.set(f.sky.color),dt*.58);
    uniforms.drift.value.set(f.x,f.y);
    uniforms.flash.value=f.burst*f.burst;
    const points=stars.current!;
    points.rotation.z+=dt*(.019+f.burst*.09);
    const travel=dt*(3+f.realm*1.2+f.burst*22+f.shield*3+f.perfect*9);
    starField.distance.value=(starField.distance.value+travel)%35;
  });
  return <>
    <mesh frustumCulled={false} renderOrder={-10}>
      <planeGeometry args={[2,2]}/>
      <shaderMaterial ref={material} uniforms={sky.uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader} depthWrite={false}/>
    </mesh>
    <DriftIslands flight={f} skyState={sky}/>
    <points ref={stars} material={starField.material} frustumCulled={false}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[sky.positions,3]}/></bufferGeometry>

    </points>
  </>;
}
// Perspective landmarks outside the pilot's path. One reusable draw for
// the whole field. Each cluster narrows to a point before it wraps.
function DriftIslands({flight:f,skyState}:{flight:Flight;skyState:{target:ReturnType<typeof view>}}){
  const islands=useRef<THREE.InstancedMesh>(null);
  const state=useMemo(()=>({
    dummy:new THREE.Object3D(),hue:new THREE.Color(),
    length:0,shape:0,angle:0,first:true
  }),[]);
  useFrame(({viewport},delta)=>{
    const mesh=islands.current!,dt=Math.min(.08,delta);
    const {dummy}=state,sky=skyState.target;
    const ease=state.first?1:1-Math.exp(-dt*2);
    state.first=false;
    state.shape+=(sky.relief.w+sky.weather.y*.65+sky.weather.w*.28-state.shape)*ease;
    state.angle+=(sky.orbit.w-state.angle)*ease;
    state.hue.lerp(sky.tint,ease);
    if(mesh.material instanceof THREE.MeshStandardMaterial)mesh.material.color.copy(state.hue);
    state.length=(state.length+dt*(.052+f.burst*.09+f.perfect*.05))%1;
    for(let i=0;i<20;i++){
      const t=(i*INV_PHI+state.length)%1;
      const depth=4.9-t*3.4,side=i%2?1:-1;
      const h=Math.min(viewport.width,viewport.height)*.5;
      const a=i*GOLDEN_ANGLE+state.angle;
      const radius=h*Math.min(1,t*9,(1-t)*8)*(.19+.11*Math.sin(a));
      // Keep the near edge at the periphery, even in portrait.
      dummy.position.set(side*viewport.width*(.382+.2*t)*depth-f.x*h*.12,
        viewport.height*(-.26+.19*Math.sin(a*2.4)+.023*Math.cos(f.elapsed*.52+i))*depth-f.y*h*.15,
        8*(1-depth));
      dummy.rotation.set(.12*Math.sin(a),a+f.elapsed*.07,.26*Math.cos(a));
      dummy.scale.set(radius*(1.5-state.shape),radius*(.58+state.shape*3.7),radius);
      dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  });
  return <instancedMesh ref={islands} args={[undefined,undefined,20]} frustumCulled={false}>
    <icosahedronGeometry args={[1,0]}/><meshStandardMaterial flatShading roughness={.68}/>
  </instancedMesh>;
}

import { Float16BufferAttribute, type MeshStandardMaterial } from 'three';
import type { CreationChunk } from './compiler';

export const creationTile=1.8;

// Four bytes per vertex for face coordinates and extents. Quantized dimensions
// are for finish detail only. The signed buffers never change.
export function creationSurfaceAttributes(chunk: Pick<CreationChunk,'positions'|'normals'|'materials'>,uv:Float32Array) {
  const {positions,normals}=chunk;
  const finish=new Uint8Array(positions.length/3*4);

  for(const {start,count,material} of chunk.materials){
    const timber=material==='timber';
    for(let v=start;v<start+count;v+=3){
      const i=v*3;
      // On cylindrical handles run the grain down the shaft. Sample one
      // uninterrupted strip of the deck scan rather than painting tiny planks.
      if(timber && normals[i+1]===0 && normals[i+4]===0 && normals[i+7]===0 &&
        (normals[i]!==normals[i+3] || normals[i]!==normals[i+6] || normals[i+2]!==normals[i+5] || normals[i+2]!==normals[i+8])){
        for(let j=v;j<v+3;j++){
          uv[j*2]=positions[j*3+1]*1.4;
          uv[j*2+1]=.074+normals[j*3]*.043;
        }
        continue;
      }
      // Only decorate pairs of flat triangles sharing the compiler's first
      // corner. Curved forms, end caps and custom topology retain metric UVs.
      if(v+6>start+count || positions[i]!==positions[i+9] || positions[i+1]!==positions[i+10] ||
        positions[i+2]!==positions[i+11])continue;
      let uMin=Infinity,vMin=Infinity,uMax=-Infinity,vMax=-Infinity,flat=true;
      for(let j=v;j<v+6;j++){
        if(normals[j*3]!==normals[i]||normals[j*3+1]!==normals[i+1]||normals[j*3+2]!==normals[i+2]){flat=false;break;}
        uMin=Math.min(uMin,uv[j*2]);uMax=Math.max(uMax,uv[j*2]);
        vMin=Math.min(vMin,uv[j*2+1]);vMax=Math.max(vMax,uv[j*2+1]);
      }
      const w=uMax-uMin,h=vMax-vMin;
      if(!flat||w<.001||h<.001)continue;
      let corners=0;
      for(let j=v;j<v+6;j++){
        const x=(uv[j*2]-uMin)/w,y=(uv[j*2+1]-vMin)/h;
        if(Math.abs(Math.round(x)-x)>.01||Math.abs(Math.round(y)-y)>.01){corners=0;break;}
        corners|=1<<(Math.round(x)+2*Math.round(y));
      }
      if(corners!==15)continue;
      const width=Math.min(255,Math.max(1,Math.round(w*16))),height=Math.min(255,Math.max(1,Math.round(h*16)));
      // Map both rails and posts along the grain. Offset adjacent cuts
      // within a plank, without extra textures, shader passes or attributes.
      const narrow=timber && Math.min(w,h)<.36 && Math.max(w,h)>.36;
      const strip=narrow ? .014 + .15*((v/6|0)%6) : 0;
      for(let j=v;j<v+6;j++){
        const x=uv[j*2]-uMin,y=uv[j*2+1]-vMin;
        finish[j*4]=x>w*.5?255:0;finish[j*4+1]=y>h*.5?255:0;
        finish[j*4+2]=width;finish[j*4+3]=height;
        if(narrow){
          uv[j*2]=h>w?y:x;
          uv[j*2+1]=strip+(h>w?x/w:y/h)*.116;
        }
      }
      v+=3;
    }
  }
  // Each texture repeats at 1.8 m. Remove whole repeats per triangle before
  // packing, preserving gradients even far from the origin. UV + finish still
  // cost eight bytes together and both admitted buffers stay reference-identical.
  const packed=new Float16BufferAttribute(uv.length,2);
  for(let i=0;i<uv.length;i+=6){
    const x=Math.round(uv[i]/creationTile)*creationTile;
    const y=Math.round(uv[i+1]/creationTile)*creationTile;
    for(let j=i;j<i+6;j+=2)packed.setXY(j/2,uv[j]-x,uv[j+1]-y);
  }
  return {packed,finish};
}

// Reuse the standard lighting, shadows, roughness and tangent normal maps.
// Metric joinery and mortar fade below pixel scale without an overlay mesh.
export function applyCreationFinish(material:MeshStandardMaterial,surface:'timber'|'stone'|'hay'){
  material.customProgramCacheKey=()=> 'wildz-finish-v3-'+surface;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec4 finish; varying vec4 vFinish;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vFinish = vec4(finish.xy, finish.zw * (255.0 / 16.0));
      // Distinguish decking, lids and horizontal caps from framed walls
      // without allocating another varying or changing signed mesh data.
      if (abs(normal.y) > 0.99) vFinish.z = -vFinish.z;
    `);
    shader.fragmentShader='varying vec4 vFinish;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec2 extent = abs(vFinish.zw);
      vec2 localFace = vFinish.xy * extent;
      vec2 border = min(localFace, extent-localFace);
      float edgeDist = min(border.x,border.y);
      float pixelSize = max(0.001, max(fwidth(localFace.x),fwidth(localFace.y)));
      float detail = 1.0 - smoothstep(0.02,0.10,pixelSize);
      float onPanel = step(0.01,extent.x);
      float edgeLight = 1.0-smoothstep(0.0,0.009+pixelSize,edgeDist);
      ${surface==='timber'?timber:surface==='stone'?stone:hay}
      diffuseColor.rgb *= 1.0+onPanel*detail*(0.28*edgeLight-0.13*(1.0-smoothstep(0.005,0.032,edgeDist)));
    `);
  };
}

const timber=`
  float luminanceWood = dot(diffuseColor.rgb, vec3(0.30,0.60,0.10));
  diffuseColor.rgb = mix(diffuseColor.rgb,vec3(luminanceWood),0.48)*vec3(1.18,1.14,1.00);
  // Tall panels have a sill, uprights and a shadow just beneath the header.
  if(vFinish.z < 0.0 && min(extent.x,extent.y)>0.36){
    // Wide boards on exposed horizontal faces. Stagger the end joints
    // across adjacent courses and soften small cuts below pixel scale.
    float row = floor(localFace.y/0.18);
    float offset = fract(row*0.618034+0.37);
    vec2 cut = vec2(localFace.x+offset*2.24,localFace.y);
    vec2 jointDist = (0.5-abs(fract(cut/vec2(2.24,0.18))-0.5))*vec2(2.24,0.18);
    float edge = min(jointDist.x,jointDist.y);
    float recess = 1.0-smoothstep(0.001,0.006+pixelSize,edge);
    float bevel = 1.0-smoothstep(0.0,0.005+pixelSize,abs(edge-0.009));
    float nail = 1.0-smoothstep(0.003,0.006+pixelSize,length(jointDist-vec2(0.034,0.026)));
    float boardTone = fract(offset+0.41*floor(cut.x/2.24))-0.5;
    diffuseColor.rgb *= 1.0+detail*(0.16*boardTone-0.48*recess+0.12*bevel-0.5*nail);
  } else if(extent.y>1.6 && extent.x>0.48){

    float frameDist = min(border.x-0.095,border.y-0.125);
    float frame = 1.0-smoothstep(-pixelSize,pixelSize,frameDist);
    float joint = 1.0-smoothstep(0.0,0.012+pixelSize,abs(frameDist));
    float peg = 1.0-smoothstep(0.011,0.016+pixelSize,length(border-vec2(0.048,0.062)));
    // Recess the board joints only inside the frame. A narrow return on
    // one side catches light, fading out before boards become subpixel.
    float board = localFace.y / 0.15;
    #ifdef USE_MAP
      // Twelve courses per 1.8m repeat. Grain and seams stay continuous
      // across the separate wall panels above and beside the doorway.
      board = vMapUv.y * 12.0;
    #endif
    float across = fract(board) * 0.15;
    float groove = 1.0 - smoothstep(0.001,0.005+pixelSize,min(across,0.15-across));
    float lip = 1.0 - smoothstep(0.0,0.004+pixelSize,abs(across-0.009));
    float tone = fract(floor(board)*0.61803)-0.5;
    diffuseColor.rgb *= 1.0 + (1.0-frame)*detail*(0.12*tone+0.09*lip-0.29*groove);
    float shade = smoothstep(0.0,0.28,border.y);
    // Contact shadow under the header, a bright rounded return at the sill.
    float reveal = 1.0-smoothstep(0.0,0.045+pixelSize,abs(frameDist));
    diffuseColor.rgb *= 1.0 + detail*(1.0-frame)*reveal*mix(0.12,-0.27,vFinish.y);
    diffuseColor.rgb *= mix(vec3(1.35,1.29,1.12),vec3(0.50,0.44,0.38),frame)
      * (0.70+0.30*shade) * (1.0-detail*(0.4*joint+0.67*peg));
  } else if(onPanel>0.0) {
    diffuseColor.rgb *= min(extent.x,extent.y)<0.36 ? vec3(0.62,0.57,0.54) : vec3(0.90,0.88,0.81);
  }
`;
const stone=`
  if(extent.x>0.55){
    vec2 course = localFace / vec2(0.62,0.29);
    course.x += mod(floor(course.y),2.0)*0.5;
    vec2 gap = (0.5-abs(fract(course)-0.5))*vec2(0.62,0.29);
    float seam = 1.0-smoothstep(0.004,0.013+pixelSize,min(gap.x,gap.y));
    float tint = fract(dot(floor(course),vec2(0.371,0.719)));
    float ridge = 1.0-smoothstep(0.014,0.033+pixelSize,0.29*(1.0-fract(course.y)));
    // Individual cut blocks pick up a warm mineral tint and a darker
    // recessed lower edge without another texture lookup.
    float foot = 1.0-smoothstep(0.012,0.044+pixelSize,0.29*fract(course.y));
    diffuseColor.rgb *= 1.0+detail*(vec3(0.11,0.025,-0.07)*(tint-0.5)-0.18*foot);
    diffuseColor.rgb *= vec3(0.59,0.63,0.65) * (1.0+detail*(0.26*(tint-0.5)-0.48*seam+0.13*(1.0-seam)*ridge));
  }
`;
const hay=`
  diffuseColor.rgb *= 1.0 - 0.21 * onPanel * (1.0-smoothstep(0.02,0.06,edgeDist));
`;

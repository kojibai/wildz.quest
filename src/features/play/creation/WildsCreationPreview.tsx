'use client';
import { memo, useEffect, useMemo, useRef } from 'react';
import type { CreationDefinition, CreationPoint, CreationPose } from './types';
import type { CreationChunk, CreationDraftGeometry } from './compiler';
import { creationPreviewPages, creationPreviewTransform, type CreationPreview } from './preview';
import { createCreationRenderGeometry } from './render-geometry';
import { useFrame, useThree } from '@react-three/fiber';
import { type createCreationMaterialLibrary, creationSceneMaterials, prepareCreationSurface } from './material-library';
import { creationKitFit, type CreationKitFit } from './creation-kit';
import { CreationKitMesh, useCreationKitModel } from './CreationKitMesh';
function Page({chunk,library,loadMaps=true}:{chunk:CreationChunk;library:ReturnType<typeof createCreationMaterialLibrary>;loadMaps?:boolean}) {
 const geometry=useMemo(()=>createCreationRenderGeometry(chunk),[chunk]);
 const materials=useMemo(()=>chunk.materials.map(m=>{
   return library.material(m.material);
 }),[chunk,library]);
 useEffect(()=>{if(loadMaps)chunk.materials.forEach(m=>{void library.load(m.material);});},[chunk,library,loadMaps]);
 useEffect(()=>()=>geometry.dispose(),[geometry]);
 return <mesh geometry={geometry} material={materials} receiveShadow raycast={()=>{}}/>;
}
export default function WildsCreationPreview({preview,viewer,resolution}:{preview:CreationPreview;viewer?:CreationPoint;resolution?:256|512}) {
 const {position}=preview.pose;
 return <>
  <WildsCreationDraftMesh resolution={resolution} geometry={preview.plan} pose={preview.pose} definition={preview.definition} viewer={viewer}/>
  {preview.saving&&<mesh name="creation-saving-marker" position={[position.x-(viewer?.x??0),position.y-(viewer?.y??0)+.04,position.z-(viewer?.z??0)]} rotation={[-Math.PI/2,0,0]} raycast={()=>{}}>
   <ringGeometry args={[.72,.77,24]}/><meshBasicMaterial color="#f2cf86" transparent opacity={.85} depthWrite={false}/>
  </mesh>}
 </>;
}
export function useCreationRenderMaterials(resolution:256|512=256) {
 const gl=useThree(state=>state.gl);
 const lease=useMemo(()=>creationSceneMaterials(gl,resolution),[gl,resolution]);
 useEffect(()=>lease.retain(),[lease]);
 useFrame(()=>lease.paint());
 return lease.library;
}
const surfaces = ['timber', 'stone', 'hay'] as const;

// Start only while the editor owns the scene. Spread the three variants
// over separate display frames and let preview/placement reuse this lease.
export function CreationSurfacePreparation({resolution=256}:{resolution?:256|512}) {
 const library = useCreationRenderMaterials(resolution);
 const progress = useRef({library, index:0});
 useFrame(({gl,scene,camera})=>{
   if(progress.current.library!==library)progress.current={library,index:0};
   const surface=surfaces[progress.current.index];
   if(!surface || gl.getContext().isContextLost())return;
   try{
     if(prepareCreationSurface(gl,scene,camera,library,surface))progress.current.index++;
   }catch{
     // Preparation is optional. Leave normal material admission and drawing intact.
     progress.current.index=surfaces.length;
   }
 });
 return null;
}

export function WildsCreationRenderPages({chunks,library}:{chunks:readonly CreationChunk[];library:ReturnType<typeof createCreationMaterialLibrary>}) {
 return <>{chunks.map(chunk=><Page key={chunk.id} chunk={chunk} library={library}/>)}</>;
}
const PreviewPage = memo(function PreviewPage({chunk,library,fit}:{chunk:CreationChunk;library:ReturnType<typeof createCreationMaterialLibrary>;fit?:CreationKitFit}) {
 const {model,useFallbackMaterials}=useCreationKitModel(fit?.model);
 return fit&&model?<CreationKitMesh fit={fit} model={model} shadow={false}/>:<Page chunk={chunk} library={library} loadMaps={useFallbackMaterials}/>;
});

export function WildsCreationDraftMesh({geometry,pose,viewer,definition,resolution}:{resolution?:256|512;geometry:CreationDraftGeometry;pose:CreationPose;viewer?:CreationPoint;definition?:CreationDefinition}) {
 const library=useCreationRenderMaterials(resolution);
 // Ghosts have no collision/use authority. Large world residency is qualified separately.
 const pages=useMemo(()=>creationPreviewPages(geometry.chunks).map(chunk=>({chunk,fit:creationKitFit(definition,chunk)})),[geometry,definition]);
 const transform=creationPreviewTransform({plan:geometry,pose},viewer);
 return <group position={transform.position} rotation={[0,transform.yaw,0]} name="creation-nonphysical-preview">{pages.map(({chunk,fit})=><PreviewPage key={chunk.id} chunk={chunk} library={library} fit={fit}/>)}</group>;
}

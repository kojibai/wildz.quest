'use client';
import { memo, useEffect, useMemo } from 'react';
import type { CreationDefinition, CreationPoint, CreationPose } from './types';
import type { CreationChunk, CreationDraftGeometry } from './compiler';
import { creationPreviewTransform, type CreationPreview } from './preview';
import { createCreationRenderGeometry } from './render-geometry';
import { createCreationMaterialLibrary } from './material-library';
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
export default function WildsCreationPreview({preview,viewer}:{preview:CreationPreview;viewer?:CreationPoint}) {
 const {position}=preview.pose;
 return <>
  <WildsCreationDraftMesh geometry={preview.plan} pose={preview.pose} definition={preview.definition} viewer={viewer}/>
  {preview.saving&&<mesh name="creation-saving-marker" position={[position.x-(viewer?.x??0),position.y-(viewer?.y??0)+.04,position.z-(viewer?.z??0)]} rotation={[-Math.PI/2,0,0]} raycast={()=>{}}>
   <ringGeometry args={[.72,.77,24]}/><meshBasicMaterial color="#f2cf86" transparent opacity={.85} depthWrite={false}/>
  </mesh>}
 </>;
}
export function useCreationRenderMaterials() {
 const lease=useMemo(()=>({epoch:0,library:createCreationMaterialLibrary({resolution:256,anisotropy:1})}),[]);
 useEffect(()=>{const epoch=++lease.epoch;return()=>{queueMicrotask(()=>{if(lease.epoch===epoch)lease.library.dispose();});};},[lease]);
 return lease.library;
}
export function WildsCreationRenderPages({chunks,library}:{chunks:readonly CreationChunk[];library:ReturnType<typeof createCreationMaterialLibrary>}) {
 return <>{chunks.map(chunk=><Page key={chunk.id} chunk={chunk} library={library}/>)}</>;
}
const PreviewPage = memo(function PreviewPage({chunk,library,fit}:{chunk:CreationChunk;library:ReturnType<typeof createCreationMaterialLibrary>;fit?:CreationKitFit}) {
 const {model,useFallbackMaterials}=useCreationKitModel(fit?.model);
 return fit&&model?<CreationKitMesh fit={fit} model={model} shadow={false}/>:<Page chunk={chunk} library={library} loadMaps={useFallbackMaterials}/>;
});

export function WildsCreationDraftMesh({geometry,pose,viewer,definition}:{geometry:CreationDraftGeometry;pose:CreationPose;viewer?:CreationPoint;definition?:CreationDefinition}) {
 const library=useCreationRenderMaterials();
 // Ghosts have no collision/use authority. Large world residency is qualified separately.
 const pages=useMemo(()=>{let vertices=0;return geometry.chunks.filter(chunk=>{vertices+=chunk.positions.length/3;return vertices<=48000;}).slice(0,2).map(chunk=>({chunk,fit:creationKitFit(definition,chunk)}));},[geometry,definition]);
 const transform=creationPreviewTransform({plan:geometry,pose},viewer);
 return <group position={transform.position} rotation={[0,transform.yaw,0]} name="creation-nonphysical-preview">{pages.map(({chunk,fit})=><PreviewPage key={chunk.id} chunk={chunk} library={library} fit={fit}/>)}</group>;
}

import type { CreationPlan } from './compiler';
import type { CreationDefinition, CreationPoint, CreationPose } from './types';
export type CreationPreview=Readonly<{plan:CreationPlan;pose:CreationPose;definition?:CreationDefinition;saving?:true;physical:false;writes:0}>;
export function createCreationPreview(plan:CreationPlan,pose:CreationPose=plan.pose,definition?:CreationDefinition,saving=false):CreationPreview {return {plan,pose,...(definition?.digest===plan.definitionDigest?{definition}:{}),...(saving?{saving:true as const}:{}),physical:false,writes:0};}
/** Absolute world buffers share the scene's player/elevation origin. */
export function creationSceneOffset(viewer:CreationPoint):[number,number,number] {return [-viewer.x,-viewer.y,-viewer.z];}
export function creationPreviewTransform(preview:{plan:Pick<CreationPlan,'pose'>;pose:CreationPose},viewer:CreationPoint={x:0,y:0,z:0}) {
 const yaw=preview.pose.yaw-preview.plan.pose.yaw,c=Math.cos(yaw),s=Math.sin(yaw),origin=preview.plan.pose.position,target=preview.pose.position;
 return {yaw,position:[target.x-c*origin.x-s*origin.z-viewer.x,target.y-origin.y-viewer.y,target.z+s*origin.x-c*origin.z-viewer.z] as [number,number,number]};
}

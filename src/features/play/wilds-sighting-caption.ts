// A one-frame request from the shutter. No scene, image or explorer is
// retained after capture. This is a caption suggestion, never a proof.
export type SightingCaption={name?:string};
export const shutterRequests=new WeakMap<HTMLCanvasElement,SightingCaption>();

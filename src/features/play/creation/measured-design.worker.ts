import { measureDesign, renderDesignSheet, type DesignRequest } from './measured-design';
import { reviewParts, partsCsv } from './design-parts';
import { assembly3mf } from './design-3mf';

export type ReviewFiles = {html:string;csv?:string;model?:Uint8Array;warning?:string};
const scope=self as unknown as {onmessage:(event:MessageEvent<DesignRequest>)=>void;postMessage:(value:ReviewFiles|null)=>void};
scope.onmessage=({data})=>{
  try {
    const design=measureDesign(data),review=reviewParts(design);
    const files:ReviewFiles={html:renderDesignSheet(data,design,review)};
    if(review.errors.length)files.warning='Resolve dimension errors before exporting parts.';
    else {
      files.csv=partsCsv(review,data.plan.digest);
      try { files.model=assembly3mf(review,data.plan.digest); }
      catch { files.warning='3MF unavailable. Check mesh closure, dimensions and model size.'; }
    }
    scope.postMessage(files);
  } catch { scope.postMessage(null); }
};

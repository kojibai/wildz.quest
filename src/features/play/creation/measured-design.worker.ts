import { measureDesign, renderDesignSheet, type DesignRequest } from './measured-design';
import { reviewParts, partsCsv } from './design-parts';
import { workshopArchive } from './design-workshop';
import { assembly3mf } from './design-3mf';

export type ReviewFiles = {html:string;csv?:string;model?:Uint8Array;workshop?:Uint8Array;warning?:string};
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
      try { files.workshop=workshopArchive(review,{html:files.html,csv:files.csv,model:files.model},data.plan.digest); }
      catch { files.warning=[files.warning,'Workshop ZIP unavailable. Check profile count and dimensions.'].filter(Boolean).join(' '); }
    }
    scope.postMessage(files);
  } catch { scope.postMessage(null); }
};

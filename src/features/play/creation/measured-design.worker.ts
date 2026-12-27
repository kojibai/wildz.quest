import { designSheet, type DesignRequest } from './measured-design';
const scope=self as unknown as {onmessage:(event:MessageEvent<DesignRequest>)=>void;postMessage:(value:string|null)=>void};
scope.onmessage=({data})=>{
  try { scope.postMessage(designSheet(data)); }
  catch { scope.postMessage(null); }
};

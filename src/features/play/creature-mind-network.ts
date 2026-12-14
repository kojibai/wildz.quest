type Link = {saveData?:boolean; effectiveType?:string; type?:string};
export function allowMindTransfer(link?: Link) {
  return !link?.saveData && link?.type !== "cellular" && !/2g/.test(link?.effectiveType ?? "");
}


// WebLLM starts four independent download loops. Limit the transient
// response + SHA-256 working set to one download at a time and yield between
// shards. WebLLM still owns the only IndexedDB copy and all cache hits.
export function pacedModelFetch(fetchOne:typeof fetch, pauseMs=1500):typeof fetch {
  let tail=Promise.resolve();
  return (input,init)=>{
    const task=tail.then(()=>{
      init?.signal?.throwIfAborted();
      return fetchOne(input,init);
    });
    const url=typeof input==="string"?input:input instanceof URL?input.href:input.url;
    tail=task.then(()=>url.endsWith(".bin") ? new Promise<void>(done=>setTimeout(done,pauseMs)) : undefined,()=>undefined);
    return task;
  };
}

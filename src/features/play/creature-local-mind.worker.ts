import {allowMindTransfer, pacedModelFetch} from "./creature-mind-network";
import {createReceizLocalModel} from "../../../vendor/coherent/local-ai/index.js";
import {CreateMLCEngine, prebuiltAppConfig} from "@mlc-ai/web-llm";
import release from "../../../vendor/coherent/release.json";
import { pinPlainProofData } from "./immutable-proof-data";
import type { MindDispatch } from "./creature-mind-runtime";
import { createCreatureMind, type MindInput, type MindResponse } from "./creature-local-mind";

// Receiz Business Coherent 2 catalog. Keep the local-ai IndexedDB backend:
// cache misses pass through this worker's digest check before persistence.
const base = "https://coherent.receiz.com/models/coherent/resolve/v2.0.0/q4f16_1/";
const fetchAsset = self.fetch.bind(self);
self.fetch = pacedModelFetch(async (input,init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const file = url.href.slice(base.length);
  if (!url.href.startsWith(base) || !Object.hasOwn(release.sha256,file)) throw Error("coherent_unknown_asset");
  const network = navigator as Navigator & {connection?: Parameters<typeof allowMindTransfer>[0]};
  if (!navigator.onLine || !allowMindTransfer(network.connection)) throw Error("coherent_cache_only");
  const storage = await navigator.storage?.estimate?.();
  if (storage?.quota && storage.quota-(storage.usage ?? 0)<160_000_000) throw Error("coherent_storage_low");
  const response = await fetchAsset(url.href,{method:"GET",credentials:"omit",redirect:"error",cache:"no-store",
    referrerPolicy:"no-referrer",signal:init?.signal ?? (input instanceof Request ? input.signal : undefined)});
  if (!response.ok) throw Error("coherent_asset_unavailable:"+file+":"+response.status);
  const bytes = await response.arrayBuffer();
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  if (hash !== release.sha256[file as keyof typeof release.sha256]) throw Error("coherent_asset_mismatch:"+file);
  return new Response(bytes,{headers:{"Content-Type":response.headers.get("Content-Type") || "application/octet-stream","Content-Length":String(bytes.byteLength)}});
});
const send = (value: MindResponse) => self.postMessage(value);
const model = createReceizLocalModel({load:async()=>{
  const stock = prebuiltAppConfig.model_list.find(item=>item.model_id === release.baseEngine);
  if (!stock) throw Error("coherent_catalog_missing");
  return {CreateMLCEngine,prebuiltAppConfig:{...prebuiltAppConfig,model_list:[
    {...stock,model_id:release.engine,model:base,model_lib:base+"model.wasm"}
  ]}};
}});
let active: {id:number; controller:AbortController} | undefined;
let running = Promise.resolve();
const thinkWithCreature=createCreatureMind();
let source:{id:number;asset:MindInput["asset"];owner:string}|undefined;
self.onmessage = ({data}:MessageEvent<MindDispatch>)=>{
  if ("cancel" in data) {
    if (data.cancel === active?.id) active.controller.abort();
    return;
  }
  const {id} = data;
  let input:MindInput;
  if ("reuse" in data) {
    if (!source || source.id!==data.reuse || source.owner!==data.input.owner) {send({id});return;}
    input={...data.input,asset:source.asset};
  } else {
    input=data.input;
    // Pin only the private structured clone. readSubject still verifies
    // this card before any lookup, including after a canceled first ask.
    pinPlainProofData(input.asset);
    source={id,asset:input.asset,owner:input.owner};
  }
  active?.controller.abort();
  const controller = new AbortController();
  active = {id,controller};
  const {signal} = controller;
  running = running.then(async()=>{
    if (signal.aborted) return;
    try {
      const decision = await thinkWithCreature(input,async messages=>{
        let text = "";
        let previewed=false;
        for await (const chunk of model.stream({messages,signal,maxTokens:64,temperature:.68})) {
          text += chunk;
          // At most one private head start for an audible conversation.
          // The complete response still has to finish and pass admission.
          if (!previewed && data.preview && !signal.aborted && text.length>72 && /[.!?]\s/.test(text)) {
            previewed=true;
            send({id,preview:text.slice(0,128)});
          }
        }
        return text;
      });
      if (!signal.aborted) send({id,decision});
    } catch {
      if (!signal.aborted) send({id});
    } finally {
      if (active?.id === id) active = undefined;
    }
  });
};
void model.warm({modelIds:[release.engine],onProgress:report=>send({progress:report.progress})})
  .then(()=>send({status:"ready"}),()=>send({status:"failed"}));

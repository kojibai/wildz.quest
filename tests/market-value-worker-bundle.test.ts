import assert from 'node:assert/strict';
import {test} from 'node:test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

test('production value and wallet workers keep their SDK dependencies in their own runtimes rather than page-only shared chunks',async()=>{
 const config=(await import(pathToFileURL(resolve('next.config.mjs')).href)).default;
 const make=(name:string,initial=false)=>({name,canBeInitial:()=>initial});
 const original=(chunk:{name:string})=>chunk.name!=='page-excluded';
 const optimization={splitChunks:{chunks:original,cacheGroups:{default:{chunks:'all'},lazy:{chunks:'async'},disabled:false}}};
 const configured={optimization,plugins:[],resolve:{},module:{rules:[] as {test:RegExp;loader:string}[]}};
 // The existing worker deployment plugin only constructs RuntimeModule after
 // apply; this call just inspects the real Next optimization configuration.
 config.webpack(configured,{isServer:false,webpack:{DefinePlugin:class {},NormalModuleReplacementPlugin:class {},RuntimeModule:class {}},config:{}});
 const dictionary=configured.module.rules.find(rule=>rule.test.test("/node_modules/phonemizer/dist/phonemizer.js"));
 assert.equal(dictionary?.loader, resolve("scripts/phonemizer-stream-loader.mjs"));
 assert.equal(dictionary?.test.test("/node_modules/kokoro-js/dist/kokoro.js"), false);
 const split=configured.optimization.splitChunks;
 const chunks=split.chunks as (chunk:ReturnType<typeof make>)=>boolean;
 assert.equal(chunks(make('wildz-market-value')),false);
 assert.equal(chunks(make('wildz-wallet-source')),false);
 assert.equal(chunks(make('page-excluded')),false);
 assert.equal(chunks(make('market-page')),true);
 for(const group of [split.cacheGroups.default,split.cacheGroups.lazy]){
  const admits=group.chunks as unknown as (chunk:ReturnType<typeof make>)=>boolean;
  assert.equal(admits(make('wildz-market-value')),false);
  assert.equal(admits(make('wildz-wallet-source')),false);
 }
 const asyncChunks=split.cacheGroups.lazy.chunks as unknown as (chunk:ReturnType<typeof make>)=>boolean;
 assert.equal(asyncChunks(make('another-worker')),true);
 assert.equal(asyncChunks(make('market-page',true)),false);
 assert.equal(split.cacheGroups.disabled,false);
});

test("startup sharing ignores fixture splits and preserves separate pages, lazy loads and workers", async () => {
  const { groupGameEntryModules } = await import(pathToFileURL(resolve("scripts/game-entry-chunks.mjs")).href);
  const split = { cacheGroups: {} as Record<string, {
    test: (source: object, context: object) => boolean;
    name: (source: object) => string;
  }> };
  groupGameEntryModules(split);
  const group = split.cacheGroups.wildzGame;
  function key(names: string[]) {
    const source = { type: "javascript/auto", nameForCondition: () => resolve("src/features/play/game-state.ts") };
    const chunks = names.map(name => ({ name, canBeInitial: () => name !== "lazy" }));
    return group.test(source, { chunkGraph: { getModuleChunksIterable: () => chunks } }) ? group.name(source) : null;
  }
  const common = ["app/page", "app/market/page"];
  const profile = ["app/[username]/page", "app/u/[handle]/page"];
  assert.ok(key(profile));
  assert.equal(key(profile), key(["app/test-fixtures/profile-preview/page", ...profile]));
  assert.notEqual(key(profile), key([...profile, ...common]));
  assert.equal(key([profile[0]]), null);
  assert.equal(key([...profile, "lazy"]), null);
  assert.ok(key(common));
  assert.equal(key(common), key(["app/test-fixtures/bed-rest/page", ...common.slice().reverse()]));
  assert.notEqual(key(common), key([...common, "app/claim/page"]));
  assert.equal(key(["app/claim/page"]), null);
  assert.equal(key([...common, "lazy"]), null);
  assert.equal(key([...common, "wildz-market-value"]), null);
});

test("post-split opening scripts share exact public, async and worker consumers only", async () => {
  const { compactGameScripts } = await import(pathToFileURL(resolve("scripts/game-entry-chunks.mjs")).href);
  const page = (name:string) => ({name, isInitial:()=>true});
  const game = [page("app/page"), page("app/market/page")];
  const lazy = {name:"panel", isInitial:()=>false};
  const chunk = (name:string, extras:typeof game = [], runtime="webpack", type="javascript/auto") => ({
    name, groupsIterable:[...game,...extras], canBeInitial:()=>true, hasRuntime:()=>false, runtime, type
  });
  const original = chunk("original",[lazy]);
  const fixture = chunk("fixture",[page("app/test-fixtures/bridge/page"),lazy]);
  const separate = [
    chunk("no-lazy"), chunk("different-lazy",[{...lazy}]),
    chunk("worker",[lazy],"worker"), chunk("profile",[lazy,page("app/[username]/page")]),
    chunk("styles",[lazy],"webpack","css/mini-extract"),
    {...chunk("runtime",[lazy]), hasRuntime:()=>true}, chunk("entry",[lazy])
  ];
  const chunks = new Set([original,fixture,...separate]);
  const merged: string[][] = [];
  const namedChunks = new Map([...chunks].map(value=>[value.name,value]));
  const compilation = {
    namedChunks,
    chunkGraph:{
      getNumberOfEntryModules:(value:typeof original)=>Number(value.name==="entry"),
      getChunkModulesIterable:(value:typeof original)=>[{type:value.type}],
      canChunksBeIntegrated:()=>true,
      integrateChunks:(a:typeof original,b:typeof original)=>merged.push([a.name,b.name])
    },
    hooks:{optimizeChunks:{tap:(_:unknown, fn:(input:typeof chunks)=>void)=>fn(chunks)}}
  };
  compactGameScripts().apply({hooks:{thisCompilation:{
    tap:(_:unknown, fn:(input:typeof compilation)=>void)=>fn(compilation)
  }}});
  assert.deepEqual(merged,[["original","fixture"]]);
  assert.deepEqual([...chunks],[original,...separate]);
  assert.equal(namedChunks.has("fixture"),false);
});

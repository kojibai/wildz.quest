// Run after pnpm test. Serialize the exact canonical observerMemory value,
// then give a fresh offline process a file-backed Blob under a small heap.
// No second journal, private user data or synthetic Merkle frontier.
import assert from "node:assert/strict";
import { openAsBlob } from "node:fs";
import { mkdir, mkdtemp, open, unlink, rmdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createCreatureObserverMemoryTurn } from "../.test-build/src/features/play/creature-history.js";
import { openCarriedDialogue } from "../.test-build/src/features/play/creature-dialogue-source.js";
import { canonicalPortableCardJson } from "../.test-build/src/features/play/portable-card.js";
import { initialPlayState } from "../.test-build/src/features/play/game-state.js";

globalThis.fetch = async () => { throw Error("offline"); };
const asset = initialPlayState.inventory[0];
const owner = asset.manifest.ownerReceizId;
const count = 1_000_000;
const schema = "receiz.wildz.creature_observer_memory.v1";
const began = performance.now();

if (process.argv[2] === "--prepare-webkit") {
  // Only the synthetic fixture is exposed to the isolated browser context.
  // Use the local Next compiler and the same unused Node fallbacks as the app.
  const {default:compiler} = await import("next/dist/compiled/webpack/webpack.js");
  compiler.init();
  const {webpack} = compiler;
  const dir = resolve("tmp/creature-memory-scale");
  await mkdir(dir,{recursive:true});
  await new Promise((done,reject)=>webpack({
    mode:"production", devtool:false, target:"web",
    entry:resolve(".test-build/src/features/play/creature-dialogue-source.js"),
    output:{path:dir,filename:"reader.js",library:"WildzReader",publicPath:"/"},
    plugins:[new webpack.NormalModuleReplacementPlugin(/^node:/,resource=>{resource.request=resource.request.slice(5);})],
    resolve:{fullySpecified:false,fallback:{assert:false,"assert/strict":false,crypto:false,fs:false,"fs/promises":false,path:false,test:false}},
    module:{rules:[{test:/\.js$/,resolve:{fullySpecified:false}}]},
    optimization:{minimize:false}
  }, (error,stats)=>{
    if (error || stats.hasErrors()) reject(error ?? Error(stats.toString({all:false,errors:true})));
    else done();
  }));
  const headDigest = await writeFixture(join(dir,"memory.bin"));
  await writeFile(join(dir,"binding.json"),JSON.stringify({headDigest,assetId:asset.id,owner,count}),{flag:"wx"});
  console.log("Run scripts/check-memory-pages.js with Playwright, then remove tmp/creature-memory-scale.");
} else if (process.argv[2] === "--open") {
  const blob = await openAsBlob(process.argv[3]);
  const memory = await openCarriedDialogue(blob,{assetId:asset.id,headDigest:process.argv[4],count});
  assert.equal(memory.count,count);
  assert.equal(memory.fibonacci.operationCount,count);
  assert.equal(memory.fibonacci.checkpoints.length,29);
  assert.equal(memory.merkle.leafCount,Math.ceil(count / 1024));
  console.log({bytes:blob.size,openMs:performance.now()-began,segments:memory.merkle.leafCount,
    checkpoints:memory.fibonacci.checkpoints.length});
  for (const [topic,index] of [["Moonfern",0],["Moonfern",0],["trail 499999",499999],["trail 999999",999999],["Starfern",-1]]) {
    const t = performance.now();
    const hit = await memory.recall(owner,"What did I tell you about "+topic+"?");
    assert.equal(hit?.turnId,index < 0 ? undefined : "turn:" + index);
    console.log({topic,index,ms:performance.now()-t});
  }
  console.log({peakRSSKiB:process.resourceUsage().maxRSS,heap:process.memoryUsage().heapUsed});
} else {
  const dir = await mkdtemp(join(tmpdir(),"wildz-observer-"));
  const path = join(dir,"memory.json");
  try {
    const headDigest = await writeFixture(path);
    console.log({generated:count,ms:performance.now()-began});
    const child = spawnSync(process.execPath,["--max-old-space-size=96",process.argv[1],"--open",path,headDigest],
      {stdio:"inherit"});
    if (child.error) throw child.error;
    assert.equal(child.status,0);
  } finally {
    await unlink(path);
    await rmdir(dir);
  }
}

async function writeFixture(path) {
  const start = Date.parse(asset.proof.sealedAt);
  const file = await open(path,"wx");
  const header = headDigest => canonicalPortableCardJson({schema,headDigest,turns:[]}).slice(0,-2);
  let headDigest = null;
  try {
    await file.writeFile(header(asset.proof.digest));
    let page = [];
    for (let i = 0; i < count; i++) {
      const turn = createCreatureObserverMemoryTurn({
        assetId:asset.id,turnId:"turn:"+i,observedAt:new Date(start+i*120000).toISOString(),
        ownerActorId:i===4 ? "other.player" : owner,
        userText:i===0 ? "We named our hidden garden Moonfern." : i===4 ? "My camp is called Starfern." : "Do you remember our trail "+i+"?",
        creatureText:"I remember the wind in the trees.",contextDigest:asset.proof.digest,
        previousTurnDigest:headDigest
      });
      page.push(turn);
      headDigest=turn.digest;
      if (page.length===1024 || i+1===count) {
        await file.writeFile(canonicalPortableCardJson(page).slice(1,-1)+(i+1===count ? "]}" : ","));
        page=[];
      }
    }
    await file.write(header(headDigest),0);
    return headDigest;
  } finally { await file.close(); }
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

// The release workflow runs this alongside the real cold-reopen,
// one-addition, custody, altered-source and offline round-trip tests.
test("workers cannot introduce independent card or history verifier loops",async()=>{
  const files = (await readdir("src",{recursive:true})).filter(file=>/\.worker\.tsx?$/.test(file));
  assert.ok(files.length);
  const paths = ["lib/performance/wildz-durable-save-projection.ts","lib/performance/wildz-player-state-projection.ts"];
  for(const file of new Set([...files,...paths])) {
    const source=await readFile("src/"+file,"utf8");
    assert.doesNotMatch(source,/\b(?:verifyAndAdmitWildsCard|verifyAnyWildsCard|verifyLivingCard|verifyCreatureHistory(?:Cooperatively)?)\b/,
      file+" must use the shared inventory reader for a full handoff and the existing delta reader for changes");
  }
  for(const file of [paths[0],"lib/performance/wildz-player-state-serializer.worker.ts","lib/receiz/wildz-identity-export.worker.ts"]) {
    assert.match(await readFile("src/"+file,"utf8"),/await restoreWorkerInventory\(/,file);
  }
});

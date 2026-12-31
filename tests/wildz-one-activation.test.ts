import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createWildzLoginRead} from "../src/features/identity/wildz-gameplay-source";

test("only an explicit current identity activation can consume one login recovery",()=>{
  const read = createWildzLoginRead();
  const source = {session:{keyId:"key",actorId:"keeper"},restoreEpoch:3};
  assert.equal(read.take(source),false);
  read.activate(source);
  assert.equal(read.take(source),true);
  for (let i=0;i<10;i++) assert.equal(read.take({...source}),false);
  assert.equal(createWildzLoginRead().take(source),false);
  for (const changed of [{...source,restoreEpoch:4},{...source,session:{...source.session,keyId:"other"}}]) {
    read.activate(source);
    assert.equal(read.take(changed),false);
    assert.equal(read.take(source),false);
  }
  read.activate(source);
  assert.equal(read.take(source),true);
  const shell = readFileSync("src/features/shell/WildzApp.tsx","utf8");
  assert.equal(shell.match(/loginRead\.activate\(/g)?.length,1);
  assert.equal(shell.match(/readWildzLoginSave\(/g)?.length,1);
  const flow = shell.slice(shell.indexOf("// Only an explicit Identity Record"),shell.indexOf("},[loginRead,worldPainted"));
  assert.match(flow,/loginRead\.take\(source\)[\s\S]*readWildzLoginSave\([\s\S]*recoverWildzLoginGallery\(/);
  assert.doesNotMatch(flow,/addEventListener|setTimeout|setInterval/);
});

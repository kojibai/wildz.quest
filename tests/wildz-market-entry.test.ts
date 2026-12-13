import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

// Exercise the actual shell handlers without starting a game, network, or wallet.
function mountShellHandlers() {
  const file = readFileSync('src/features/shell/WildzApp.tsx','utf8');
  const start = file.indexOf('const openShellOverlay =');
  const end = file.indexOf('  useEffect(',file.indexOf('const closeShellOverlay =',start));
  assert.ok(start >= 0 && end > start);
  const code = ts.transpileModule(file.slice(start,end), {
    compilerOptions:{target:ts.ScriptTarget.ES2022}
  }).outputText;
  const changes:unknown[] = [];
  const origin = {current:null};
  const handlers = runInNewContext(code + '\n({openShellOverlay,closeShellOverlay})',{
    useCallback:(callback:unknown)=>callback, emitWildsPlaytestEvent:()=>{},
    shellOverlayOriginRef:origin, ownerUsername:'keeper', standaloneMarket:false,
    router:{push:()=>assert.fail('The in-game Market must not navigate')},
    setOverlay:(next:unknown)=>changes.push(next)
  });
  return {...handlers,changes,origin};
}

test('Open Market replaces Vault in the same tap without waiting for a service, listing read or image decode',()=>{
  const shell = mountShellHandlers();
  const button = {};
  const market = {kind:'market'};
  shell.openShellOverlay(market,button);
  assert.deepEqual(shell.changes,[market]);
  assert.equal(shell.origin.current,button);
  shell.closeShellOverlay();
  assert.deepEqual(shell.changes,[market,null]);
});

test('a closed Market cannot reopen over another surface on a later turn',async()=>{
  const shell = mountShellHandlers();
  const market = {kind:'market',offerId:'offer-1'};
  const vault = {kind:'vault'};
  shell.openShellOverlay(market,{});
  shell.closeShellOverlay();
  shell.openShellOverlay(vault,{});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(shell.changes,[market,null,vault]);
});

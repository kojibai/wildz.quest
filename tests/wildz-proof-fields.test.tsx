import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProofFields } from "../src/features/play/ProofFields";
import { marketFixtureCards } from "../src/features/market/market-fixture-cards";
import { calculateWildzMarketLocalValueV129 } from "../src/features/market/wildz-market-value-local-v129";

test("SDK fallback operands explain the actual calculation without changing the replay",async()=>{
  const read=await calculateWildzMarketLocalValueV129(marketFixtureCards[0]!,{valuationKaiUPulse:"15620793067140"});
  assert.ok(read.status==="ready");
  const {calculation,replay}=read.value;
  const before=JSON.stringify(calculation);
  const markup=calculation.map(term=>renderToStaticMarkup(<ProofFields value={term.operands}/>)).join("");
  assert.doesNotMatch(markup,/undefined|NaN/);
  assert.match(markup,/neutral resonance 0\.5/);
  assert.ok(markup.includes("Fallback unused · Kai pulse "+read.value.originKaiPulse));
  assert.equal(JSON.stringify(calculation),before);
  assert.deepEqual(JSON.parse(replay!.json).calculation,calculation);
});

test("history fields render a bounded page and leave nested objects closed",()=>{
  const rows=Array.from({length:10000},(_,index)=>({sequence:index,source:{kind:"test"},evidence:"lazy"}));
  const html=renderToStaticMarkup(<ProofFields value={rows}/>);
  assert.equal(html.match(/<summary/g)?.length,12);
  assert.match(html,/1–12 of 10000/);
  assert.doesNotMatch(html,/lazy/);
  const fields=renderToStaticMarkup(<ProofFields value={{zero:0,disabled:false,empty:null,optional:undefined}}/>);
  assert.doesNotMatch(fields,/undefined|null/);
  assert.match(fields,/>0</);
  assert.match(fields,/>false</);
});

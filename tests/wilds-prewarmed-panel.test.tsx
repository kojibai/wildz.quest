import assert from 'node:assert/strict';
import {test} from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ReactElement} from 'react';
import {createPrewarmedPanel} from '../src/features/play/prewarmed-panel';
import {mountPanelComponent} from './support/panel-component-harness';

const Ready=({name}:{name:string})=><div>{name}</div>;
test('preloaded panel opens directly with its content and coalesces module reads',async()=>{
 let reads=0;
 const warm=createPrewarmedPanel(async()=>{reads++;return Ready;},()=> <span>Loading panel</span>);
 await Promise.all([warm.load(),warm.load()]);
 assert.equal(reads,1);assert.equal(renderToStaticMarkup(<warm.Panel name="Ready immediately"/>),'<div>Ready immediately</div>');
});
test('a cold panel keeps its component identity when loading completes, preserving open form state',async()=>{
 const warm=createPrewarmedPanel(async()=>Ready),mounted=mountPanelComponent(warm.Panel);
 const first=mounted.render({name:'Draft'}) as ReactElement;
 await warm.load();
 const next=mounted.render({name:'Edited draft'}) as ReactElement;
 assert.equal(first.type,next.type);mounted.unmount();
 const reopened=mountPanelComponent(warm.Panel);
 assert.equal((reopened.render({name:'Reopened'}) as ReactElement).type,Ready);reopened.unmount();
});

test("an unavailable background module can be retried with current panel props", async () => {
  let reads = 0;
  const warm = createPrewarmedPanel(async () => {
    if (++reads === 1) throw new Error("offline");
    return Ready;
  });
  await assert.rejects(warm.load(), /offline/);
  await Promise.all([warm.load(), warm.load()]);
  assert.equal(reads, 2);
  assert.equal(renderToStaticMarkup(<warm.Panel name="Latest" />), "<div>Latest</div>");
});

test("a cold server render shows only the fallback and never starts client code", () => {
  let reads = 0;
  const { Panel } = createPrewarmedPanel(async () => { reads++; return Ready; }, () => <span>Opening</span>);
  assert.equal(renderToStaticMarkup(<Panel name="Client only" />), "<span>Opening</span>");
  assert.equal(reads, 0);
});

test("a cold open joins preparation and presents current props on resolution without another lazy render", async () => {
  let reads = 0;
  const warm = createPrewarmedPanel(async () => { reads++; return Ready; });
  const panel = mountPanelComponent(warm.Panel);
  const first = panel.render({ name: "Before" }) as ReactElement<{ name: string }>;
  const cold = mountPanelComponent(first.type as typeof warm.Panel);
  assert.equal(cold.render(first.props), null);
  const preparing = warm.load();
  cold.flushEffects();
  await preparing;
  assert.equal(reads, 1);
  const latest = panel.render({ name: "After" }) as ReactElement<{ name: string }>;
  assert.equal(latest.type, first.type);
  const content = cold.render(latest.props) as ReactElement;
  assert.equal(content.type, Ready);
  assert.equal(renderToStaticMarkup(content), "<div>After</div>");
  cold.unmount();
  panel.unmount();
});

test("closing a cold panel drops its update and a failed import can retry on reopen", async () => {
  let reads = 0;
  const warm = createPrewarmedPanel(async () => {
    if (++reads === 1) throw Error("unavailable");
    return Ready;
  });
  const panel = mountPanelComponent(warm.Panel);
  const first = panel.render({ name: "Closed" }) as ReactElement;
  const cold = mountPanelComponent(first.type as typeof warm.Panel);
  cold.render({ name: "Closed" });
  cold.flushEffects();
  cold.unmount();
  panel.unmount();
  await assert.rejects(warm.load(), /unavailable/);
  await warm.load();
  assert.equal(reads, 2);
  assert.equal(renderToStaticMarkup(<warm.Panel name="New" />), "<div>New</div>");
});

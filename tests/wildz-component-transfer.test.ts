import test from "node:test";
import assert from "node:assert/strict";
import { retainReceivedWildsWorldProofs } from "../src/features/play/wilds-received-proof-immutability";
import { postWildzSave, type WorldSave } from "../src/lib/performance/wildz-component-transfer";
import { receiveWildzComponents } from "../src/lib/performance/wildz-receive-components";

function fixture() {
  const ids = ["__proto__", "x", "2", ...Array.from({length: 47}, (_, i) => "component" + i)];
  const constructionComponents = Object.fromEntries(ids.map((id, i) => [id, { id, proof: { i, units: [-0, 42] } }]));
  return { playState: { ownedWorldAdditions: { constructionComponents }, step: 1 } } as unknown as WorldSave;
}

test("independent worker saves reassemble every retained row and preserve the dispatch snapshot and JSON order", async () => {
  const input = fixture();
  const world = retainReceivedWildsWorldProofs(input.playState.ownedWorldAdditions);
  const original = structuredClone(input);
  const saves = [1, 2].map(() => {
    let result: Promise<WorldSave> | undefined;
    postWildzSave(input, (value, components) => {
      assert.ok(components);
      const packet = structuredClone({ value, components }, { transfer: [components.port] });
      assert.deepEqual(packet.value.playState.ownedWorldAdditions.constructionComponents, {});
      result = receiveWildzComponents(packet.value, packet.components).then(() => packet.value);
    }, () => true);
    return result;
  });
  delete world.constructionComponents!.x;
  Object.assign(input.playState, { step: 2 });
  for (const received of await Promise.all(saves)) {
    assert.deepEqual(received, original);
    assert.equal(JSON.stringify(received), JSON.stringify(original));
  }
});

test("mutable, unretained or partly replaced tables stay on the original atomic path", () => {
  const input = fixture();
  function verify() {
    postWildzSave(input, (value, transfer) => {
      assert.equal(transfer, undefined);
      assert.equal(input, value);
    }, () => true);
  }
  verify();
  const table = retainReceivedWildsWorldProofs(input.playState.ownedWorldAdditions).constructionComponents!;
  table.x = structuredClone(table.x!);
  verify();
});

test("the worker cannot continue on duplicate or interrupted rows", async () => {
  for (const last of [null, [["x", {}]]]) {
    const {port1, port2} = new MessageChannel();
    const input = fixture();
    input.playState.ownedWorldAdditions.constructionComponents = {};
    const receive = receiveWildzComponents(input, {port: port1, count: 2});
    port2.postMessage([["x", {}]]);
    port2.postMessage(last);
    port2.close();
    await assert.rejects(receive, /incomplete_component_transfer/);
  }
});

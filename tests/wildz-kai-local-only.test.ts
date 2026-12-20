import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { prepareReceizKai } from "@receiz/sdk";
import { availableWildzKai } from "../src/lib/receiz/wildz-kai";

// Recovery policy is fixed for the lifetime of this test process. Keep the
// ordinary game entry and its reconnect test in their own default runtime.
test("local-only Kai rejects projections and can still reopen a held receipt without a network", async t => {
  const receipt = readFileSync("tests/support/receiz-kai-receipt.json", "utf8");
  let held: string | null = null;
  const network = t.mock.method(globalThis, "fetch", async () => { throw Error("unexpected network"); });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: {
    localStorage: { getItem: (key: string) => key === "receiz.kai.resumption.v1" ? held : null }
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });

  await assert.rejects(prepareReceizKai({ recovery: "local-only" }), /KAI_RECONNECT_REQUIRED/);
  // Even a genuine resumption receipt cannot be passed off as a Ledger Original.
  await assert.rejects(prepareReceizKai({ ledgerOriginal: new TextEncoder().encode(receipt) }),
    /PUBLIC_LEDGER_INSTALLATION_UNVERIFIED/);
  await assert.rejects(prepareReceizKai({ recovery: async () => null }), /KAI_RECOVERY_CONFLICT/);
  assert.equal(availableWildzKai("local"), undefined);
  assert.equal(availableWildzKai(), undefined);

  held = receipt;
  await prepareReceizKai();
  const local = availableWildzKai("local");
  assert.equal(local?.unobserved, true);
  assert.ok(local && local.uPulse >= Number(JSON.parse(receipt).response.kaiUpulse));
  assert.equal(network.mock.callCount(), 0);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { recoverAppIdentity } from "../src/lib/receiz/app-identity-recovery";
import { GET as reader } from "../app/receiz-recovery.mjs/route";
import { GET, POST } from "../app/api/bank/native/pbi/[op]/route";

test("the passkey button alone cannot enable account access or start a network request", async () => {
  const server = process.env.RECEIZ_APP_RECOVERY;
  const button = process.env.NEXT_PUBLIC_WILDZ_PASSKEY_BUTTON;
  try {
    delete process.env.RECEIZ_APP_RECOVERY;
    delete process.env.NEXT_PUBLIC_WILDZ_PASSKEY_BUTTON;
    await assert.rejects(recoverAppIdentity(), /RECOVERY_DISABLED/);
    process.env.NEXT_PUBLIC_WILDZ_PASSKEY_BUTTON = "1";
    assert.equal((await reader()).status, 404);
    const url = "https://wildz.quest/api/bank/native/pbi/";
    const headers = {"sec-fetch-site":"same-origin"};
    assert.equal((await GET(new Request(url+"identity-recovery?credentialId=x",{headers}))).status,403);
    assert.equal((await POST(new Request(url+"finish",{method:"POST",headers}))).status,403);
  } finally {
    if (server === undefined) delete process.env.RECEIZ_APP_RECOVERY;
    else process.env.RECEIZ_APP_RECOVERY = server;
    if (button === undefined) delete process.env.NEXT_PUBLIC_WILDZ_PASSKEY_BUTTON;
    else process.env.NEXT_PUBLIC_WILDZ_PASSKEY_BUTTON = button;
  }
});

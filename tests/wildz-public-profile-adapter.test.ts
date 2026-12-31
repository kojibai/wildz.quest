import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { sanitizePublicWildzProfile } from "../src/features/profile/public-profile";
import { nearbyHiddenHotspots } from "../src/features/play/hidden-hotspots";
import { applyWildsInput, createOwnerBoundInitialPlayState } from "../src/features/play/game-state";
import { sealCollectedCard, type PortableCardAsset } from "../src/features/play/portable-card";
import {
  fetchPublicWildzProfile,
  parsePublicWildzProfileRecord,
  publishCurrentWildzProfile,
  publicWildzProfileRecoverySourceUrls,
  publishPublicWildzProfile,
  resolvePublicWildzProfile
} from "../src/lib/receiz/wildz-profile-adapter";
import * as profileAdapter from "../src/lib/receiz/wildz-profile-adapter";

const fernProfile = {
  username: "@fern",
  displayName: "Fern",
  vault: [],
  discoveries: 3,
  record: { wins: 2, losses: 0, raids: 1 }
};

test("the cold public reader uses one anonymous SDK source read without publication credentials", async context => {
  let reads = 0;
  context.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    reads++;
    const url = new URL(String(input));
    assert.equal(url.pathname, "/api/public-proof/by-url");
    assert.equal(url.searchParams.get("url"), "https://wildz.quest/u/fern");
    assert.equal(new Headers(init?.headers).has("authorization"), false);
    return Response.json({ ok: true, record: { data: { storeStateRecord: {
      schema: "receiz.wilds_public_profile.v1", handle: "@fern", sourceUrl: "https://wildz.quest/u/fern",
      publishedAt: "2026-07-15T12:00:00.000Z", profile: fernProfile
    } } } });
  });
  assert.deepEqual(await resolvePublicWildzProfile("fern"), sanitizePublicWildzProfile(fernProfile));
  assert.equal(reads, 1);
});

test("public profile reads bypass browser and intermediary caches for the current Vault revision", async () => {
  const profile = sanitizePublicWildzProfile(fernProfile);
  let reads = 0;
  const fetcher = (async (_url: string, init?: RequestInit) => {
    reads++;
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.credentials, "omit");
    assert.equal(new Headers(init?.headers).get("cache-control"), "no-cache");
    return Response.json({ ok: true, profile });
  }) as typeof fetch;
  assert.deepEqual(await fetchPublicWildzProfile("fern", fetcher), profile);
  assert.equal(reads, 1);
});

describe("Receiz-backed public Wildz profiles", () => {
  test("a fully authenticated owner is publication-ready before opening Profile", () => {
    const readiness = (profileAdapter as Record<string, unknown>).wildzProfilePublicationReadiness;
    assert.equal(typeof readiness, "function");
    const evaluate = readiness as (input: {
      hasIdentity: boolean;
      hasCharacter: boolean;
      proofSessionConnected: boolean;
    }) => string;
    assert.equal(evaluate({ hasIdentity: true, hasCharacter: true, proofSessionConnected: true }), "ready");
    assert.equal(evaluate({ hasIdentity: true, hasCharacter: false, proofSessionConnected: true }), "waiting");
    assert.equal(evaluate({ hasIdentity: true, hasCharacter: true, proofSessionConnected: false }), "waiting");
  });

  test("uses canonical profile URLs across the request and production origins", () => {
    assert.deepEqual(
      publicWildzProfileRecoverySourceUrls("@Fern", "http://localhost:3000", "wildz.quest"),
      ["http://localhost:3000/u/fern", "https://wildz.quest/u/fern"]
    );
  });

  test("recovers a sanitized profile from nested Receiz app-state responses", () => {
    const parsed = parsePublicWildzProfileRecord({
      ok: true,
      record: {
        data: {
          schema: "receiz.wilds_public_profile.v1",
          handle: "@fern",
          sourceUrl: "https://wildz.quest/u/fern",
          publishedAt: "2026-07-15T12:00:00.000Z",
          profile: { ...fernProfile, accessToken: "must-not-leak", vault: [] }
        }
      }
    });
    assert.equal(parsed?.profile.username, "@fern");
    assert.equal("accessToken" in (parsed?.profile ?? {}), false);
  });

  test("publishes through the Receiz public store and resolves from a fresh adapter", async () => {
    const published: Record<string, unknown>[] = [];
    const writer = {
      publishPublicStore: async (input: Record<string, unknown>) => {
        published.push(input);
        return { ok: true, accepted: 1 };
      },
      readAppStateByUrl: async () => ({ ok: false, record: null })
    };
    const record = await publishPublicWildzProfile(fernProfile, {
      adapter: writer,
      sourceUrl: "https://wildz.quest/u/fern",
      merchantReceizId: "fern",
      publishedAt: "2026-07-15T12:00:00.000Z"
    });
    assert.equal(record.profile.username, "@fern");
    assert.equal((published[0]?.state as { schema?: string }).schema, "receiz.wilds_public_profile.v1");
    assert.equal(published[0]?.schema, undefined);

    const reader = {
      publishPublicStore: async () => ({ ok: false }),
      readAppStateByUrl: async () => ({ ok: true, record: { data: record } })
    };
    const recovered = await resolvePublicWildzProfile("@fern", {
      adapter: reader,
      requestOrigin: "https://wildz.quest",
      platformDomain: "wildz.quest"
    });
    assert.equal(recovered?.username, "@fern");
    assert.equal(recovered?.discoveries, 3);
  });

  test("fails closed when Receiz does not contain the requested profile", async () => {
    const profile = await resolvePublicWildzProfile("@missing", {
      adapter: {
        publishPublicStore: async () => ({ ok: false }),
        readAppStateByUrl: async () => ({ ok: false, record: null })
      },
      requestOrigin: "https://wildz.quest",
      platformDomain: "wildz.quest"
    });
    assert.equal(profile, null);
  });

  test("browser helpers use the canonical same-origin profile endpoint", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ ok: true, profile: { ...fernProfile, schema: "wildz.public_profile.v1" } }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }) as typeof fetch;
    assert.equal((await fetchPublicWildzProfile("@Fern", fetcher))?.username, "@fern");
    await publishCurrentWildzProfile(sanitizePublicWildzProfile(fernProfile), fetcher);
    assert.equal(calls[0]?.url, "/api/profiles/fern");
    assert.equal(calls[0]?.init?.credentials, "omit");
    assert.equal(calls[0]?.init?.cache, "no-store");
    assert.equal(calls[1]?.url, "/api/profiles/fern");
    assert.equal(calls[1]?.init?.method, "POST");
    assert.equal(calls[1]?.init?.credentials, "same-origin");
  });

  test("publishes every required verified card before its non-empty owner profile", async () => {
    const asset = createOwnerBoundInitialPlayState("fern").inventory[0]!;
    const profile = sanitizePublicWildzProfile({
      ...fernProfile,
      vault: [{
        id: asset.id,
        name: asset.manifest.name,
        proofDigest: asset.proof.digest,
        visibility: "public"
      }]
    });
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.startsWith("/api/cards/")) {
        return new Response(JSON.stringify({
          ok: true,
          record: {
            schema: "receiz.wilds_public_card.v1",
            assetId: asset.id,
            sourceUrl: `https://wildz.quest/cards/${encodeURIComponent(asset.id)}`,
            registeredAt: "2026-07-16T12:00:00.000Z",
            asset
          }
        }), { status: 201, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: true, profile }), {
        status: 201,
        headers: { "content-type": "application/json" }
      });
    }) as typeof fetch;
    const publish = publishCurrentWildzProfile as unknown as (
      input: typeof profile,
      assets: readonly PortableCardAsset[],
      request: typeof fetch
    ) => Promise<typeof profile>;
    let failure: unknown = null;

    try {
      await publish(profile, [asset], fetcher);
    } catch (cause) {
      failure = cause;
    }

    assert.equal(failure, null);
    assert.deepEqual(calls.map((call) => call.url), [
      `/api/cards/${encodeURIComponent(asset.id)}`,
      "/api/profiles/fern"
    ]);
    assert.equal(calls[0]?.init?.method, "POST");
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { asset });
    assert.equal(calls[1]?.init?.method, "POST");
  });

  test("stops an obsolete profile publication before starting another card", async () => {
    const assets = [
      sealCollectedCard({
        formId: "voltray-1",
        ownerReceizId: "fern",
        encounterId: "profile-cancel-first",
        capturedAt: "2026-08-20T20:00:00.000Z"
      }),
      sealCollectedCard({
        formId: "mintcub-1",
        ownerReceizId: "fern",
        encounterId: "profile-cancel-second",
        capturedAt: "2026-08-20T20:01:00.000Z"
      })
    ];
    const profile = sanitizePublicWildzProfile({
      ...fernProfile,
      vault: assets.map((asset) => ({
        id: asset.id,
        name: asset.manifest.name,
        proofDigest: asset.proof.digest,
        visibility: "public" as const
      }))
    });
    const controller = new AbortController();
    const calls: string[] = [];
    const fetcher = (async (url: string) => {
      calls.push(url);
      controller.abort();
      return new Response(JSON.stringify({ ok: true, record: {
        schema: "receiz.wilds_public_card.v1",
        assetId: assets[0]!.id,
        sourceUrl: `https://wildz.quest/cards/${encodeURIComponent(assets[0]!.id)}`,
        registeredAt: "2026-08-20T20:00:00.000Z",
        asset: assets[0]
      } }), { status: 201, headers: { "content-type": "application/json" } });
    }) as typeof fetch;

    const publish = publishCurrentWildzProfile as unknown as (
      input: typeof profile,
      cards: readonly PortableCardAsset[],
      request: typeof fetch,
      options: { signal: AbortSignal }
    ) => Promise<typeof profile>;
    await assert.rejects(
      publish(profile, assets, fetcher, { signal: controller.signal }),
      { name: "AbortError" }
    );
    assert.equal(calls.length, 1);
  });
});

test("the profile publication carries every card in a large local Vault", async () => {
  const assets = Array.from({length:121}, (_,i) => sealCollectedCard({formId:"mintcub-1",ownerReceizId:"fern",encounterId:`public-full-vault-${i}`,capturedAt:"2026-09-09T11:00:00.000Z"}));
  const profile = sanitizePublicWildzProfile({...fernProfile,vault:assets.map(asset=>({id:asset.id,name:asset.manifest.name,proofDigest:asset.proof.digest,visibility:"public"}))});
  assert.equal(profile.vault.length,121);
  const published = new Set<string>();
  const fetcher = (async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/cards/")) {
      const {asset} = JSON.parse(String(init?.body)) as {asset:PortableCardAsset};
      published.add(asset.id);
      return Response.json({ok:true,record:{schema:"receiz.wilds_public_card.v1",assetId:asset.id,sourceUrl:`https://wildz.quest/cards/${encodeURIComponent(asset.id)}`,registeredAt:"2026-09-09T11:00:00.000Z",asset}},{status:201});
    }
    return Response.json({ok:true,profile},{status:201});
  }) as typeof fetch;
  await publishCurrentWildzProfile(profile,assets,fetcher);
  assert.equal(published.size,121);
  assert.ok(published.has(assets[120]!.id));
});

test("profile publication falls back to local signing when the recognized identity has no registry token", async () => {
  const profile = sanitizePublicWildzProfile(fernProfile);
  let signed = 0;
  const options = {
    publishWithIdentityProof: async (input: typeof profile) => { signed++; return input; }
  };
  const fetcher = (async () => Response.json({ok:false,error:"unauthorized"},{status:400})) as typeof fetch;
  const result = await publishCurrentWildzProfile(profile, [], fetcher, options as Parameters<typeof publishCurrentWildzProfile>[3]);
  assert.equal(signed, 1);
  assert.deepEqual(result, profile);
});

test("a locally verified signing identity can publish before remote proof-session connection", () => {
  assert.equal(profileAdapter.wildzProfilePublicationReadiness({hasIdentity:true,hasCharacter:true,proofSessionConnected:false,localSigningAvailable:true}),"ready");
});

test("profile signing does not bypass rejected card ownership", async () => {
  const profile = sanitizePublicWildzProfile(fernProfile);
  let signed = false;
  await assert.rejects(publishCurrentWildzProfile(profile, [], (async()=>Response.json({ok:false,error:"wildz_public_profile_card_not_owned"},{status:403})) as typeof fetch, {
    publishWithIdentityProof: async () => { signed = true; return profile; }
  }), /card_not_owned/);
  assert.equal(signed,false);
});

test("restoring an unchanged public profile confirms it without requiring a new publication", async () => {
  const profile = sanitizePublicWildzProfile(fernProfile);
  const calls: string[] = [];
  const fetcher = (async (_url: string, init?: RequestInit) => {
    calls.push(init?.method ?? "GET");
    if (init?.method === "POST") return Response.json({ error: "wildz_public_profile_owner_mismatch" }, { status: 403 });
    assert.equal(init?.credentials, "omit");
    return Response.json({ ok: true, profile });
  }) as typeof fetch;
  assert.deepEqual(await publishCurrentWildzProfile(profile, [], fetcher, { confirmExisting: true }), profile);
  assert.deepEqual(calls, ["GET"]);
});

test("an exact live profile is synced even while an independent Vault card upload is unavailable",async()=>{
  const asset=createOwnerBoundInitialPlayState("fern").inventory[0]!;
  const profile=sanitizePublicWildzProfile({...fernProfile,vault:[{id:asset.id,name:asset.manifest.name,proofDigest:asset.proof.digest,visibility:"public"}]});
  const calls:string[]=[];
  const fetcher=(async(url:string,init?:RequestInit)=>{
    calls.push(`${init?.method??"GET"} ${url}`);
    if(url.startsWith("/api/cards/"))return Response.json({ok:false,error:"unauthorized"},{status:401});
    return Response.json({ok:true,profile});
  }) as typeof fetch;
  assert.deepEqual(await publishCurrentWildzProfile(profile,[asset],fetcher,{confirmExisting:true}),profile);
  assert.deepEqual(calls,["GET /api/profiles/fern"]);
});

test("a live older profile cannot mark changed local content synced",async()=>{
  const profile=sanitizePublicWildzProfile({...fernProfile,displayName:"New Fern"});
  const calls:string[]=[];
  const fetcher=(async(_url:string,init?:RequestInit)=>{
    calls.push(init?.method??"GET");
    return init?.method==="POST"?Response.json({ok:false,error:"publication_unavailable"},{status:503})
      :Response.json({ok:true,profile:sanitizePublicWildzProfile(fernProfile)});
  }) as typeof fetch;
  await assert.rejects(publishCurrentWildzProfile(profile,[],fetcher,{confirmExisting:true}),/publication_unavailable/);
  assert.deepEqual(calls,["GET","POST"]);
});

test("a new capture reaches profile verification without waiting for the separate anonymous card projection", async () => {
  const initial = createOwnerBoundInitialPlayState("fern");
  const hotspot = nearbyHiddenHotspots(initial.player)[0]!;
  const discovered = applyWildsInput(initial, { type: "search-point", x: hotspot.position.x, z: hotspot.position.z, searchedAt: "2026-09-13T12:00:00.000Z", ownerReceizId: "fern" });
  assert.notEqual(discovered.encounter.phase, "idle");
  if (discovered.encounter.phase === "idle") throw new Error("expected encounter");
  const captured = applyWildsInput({ ...discovered, encounter: { ...discovered.encounter, phase: "capsule" } }, { type: "advance-encounter", at: "2026-09-13T12:00:08.000Z" });
  assert.equal(captured.inventory.length, initial.inventory.length + 1);
  const toProfile = (assets: readonly PortableCardAsset[]) => sanitizePublicWildzProfile({ ...fernProfile, vault: assets.map(asset => ({ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" })) });
  const profile = toProfile(captured.inventory);
  const calls: string[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    if (url.startsWith("/api/cards/")) {
      if (method === "GET") return Response.json({ ok: false }, { status: 404 });
      const { asset } = JSON.parse(String(init?.body)) as { asset: PortableCardAsset };
      assert.deepEqual(asset, JSON.parse(JSON.stringify(captured.inventory.find(card => card.id === asset.id))));
      return Response.json({ ok: true, record: { schema: "receiz.wilds_public_card.v1", assetId: asset.id, sourceUrl: `https://wildz.quest/cards/${encodeURIComponent(asset.id)}`, registeredAt: "2026-09-13T12:00:00.000Z", asset } });
    }
    if (method === "GET") return Response.json({ ok: true, profile: toProfile(initial.inventory) });
    assert.deepEqual(JSON.parse(String(init?.body)), profile);
    return Response.json({ ok: true, profile });
  }) as typeof fetch;
  assert.deepEqual(await publishCurrentWildzProfile(profile, captured.inventory, fetcher, { confirmExisting: true }), profile);
  assert.deepEqual(calls, ["GET /api/profiles/fern", ...captured.inventory.map(asset => `POST /api/cards/${encodeURIComponent(asset.id)}`), "POST /api/profiles/fern"]);
});

test("profile uploads overlap independent cards, cap concurrency, and reuse confirmed registrations", async () => {
  const assets = Array.from({ length: 13 }, (_, i) => sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "fern", encounterId: `profile-bounded-${i}`, capturedAt: "2026-09-13T12:00:00.000Z" }));
  const profile = sanitizePublicWildzProfile({ ...fernProfile, vault: assets.map(asset => ({ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" })) });
  let active = 0, peak = 0, completed = 0, writes = 0;
  const fetcher = (async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/cards/")) {
      const { asset } = JSON.parse(String(init?.body)) as { asset: PortableCardAsset };
      writes++; active++; peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active--; completed++;
      return Response.json({ ok: true, record: { schema: "receiz.wilds_public_card.v1", assetId: asset.id, sourceUrl: `https://wildz.quest/cards/${encodeURIComponent(asset.id)}`, registeredAt: "2026-09-13T12:00:00.000Z", asset } });
    }
    assert.equal(completed, assets.length, "profile cannot outrun its required card publications");
    return Response.json({ ok: true, profile });
  }) as typeof fetch;
  await publishCurrentWildzProfile(profile, assets, fetcher);
  assert.equal(peak, 6);
  await publishCurrentWildzProfile(profile, assets, fetcher);
  assert.equal(writes, assets.length, "unchanged cards must not be published twice");
});

test("signed source collections publish additions and removals without waiting on separate card pages", async () => {
  const asset = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "previous_keeper", encounterId: "source-profile-upload", capturedAt: "2026-09-13T12:00:00.000Z" });
  const empty = sanitizePublicWildzProfile({ ...fernProfile, vault: [] });
  const full = sanitizePublicWildzProfile({ ...fernProfile, vault: [{ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" }] });
  let live = empty, submitted = 0;
  const fetcher = (async (url: string, init?: RequestInit) => {
    assert.ok(url.startsWith("/api/profiles/"));
    assert.notEqual(init?.method, "POST", "source publication uses the signed publisher directly");
    return Response.json({ ok: true, profile: live });
  }) as typeof fetch;
  const options = { confirmExisting: true, publishSourceProfile: async (profile: typeof full, cards: readonly PortableCardAsset[]) => {
    submitted++; assert.equal(cards.length, profile.vault.length); live = profile; return profile;
  } };
  assert.deepEqual(await publishCurrentWildzProfile(full, [asset], fetcher, options), full);
  assert.deepEqual(await publishCurrentWildzProfile(empty, [], fetcher, options), empty);
  assert.equal(submitted, 2);
});

test("source profile waits for exact public visibility and does not repeat an accepted write", async () => {
  const old = sanitizePublicWildzProfile(fernProfile);
  const next = sanitizePublicWildzProfile({ ...fernProfile, displayName: "Updated Fern" });
  let live = old, submitted = 0;
  const fetcher = (async () => Response.json({ ok: true, profile: live })) as typeof fetch;
  const options = { confirmExisting: true, publishSourceProfile: async () => { submitted++; return next; } };
  await assert.rejects(publishCurrentWildzProfile(next, [], fetcher, options), /publication_unconfirmed/);
  await assert.rejects(publishCurrentWildzProfile(next, [], fetcher, options), /publication_unconfirmed/);
  assert.equal(submitted, 1);
  live = next;
  assert.deepEqual(await publishCurrentWildzProfile(next, [], fetcher, options), next);
  assert.equal(submitted, 1);
});

test("a failed preliminary public read cannot block publishing the current local profile", async () => {
 const profile = sanitizePublicWildzProfile({ ...fernProfile, displayName: "Local current", vault: [] });
 let reads = 0, writes = 0;
 const fetcher = (async () => { if (++reads === 1) throw new Error("temporary read failure"); return Response.json({ ok: true, profile }); }) as typeof fetch;
 const result = await publishCurrentWildzProfile(profile, [], fetcher, { confirmExisting: true, publishSourceProfile: async () => { writes++; return profile; } });
 assert.deepEqual(result, profile);
 assert.equal(writes, 1);
 assert.equal(reads, 2);
});

test("a reference-only profile upgrades its public delivery once without waiting for a new capture", async () => {
 const asset = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "fern", encounterId: "profile-delivery-upgrade", capturedAt: "2026-09-13T12:00:00.000Z" });
 const profile = sanitizePublicWildzProfile({ ...fernProfile, vault: [{ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" }] });
 let deliveryVersion = 0, writes = 0;
 const fetcher = (async () => Response.json({ ok: true, profile, deliveryVersion })) as typeof fetch;
 const options = { confirmExisting: true, requireVaultDelivery: true, publishSourceProfile: async () => { writes++; deliveryVersion = 1; return profile; } };
 assert.deepEqual(await publishCurrentWildzProfile(profile, [asset], fetcher, options), profile);
 assert.equal(writes, 1, "unchanged legacy profiles still receive the complete delivery");
 assert.deepEqual(await publishCurrentWildzProfile(profile, [asset], fetcher, options), profile);
 assert.equal(writes, 1, "the admitted current delivery is reused after upgrade");
});

test("an old delivery marker without card data upgrades once even if no card has changed", async () => {
 const asset = sealCollectedCard({ formId: "mintcub-1", ownerReceizId: "fern", encounterId: "profile-row-upgrade", capturedAt: "2026-09-13T12:00:00.000Z" });
 const profile = sanitizePublicWildzProfile({ ...fernProfile, vault: [{ id: asset.id, name: asset.manifest.name, proofDigest: asset.proof.digest, visibility: "public" }] });
 let writes = 0;
 const fetcher = (async () => Response.json({ ok: true, profile, deliveryVersion: 1, previewMissing: writes === 0 })) as typeof fetch;
 const options = { confirmExisting: true, requireVaultDelivery: true, publishSourceProfile: async () => { writes++; return profile; } };
 for (let i = 0; i < 2; i++) assert.deepEqual(await publishCurrentWildzProfile(profile, [asset], fetcher, options), profile);
 assert.equal(writes, 1);
});

test("login recovers appearance before publication and never shrinks an existing gallery to a partial restore",async()=>{
  const profile=sanitizePublicWildzProfile(fernProfile);
  const existing={...profile,vault:[{id:"wilds:missing",name:"Fern",visibility:"public",proofDigest:"carried"}]};
  const fetcher=async()=>Response.json({ok:true,profile:existing});
  let writes=0, reads=0;
  const publish=(released:string[])=>publishCurrentWildzProfile(profile,[],fetcher,{
    confirmExisting:true,
    recoverAppearance:async value=>{assert.equal(value.username,profile.username);reads++;return false;},
    transferredIds:()=>released,
    publishSourceProfile:async value=>{writes++;return value;}
  });
  await assert.rejects(publish([]),/superseded/);
  assert.equal(reads,1);
  assert.equal(writes,0);
  await assert.rejects(publish(["wilds:missing"]),/unconfirmed/);
  assert.equal(writes,1);
});

test("a stale public profile skips the obsolete collection read and still requires both current readbacks", async () => {
  const old = sanitizePublicWildzProfile({ ...fernProfile, vault: [] });
  const next = sanitizePublicWildzProfile({ ...old, displayName: "Current Fern" });
  for (const stale of [false, true]) {
    let writes = 0, reads = 0, collections = 0;
    const fetcher: typeof fetch = async url => {
      if (String(url).includes("market/collection")) {
        collections++;
        assert.equal(writes, 1);
        return Response.json({ ok: true, profile: stale ? old : next, ownershipHistory: [], ownershipClaims: [] });
      }
      reads++;
      return Response.json({ ok: true, profile: writes ? next : old });
    };
    const result = publishCurrentWildzProfile(next, [], fetcher, {
      confirmExisting: true, confirmMarketCollection: true,
      publishSourceProfile: async () => { writes++; return next; }
    });
    if (stale) await assert.rejects(result, /publication_unconfirmed/);
    else assert.deepEqual(await result, next);
    assert.deepEqual({ reads, writes, collections }, { reads: 2, writes: 1, collections: 1 });
  }
});

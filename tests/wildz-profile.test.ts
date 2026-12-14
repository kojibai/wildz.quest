import assert from "node:assert/strict";
import { test } from "node:test";
import { sanitizePublicWildzProfile } from "../src/features/profile/public-profile";
import * as publicProfile from "../src/features/profile/public-profile";
import { createOwnerBoundInitialPlayState } from "../src/features/play/game-state";

test("owner publication projection is derived only from the signed-in owner state", () => {
  const project = (publicProfile as Record<string, unknown>).createOwnerPublicWildzProfile as ((input: {
    username: string;
    displayName?: string;
    assets: ReturnType<typeof createOwnerBoundInitialPlayState>["inventory"];
  }) => ReturnType<typeof sanitizePublicWildzProfile>) | undefined;
  assert.equal(typeof project, "function");
  const assets = createOwnerBoundInitialPlayState("signed-in-owner").inventory;
  const profile = project!({ username: "signed-in-owner", displayName: "Signed In", assets });

  assert.equal(profile.username, "@signed-in-owner");
  assert.equal(profile.displayName, "Signed In");
  assert.deepEqual(profile.vault.map((card) => card.id), assets.map((asset) => asset.id));
});

test("public profile projection excludes identity authority and private vault entries", () => {
  const projected = sanitizePublicWildzProfile({
    username: "@fern",
    displayName: "Fern",
    avatarImageUrl: "https://media.receiz.com/profile/fern.png",
    identitySeal: "secret",
    privateKey: "secret",
    explorer: { gender: "female", traits: { outfit: "trailweaver" }, digest: "abc" },
    vault: [
      { id: "public-card", name: "Mossling", proofDigest: "sha256:one", visibility: "public" },
      { id: "private-card", name: "Hidden", proofDigest: "sha256:two", visibility: "private" }
    ],
    achievements: ["first-step"],
    activity: new Array(80).fill(null).map((_, index) => ({ id: String(index), label: "Discovery", at: "2026-07-15T00:00:00.000Z" }))
  });

  assert.equal("identitySeal" in projected, false);
  assert.equal("privateKey" in projected, false);
  assert.equal(projected.avatarImageUrl, "https://media.receiz.com/profile/fern.png");
  assert.deepEqual(projected.vault.map((card) => card.id), ["public-card"]);
  assert.equal(projected.activity.length, 24);
  assert.equal(projected.explorer, null);
});

test("public profile rejects unbounded or executable avatar image references", () => {
  assert.equal(sanitizePublicWildzProfile({ username: "@fern", avatarImageUrl: "javascript:alert(1)" }).avatarImageUrl, null);
  assert.equal(sanitizePublicWildzProfile({ username: "@fern", avatarImageUrl: `data:image/png;base64,${"a".repeat(300_000)}` }).avatarImageUrl, null);
});

test("public profile accepts only complete bounded explorer traits", () => {
  const malformed = sanitizePublicWildzProfile({
    username: "@fern",
    explorer: { gender: "female", digest: "abc", traits: { outfit: { nested: true }, trail: null } }
  });
  assert.equal(malformed.explorer, null);
});

test("a legacy explorer has no inferred clothes, while choosing the original look survives publication", async () => {
  const { generateIdentityBoundWildzCharacter } = await import("../src/features/identity/wildz-genesis");
  const explorer = generateIdentityBoundWildzCharacter({ keyId: "test-owner", createdAt: "2026-08-10T19:00:00.000Z" });
  const source = { username: "fern", explorer, assets: [] };
  const legacy = publicProfile.createOwnerPublicWildzProfile(source);
  assert.equal("look" in legacy.explorer!, false);
  const original = publicProfile.createOwnerPublicWildzProfile({ ...source, look: {} });
  assert.deepEqual(sanitizePublicWildzProfile(JSON.parse(JSON.stringify(original))).explorer?.look, {});
});

test("the standalone owner uses the game's exact five pieces offline only for the active character", async () => {
  const { generateIdentityBoundWildzCharacter } = await import("../src/features/identity/wildz-genesis");
  const { categories, piece, dress } = await import("../src/features/wardrobe/styles");
  const { projectWildsExplorerAppearance } = await import("../src/features/play/wilds-explorer-appearance");
  const { readHeldProfileExplorer } = await import("../src/features/profile/held-profile-explorer");
  const owner = { keyId: "test-owner", username: "fern", actorId: "fern", createdAt: "2026-08-10T19:00:00.000Z" };
  const character = generateIdentityBoundWildzCharacter(owner);
  const look = Object.fromEntries(categories.map(slot => [slot, piece(character.digest, slot, 1)]));
  const active = async () => owner;
  let reads = 0;
  const read = async (scope: string, handle: string) => {
    reads++;
    assert.equal(scope, owner.keyId + "/" + character.digest);
    assert.equal(handle, "fern.receiz.id");
    return look;
  };
  assert.equal(await readHeldProfileExplorer("@guest", character.digest, active, read), null);
  assert.equal(await readHeldProfileExplorer("@fern", "another-character", active, read), null);
  assert.equal(reads, 0);
  const held = await readHeldProfileExplorer("@fern", character.digest, active, read);
  assert.ok(held);
  assert.equal("identityRef" in held, false);
  assert.deepEqual(held.look, look);
  assert.deepEqual(dress(projectWildsExplorerAppearance(held),held.look), dress(projectWildsExplorerAppearance(character),look));
  let switched = false;
  assert.equal(await readHeldProfileExplorer("@fern", character.digest, async () => switched ? null : owner,
    async () => { switched = true; return look; }), null);
});

test("public explorer keeps the worn model and fitted proportions through re-publication, without source files or identity", async () => {
  const { generateWildzCharacter } = await import("../src/features/identity/wildz-genesis");
  const { piece, dress } = await import("../src/features/wardrobe/styles");
  const { projectWildsExplorerAppearance } = await import("../src/features/play/wilds-explorer-appearance");
  const character = generateWildzCharacter({identityRef:"private-reference", kaiPulse:"101", gender:"female", version:1});
  const portrait = {
    version:"wildz.face-fit.v1" as const, skin:"#805644", jaw:.85, cheek:.98, faceHeight:1, temple:1,
    eyeSpacing:.08, eyeSize:.03, eyeHeight:.5, eyeTilt:0, noseWidth:.03, noseLength:.04,
    mouthWidth:.05, lipFullness:.01, chin:.02, browTilt:0
  };
  const look = {outfit:piece(character.digest,"outfit",2), cut:piece(character.digest,"cut",0), portrait};
  const publish = (worn: typeof look) => publicProfile.createOwnerPublicWildzProfile({
    username:"fern", assets:[], explorer:character, look:worn
  });
  const restored = sanitizePublicWildzProfile(JSON.parse(JSON.stringify(publish(look)))).explorer!;
  assert.deepEqual(restored.look,look);
  assert.deepEqual(dress(projectWildsExplorerAppearance(restored), restored.look), dress(projectWildsExplorerAppearance(character),look));
  assert.equal("identityRef" in restored, false);
  const updated = publish({...look, outfit:piece(character.digest,"outfit",1)}).explorer!;
  assert.notEqual(updated.look?.outfit?.id,restored.look?.outfit?.id);
  const unsafe = { ...look, portrait:{...portrait, source:"private-photo"}, cut:{...look.cut, pattern:999} };
  assert.deepEqual(publish(unsafe).explorer?.look, {outfit:look.outfit});
});

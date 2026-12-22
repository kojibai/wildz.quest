import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { prepareTestKai } from "./support/prepare-receiz-kai";
import { startWildBattle } from "../src/features/play/battle-engine";
import { healWildBattleCard, settleWildBattleCard } from "../src/features/play/wild-battle-life";
import { sealCollectedCard, type PortableCardAsset } from "../src/features/play/portable-card";
import { createOwnerBoundInitialPlayState, restorePlayState, serializePlayState } from "../src/features/play/game-state";
import { createWildsRaidReceipt } from "../src/features/play/wilds-raid-history";
import { createArenaPath, projectCampaignOpponent } from "../src/features/games/mortal-arena/campaign";
import { advanceCanonicalArenaSession, createCanonicalArenaSession, projectCanonicalArenaResult } from "../src/features/games/mortal-arena/canonical-adapter";
import { createArenaSettlement, recoverArenaSettlement } from "../src/features/games/mortal-arena/settlement";
import { sealArenaReceipt } from "../src/features/play/arena/receipt";
import { createArenaTranscript } from "../src/features/play/arena/transcript";
import { createOwnerPublicWildzProfile, sanitizePublicWildzProfile } from "../src/features/profile/public-profile";
import { createWildzProfileVaultPacket, readWildzProfileVaultPacket } from "../src/features/profile/profile-vault-packet";
import { profileBattleRecord, type BattleProof } from "../src/features/profile/profile-battle-record";
import { WildzProfileSheet } from "../src/features/profile/WildzProfileSheet";
import { createPublicWildzProfileRecord } from "../src/lib/receiz/wildz-profile-record";
import { resolvePublicWildzProfileRecord } from "../src/lib/receiz/wildz-profile-reader";
import { prepareWildzProfilePageSeed } from "../src/lib/receiz/wildz-profile-page-seed";

await prepareTestKai();

const username = "player";
const card = (index: number, formId = "mintcub-1") => sealCollectedCard({
  formId, ownerReceizId: username, encounterId: "profile-" + index, capturedAt: "2026-07-16T16:00:00.000Z"
});
function battle(asset: PortableCardAsset, seed: string, phase: "captured" | "fled" | "defeated") {
  const start = startWildBattle({
    encounterSeed: seed, player: { assetId: asset.id, name: asset.manifest.name, ...asset.manifest.stats, health: 100, currentHealth: 50 },
    wild: { formId: "voltray-1", name: "Wild", health: 100, power: 10, guard: 10, speed: 10 }
  });
  return { ...start, phase, player: phase === "defeated" ? { ...start.player, hp: 0, hpRatio: 0 } : start.player };
}
const owner = (assets: readonly PortableCardAsset[]) => createOwnerPublicWildzProfile({ username, assets });

test("the owner and cold public profile include offscreen victories and a terminal defeat, offline", async context => {
  context.mock.method(globalThis, "fetch", async () => assert.fail("No external reads"));
  const first = card(0), last = card(5);
  const win = battle(first, "first", "captured");
  const won = settleWildBattleCard(first, win, "2026-07-16T16:01:00.000Z");
  const healed = healWildBattleCard(settleWildBattleCard(won, win, "2026-07-16T16:01:00.000Z"), 20, "2026-07-16T16:02:00.000Z");
  const second = settleWildBattleCard(healed, battle(healed, "second", "fled"), "2026-07-16T16:03:00.000Z");
  const late = settleWildBattleCard(last, battle(last, "late", "captured"), "2026-07-16T16:04:00.000Z");
  const retired = settleWildBattleCard(late, battle(late, "final", "defeated"), "2026-07-16T16:05:00.000Z");
  const assets = [second, card(1), card(2), card(3), card(4), retired];
  const before = JSON.stringify(assets);
  const profile = owner(assets);
  assert.deepEqual(profile.record, { wins: 3, losses: 1, raids: 0 });
  assert.deepEqual(owner([]).record, { wins: 0, losses: 0, raids: 0 });
  const state = createOwnerBoundInitialPlayState(username, "2026-07-16T15:00:00.000Z");
  const raid = createWildsRaidReceipt({
    actorId: username, bossId: "boss:crystal:one", familyId: "crystal-burrower", roundId: "round:one",
    actionId: "action:strike:one", sourceEventId: "wve:raid:one", kind: "action", role: "striker", placement: "fighter",
    contributionBand: "strong", result: "victory", revision: 12, occurredAt: "2026-07-16T16:06:00.000Z", cardProofDigest: second.proof.digest
  });
  const cold = restorePlayState(serializePlayState({ ...state, inventory: assets, raidEvents: [raid, raid] }), username);
  const reopened = createOwnerPublicWildzProfile({ username, assets: cold.inventory, raidEvents: cold.raidEvents });
  assert.deepEqual(reopened.record, { wins: 4, losses: 1, raids: 0 });
  const proofs: BattleProof[] = [];
  profileBattleRecord({ assets: cold.inventory, raidEvents: cold.raidEvents }, proof => proofs.push(proof));
  assert.deepEqual(proofs.map(row => row.outcome), ["wins", "wins", "wins", "losses", "wins"]);
  assert.equal(proofs.at(-1)?.digest, raid.receiptDigest);
  assert.equal(new Set(proofs.map(row => row.digest)).size, 5);
  assert.ok(proofs.slice(0, 4).every(row => row.receipt?.startsWith("sha256:")));
  const original = createPublicWildzProfileRecord({ ...profile, record: { wins: 0, losses: 0, raids: 2 } }, "https://wildz.quest/u/player");
  original.vaultPacket = createWildzProfileVaultPacket(assets)!;
  const read = () => resolvePublicWildzProfileRecord(username, { adapter: {
    readAppStateByUrl: async () => JSON.parse(JSON.stringify(original)), publishPublicStore: async () => assert.fail("No publication")
  } });
  const published = (await read())!;
  assert.deepEqual(published.profile.record, { wins: 3, losses: 1, raids: 2 });
  const seed = await prepareWildzProfilePageSeed(published, async () => assert.fail("Already held"));
  assert.deepEqual(readWildzProfileVaultPacket(seed.vaultPacket!), assets);
  const publicRows: BattleProof[] = [];
  const retained = readWildzProfileVaultPacket(seed.vaultPacket!);
  assert.ok(Array.isArray(retained));
  profileBattleRecord({ assets: retained }, proof => publicRows.push(proof));
  assert.deepEqual(publicRows, proofs.slice(0, 4));
  assert.equal(JSON.stringify(assets), before);
  for (const visible of [profile, seed.profile]) {
    const html = renderToStaticMarkup(<WildzProfileSheet profile={visible} />);
    assert.match(html, /aria-label="Battle record".*<b>3<\/b>Wins.*<b>1<\/b>Losses/);
  }
  original.profile = reopened;
  assert.equal(await read(), null, "the restored inventory has different proof digests and cannot reuse the previous packet");
  original.vaultPacket = createWildzProfileVaultPacket(cold.inventory)!;
  assert.deepEqual((await read())?.profile.record, reopened.record, "preserve results carried outside the cards");
  assert.equal(sanitizePublicWildzProfile({ username, record: { wins: 1000001 } }).record.wins, 1000001);
});

test("one replayed team Arena victory counts once across both living cards", () => {
  const cards = [card(0), card(1, "voltray-1")];
  const path = createArenaPath(username), opponent = projectCampaignOpponent(path);
  let session = createCanonicalArenaSession({ roster: cards, path, opponent });
  for (let i = 0; i < 1000 && !session.canonical.terminal; i++) {
    session = advanceCanonicalArenaSession(session, { moveX: 1, light: true });
  }
  const result = projectCanonicalArenaResult(session)!;
  assert.equal(result.outcome, "victory");
  const completedAt = "2026-07-16T16:05:00.000Z";
  const canonicalReceipt = sealArenaReceipt({
    definition: session.definition, transcript: createArenaTranscript(session.definition, session.canonical, session.verification),
    priorConditions: Object.fromEntries(session.definition.teams.flatMap(team => team.fighters.map(fighter => [fighter.assetId, fighter.condition]))),
    encounterId: opponent.id, checkpointId: "arena:path:profile", actorId: username,
    authority: { kind: "offline-pending", deviceId: "device:player" }, publication: { state: "pending", revision: 0 }, createdAt: completedAt
  }, session.verification);
  const settlement = recoverArenaSettlement(createArenaSettlement({
    cards, result, playerSide: 0, completedAt, canonicalReceipt, verification: session.verification
  }), session.verification);
  for (const asset of settlement.cards) assert.equal(owner([asset]).record.wins, 1);
  const rows: BattleProof[] = [];
  profileBattleRecord({ assets: settlement.cards }, proof => rows.push(proof));
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.event, settlement.id);
  assert.deepEqual(owner(settlement.cards).record, { wins: 1, losses: 0, raids: 0 });
});

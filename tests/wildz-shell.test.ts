import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(path, "utf8");

test("cold launch restores the local look alongside the checkpoint before showing the explorer",()=>{
  const shell=read("src/features/shell/WildzApp.tsx");
  const boot=shell.slice(shell.indexOf("const snapshot = await bootstrapWildzContinuity"),shell.indexOf("const completeGenesis"));
  assert.match(boot,/const openingLook = [\s\S]*readOpeningLook\(snapshot\)[\s\S]*await runtimeCheckpointStore\.read[\s\S]*await openingLook[\s\S]*if \(!active\) return;[\s\S]*setWorn\(initialLook\)[\s\S]*acceptSnapshot\(snapshot\)/);
  assert.match(shell,/character=\{campaignCharacter\} look=\{equipped\}/);
});

test("sleeping explorer cue stays in the world label layer under open panels",()=>{
  const explorer=read("src/features/play/WildsExplorer.tsx");
  assert.match(explorer,/sleeping && !remote \? <Html [^>]*zIndexRange=\{\[10, 0\]\}[^>]*pointerEvents: "none"[^>]*>\s*<span [^>]*wilds-sleep-cue/);
});

test("root page renders one persistent Wildz app", () => {
  const source = read("app/page.tsx");
  assert.match(source, /<WildzApp/);
  assert.doesNotMatch(source, /PublicStorefront|Header|Footer/);
});

test("Wildz app owns the game and overlay state", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  assert.equal(source.match(/<PlayCampaign\b/g)?.length, 1);
  assert.match(source, /enabled=\{!standaloneMarket\}/);
  assert.match(source, /marketOnly=\{standaloneMarket\}/);
  assert.match(source, /initialOverlay/);
  assert.match(source, /wildz-app/);
});

test("optional shell surfaces stay off the first-world-draw path", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  for (const name of ["Profile", "Vault"]) {
    assert.doesNotMatch(source, new RegExp(`import \\{ Wildz${name}Sheet \\} from`));
    const sheet = `Wildz${name}Sheet`;
    assert.ok(source.includes(`const { Panel: ${sheet}, load: load${sheet} } = createPrewarmedPanel(
  () => import("@/features/profile/${sheet}").then(module => module.${sheet})
)`));
  }
  // Market must remain available synchronously; its split production chunk
  // failed to present during the real browser smoke test.
  assert.match(source, /import \{ WildzMarketSheet \} from/);
  const surfaceWarmup = source.slice(source.indexOf("// Optional surfaces"), source.indexOf("const campaignExplorer"));
  assert.match(surfaceWarmup, /if \(!worldPainted \|\| standaloneMarket\) return/);
  assert.match(surfaceWarmup, /loadWildzProfileSheet, loadWildzVaultSheet,[\s\S]*await nextWarmupPaint\(\)/);
  assert.match(surfaceWarmup, /for \(const load of[\s\S]*await wildzGameplayBackground\.run/);
  assert.doesNotMatch(surfaceWarmup, /Promise\.all/);
});

test("Wildz creates identity before deterministic character genesis and enters play immediately", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  assert.match(source, /bootstrapWildzContinuity/);
  assert.match(source, /generateIdentityBoundWildzCharacter/);
  assert.doesNotMatch(source, /<WildzInWorldOnboarding|chooseExplorer|WildzGender/);
  assert.match(source, /ownerReceizId=\{ownerUsername\}/);
  assert.match(source, /setCharacter\(snapshot\.character\)/);
  assert.match(source, /character=\{campaignCharacter\}/);
  assert.doesNotMatch(source, /WILDZ_CHARACTER_STORAGE_KEY|WILDS_AVATAR_KEY/);
});

test("automatic explorer genesis persists its deterministically derived rendered style", () => {
  const source = readFileSync("src/features/shell/WildzApp.tsx", "utf8");
  const genesis = source.slice(source.indexOf("const completeGenesis"), source.indexOf("const saveProfileIdentity"));
  assert.match(genesis, /avatarStyle:\s*next\.gender/);
  assert.match(genesis, /playerContinuity/);
  assert.match(genesis, /generateIdentityBoundWildzCharacter/);
  assert.doesNotMatch(genesis, /Date\.now\(\)|onChooseExplorer/);
});

test("first entry has no gender or explorer selection gate", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  assert.doesNotMatch(source, /Choose your explorer|Female explorer|Male explorer|onChooseExplorer/);
  assert.match(source, /interactionEnabled=\{Boolean\(campaignCharacter\)\}/);
});

test("a Vault without a display name keeps its restored Receiz username visible in the game HUD", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  assert.match(source, /playerDisplayName=\{ownerDisplayName \?\? `@\$\{ownerUsername\}`\}/);
  assert.match(source, /savedProfileName && savedProfileName\.keyId === identity\?\.keyId/);
  assert.match(source, /: identity\?\.displayName/);
});

test("every admitted identity stays in Wildz when delegated world authority is unavailable", () => {
  const source = read("src/features/shell/WildzApp.tsx");

  assert.match(source, /connectWildzProofSession/);
  assert.doesNotMatch(source, /continueLocalIdentity|\/api\/auth\/receiz\/start/);
  assert.doesNotMatch(source, /WildzWorldConnectRequiredError|window\.location\.assign|connectUrl/);
});

test("a matching proof session connects the Kai world before best-effort Receiz publication", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  const matched = source.indexOf("wildzRemoteSessionMatchesIdentity(identity, session)");
  const connected = source.indexOf("setProofSessionConnected(true)", matched);
  const bootstrap = source.indexOf("bootstrapWildzSharedWorld", matched);

  assert.ok(matched >= 0);
  assert.ok(connected > matched);
  assert.ok(bootstrap > connected);
  assert.doesNotMatch(source.slice(matched, bootstrap), /await bootstrapWildzSharedWorld/);
});

test("fresh genesis, Identity Seal restore, and identity-bearing Vault restore converge on the same snapshot gate", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  const genesis = source.slice(source.indexOf("const completeGenesis"), source.indexOf("const restoreArtifact"));
  const restore = source.slice(source.indexOf("const restoreArtifact"), source.indexOf("const persistPlayState"));
  const initialize = source.slice(source.indexOf("const initialize"), source.indexOf("const completeGenesis"));

  assert.match(genesis, /acceptSnapshot\(snapshot\)/);
  assert.match(restore, /acceptSnapshot\(next\)/);
  assert.match(initialize, /const resumed = await resumePendingWildzVault[\s\S]*const next = \{\s*session: resumed\.restore\.session,\s*playState: resumed\.restore\.playState,[\s\S]*resetCheckpointAfterRestore\(next\);\s*acceptSnapshot\(next\)/);
  assert.match(initialize, /const snapshot = await bootstrapWildzContinuity\(window\.localStorage(?:\s*,|\))/);
  assert.match(initialize, /acceptSnapshot\(snapshot\)/);
});

test("proof-sealed Vault recovery never asks the authenticated Vault owner to sign in again", () => {
  const source = read("src/features/shell/WildzApp.tsx");

  assert.doesNotMatch(source, /vaultPromptMode|setVaultPromptMode/);
  assert.doesNotMatch(source, /Connect Receiz|Not now|Dismiss Vault prompt|Vault owner required|Sign in as Vault owner/);
});

test("gameplay mounts immediately as soon as proof-native identity continuity exists", () => {
  const source = read("src/features/shell/WildzApp.tsx");

  assert.doesNotMatch(source, /identity\.remoteStatus === "connected" \|\| offlinePracticeAccepted/);
  assert.match(source, /continuity && identity && campaignCharacter \? <PlayCampaign/);
  assert.match(source, /interactionEnabled=\{Boolean\(campaignCharacter\)\}/);
  assert.doesNotMatch(source, /Continue offline|offlinePracticeAccepted/);
});

test("local gameplay stays mounted while every authenticated world mutation waits for the exact proof session", () => {
  const shell = read("src/features/shell/WildzApp.tsx");
  const campaign = read("src/features/play/PlayCampaign.tsx");
  const multiplayer = read("src/features/play/use-wilds-multiplayer.ts");
  const world = read("src/features/play/use-wilds-world.ts");

  assert.match(shell, /networkEnabled=\{Boolean\(character\) && proofSessionConnected\}/);
  assert.match(shell, /walletAuthorityGeneration=\{proofSessionGeneration \|\| identity\.keyId\}/);
  assert.match(shell, /walletReadIdentityKey=\{identity\.localAuthority === "verified" \? identity\.keyId : undefined\}/);
  assert.match(campaign, /networkEnabled:\s*boolean/);
  assert.match(campaign, /useWildsWorld\(\{[\s\S]*enabled,\s*networkEnabled,/);
  assert.match(multiplayer, /if \(!latest\.current\.enabled\) throw new Error\("wilds_multiplayer_session_required"\)/);
  assert.match(world, /if \(!input\.enabled\) throw new Error\("wilds_world_session_required"\)/);
});

test("matching Identity Seal upgrades a proof Vault login without clearing the loaded Vault", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  const acceptStart = source.indexOf("const acceptSnapshot");
  const accept = source.slice(acceptStart, source.indexOf("useEffect(() => {", acceptStart));
  const campaign = source.slice(source.indexOf("<PlayCampaign"), source.indexOf("</PlayCampaign>"));

  assert.match(source, /sameWildzPlayerCoordinate/);
  assert.match(source, /deriveWildzVaultCardAdmission/);
  assert.match(source, /connectWildzProofSession\(identity,\s*\{\s*vaultAdmission/);
  assert.match(accept, /sameWildzPlayerCoordinate\(previous\.session\.actorId,\s*snapshot\.session\.actorId\)/);
  assert.equal(accept.match(/setProofSessionConnected\(false\)/g)?.length, 1);
  assert.match(accept, /if \(!previous \|\| !sameWildzPlayerCoordinate\(previous\.session\.actorId, snapshot\.session\.actorId\)\) \{\s*setProofSessionConnected\(false\)/);
  assert.match(campaign, /key=\{`\$\{identity\.keyId\}:\$\{identity\.actorId\}:\$\{identityActivationRevision\}`\}/);
  assert.doesNotMatch(campaign.match(/key=\{[^\n]+/)?.[0] ?? "", /restoreEpoch/);
});

test("large Vault movement coalesces runtime state without repeating durable Vault persistence", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  const persistStart = source.indexOf("const persistPlayState");
  const persist = source.slice(persistStart, source.indexOf("\n\n  return (", persistStart));

  assert.ok(persistStart >= 0);
  assert.match(source, /createWildzPlayStatePersistenceCoordinator/);
  assert.match(source, /wildz:preserve-state/);
  assert.match(source, /pagehide/);
  assert.match(source, /visibilitychange/);
  assert.match(persist, /\.schedule\(\{/);
  assert.match(persist, /const identityTruthChanged = cardTruthChanged \|\| worldTruthChanged/);
  assert.match(persist, /durableChanged: identityTruthChanged/);
  assert.match(persist, /inventoryChanged: cardTruthChanged/);
  assert.doesNotMatch(source, /vaultSavePendingRef/);
  assert.doesNotMatch(persist, /void saveWildzContinuityPlayState\(/);
});

test("refresh restores the latest runtime position even before a durable play snapshot exists", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  const initialize = source.slice(source.indexOf("const initialize"), source.indexOf("const completeGenesis"));
  const preservation = source.slice(source.indexOf("const flushLatestRuntimeCheckpoint"), source.indexOf("const connect", source.indexOf("const flushLatestRuntimeCheckpoint")));

  assert.match(initialize, /const checkpointBaseline = snapshot\.playState \?\? createOwnerBoundInitialPlayState/);
  assert.match(initialize, /snapshot\.playState = await runtimeCheckpointStore\.read/);
  assert.doesNotMatch(initialize, /if \(snapshot\.playState\) snapshot\.playState = await runtimeCheckpointStore\.read/);
  assert.match(preservation, /runtimeCheckpointStore\.write\(/);
  assert.match(preservation, /window\.addEventListener\("pagehide", flushLatestRuntimeCheckpoint\)/);
  assert.match(preservation, /document\.visibilityState === "hidden"/);
  assert.match(preservation, /if \(exitPreservationStarted\) return/);
  assert.match(preservation, /exitPreservationStarted = false/);
});

test("legacy OAuth callback query parameters are cleared without restarting an external login", () => {
  const source = read("src/features/shell/WildzApp.tsx");
  const initialize = source.slice(source.indexOf("const initialize"), source.indexOf("const completeGenesis"));
  const callbackError = initialize.indexOf('searchParams.has("receiz_error")');
  const clearQuery = initialize.indexOf("clearWildzAuthQuery()", callbackError);

  assert.ok(callbackError >= 0 && clearQuery > callbackError);
  assert.doesNotMatch(source, /Retry Receiz|continueWildzEntry/);
});

test("global shell is edge-to-edge and safe-area aware", () => {
  const styles = read("app/globals.css");
  assert.match(styles, /\.wildz-app-shell\s*\{[\s\S]*?height:\s*100dvh/);
  assert.match(styles, /env\(safe-area-inset-top\)/);
  assert.match(styles, /overscroll-behavior:\s*none/);
  assert.match(styles, /\.wildz-app\s*>\s*\.wilds-play-panel[\s\S]*?position:\s*absolute/);
  assert.match(styles, /\.wildz-app\s+\.wilds-header\s*\{\s*display:\s*none/);
});

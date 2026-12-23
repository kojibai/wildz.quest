import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("public profile responses cannot retain the previous Vault revision in shared caches", () => {
  const route = readFileSync("app/api/profiles/[handle]/route.ts", "utf8");
  assert.match(route, /"cache-control": "no-store"/);
  assert.doesNotMatch(route, /max-age|stale-while-revalidate/);
});

test("both the short profile link and the existing Receiz path open the same player document directly", () => {
  const canonical = readFileSync("app/u/[handle]/page.tsx", "utf8");
  const alias = readFileSync("app/[username]/page.tsx", "utf8");
  assert.match(canonical, /<WildzPublicProfilePage/);
  assert.doesNotMatch(canonical, /WildzApp|initialOverlay/);
  const page = readFileSync("src/features/profile/WildzPublicProfilePage.tsx", "utf8");
  assert.match(page, /fetchPublicWildzProfile\(username(?:,|\))/);
  assert.doesNotMatch(page, /PlayCampaign|WildzApp|canvas/);
  assert.match(canonical, /publicWildzProfilePath\(username\)/);
  assert.doesNotMatch(canonical, /marketplace|PublicStorefront/);
  assert.doesNotMatch(canonical, /encodeURIComponent\(username\)/);
  assert.match(alias, /from "\.\.\/u\/\[handle\]\/page"/);
  assert.match(alias, /WildzPlayerPage\(profileParams\(props\)\)/);
  assert.doesNotMatch(alias, /permanentRedirect\(|redirect\(/);
});

test("shared profiles recover and publish through Receiz instead of a local placeholder", () => {
  const shell = readFileSync("src/features/shell/WildzApp.tsx", "utf8");
  const route = readFileSync("app/api/profiles/[handle]/route.ts", "utf8");
  const adapter = readFileSync("src/lib/receiz/wildz-profile-adapter.ts", "utf8");
  assert.match(shell, /const remoteRequest = overlay\?\.kind === "profile" && !viewingOwnProfile \? overlay : null;/);
  assert.match(shell, /fetchPublicWildzProfile\(remoteRequest\.username\)/);
  assert.match(shell, /publishCurrentWildzProfile\(profilePublicationRequest\.profile, profilePublicationRequest\.assets, globalThis\.fetch/);
  assert.match(shell, /publish: async \(signal, progress\)/);
  assert.match(shell, /publication\.stop\(\)/);
  assert.doesNotMatch(shell, /const surface = overlay\?\.kind === "profile" \? "profile" : "gameplay"/);
  assert.match(shell, /locallyTransferredWildzAssetIds\(window\.localStorage/);
  assert.match(shell, /transferredWildzCrewAssetIds\(live\.crewCustody,[\s\S]*readWildzArtifactCrewCustody\(inspection\)\)/);
  assert.match(shell, /startWildzProfilePublication/);
  assert.match(shell, /setOwnerPublicationStatus/);
  assert.match(shell, /shareEnabled=\{[^}]*ownerPublicationStatus === "ready"/);
  assert.match(shell, /This Wildz profile has not been published yet/);
  assert.match(route, /resolveWildzCookieActor/);
  assert.match(route, /createReceizWildzPublicRepository/);
  assert.match(route, /loadVerifiedWildzPublicOwnershipAuthority/);
  assert.match(route, /requireCurrentWildzPublicOwner/);
  assert.doesNotMatch(route, /card\.manifest\.ownerReceizId/);
  assert.match(route, /wildz_public_profile_card_unverified/);
  assert.match(route, /x-wildz-public-projection/);
  assert.doesNotMatch(route, /playerReceizAccessToken|session\.accessToken|delegatedAccessToken/);
  assert.match(adapter, /WildzPublicProjectionRepository/);
  assert.doesNotMatch(adapter, /^(?:const|let) .*new Map/m);
});

test("the owner Profile and Vault project the complete source inventory without waiting for publication", () => {
  const shell = readFileSync("src/features/shell/WildzApp.tsx", "utf8");
  const preparation = shell.slice(shell.indexOf("const ownerSourceProfile"), shell.indexOf("const profileOwnerKeyId"));
  assert.match(preparation, /assets:\s*ownerPlayState\.inventory/);
  assert.doesNotMatch(preparation, /assets:\s*publishableOwnerAssets/);
  assert.match(shell, /profile=\{\(viewingOwnProfile \? ownerSourceProfile : remoteProfile\)!\}/);
  assert.match(shell, /cards=\{ownerSourceProfile\.vault\}/);
});

test("own-profile share controls always respond while reporting durable publication state", () => {
  const sheet = readFileSync("src/features/profile/WildzProfileSheet.tsx", "utf8");
  assert.match(sheet, /shareEnabled/);
  assert.doesNotMatch(sheet, /disabled=\{!shareEnabled\}/);
  assert.match(sheet, /Public profile publication is still syncing/);
  assert.match(sheet, /document\.execCommand\("copy"\)/);
  assert.match(sheet, /aria-label=\{publicationMessage\}/);
  assert.doesNotMatch(sheet, /Publish profile|onPublish/);
  assert.doesNotMatch(sheet, /Receiz verified<\/p>/);
  assert.match(sheet, /profileLinkAction/);
  assert.match(sheet, /data-state=\{profileLinkAction/);
  assert.match(sheet, /aria-busy=\{profileLinkAction/);
});

test("a canonical profile URL always resolves the requested public profile rather than local viewer state", () => {
  const shell = readFileSync("src/features/shell/WildzApp.tsx", "utf8");
  assert.match(shell, /overlay\.mode !== "public"/);
  assert.match(shell, /const remoteRequest = overlay\?\.kind === "profile" && !viewingOwnProfile \? overlay : null;/);
  assert.match(shell, /fetchPublicWildzProfile\(remoteRequest\.username\)/);
});

test("only the owner profile exposes compact identity edit and image controls", () => {
  const sheet = readFileSync("src/features/profile/WildzProfileSheet.tsx", "utf8");
  const shell = readFileSync("src/features/shell/WildzApp.tsx", "utf8");
  assert.match(sheet, /editable/);
  assert.match(sheet, /onSaveProfile/);
  assert.match(sheet, /accept="image\/png,image\/jpeg,image\/webp"/);
  assert.match(sheet, /aria-label="Edit profile"/);
  assert.doesNotMatch(shell, /username-control|Choose your Receiz username/);
});

test("profile edit control reserves the overlay close-button hit area", () => {
  const css = readFileSync("app/globals.css", "utf8");
  assert.match(css, /\.wildz-profile-head\s*\{[^}]*padding-right:\s*(?:9[6-9]|1\d{2})px/);
  assert.match(css, /\.wildz-profile-edit-trigger\s*\{[^}]*right:\s*5[0-9]px/);
  assert.match(css, /\.wildz-overlay-dismiss\s*\{[^}]*z-index:\s*(?:1[3-9]\d|[2-9]\d{2})/s);
  assert.match(css, /\.wildz-profile-sheet\s*\{[^}]*isolation:\s*isolate/s);
});

test("connecting an Identity Seal never downgrades complete source-profile publication to the card queue", () => {
  const shell = readFileSync("src/features/shell/WildzApp.tsx", "utf8");
  assert.match(shell, /publishSourceProfile: identity\?\.localAuthority === "verified"/);
  assert.doesNotMatch(shell, /publishSourceProfile: !proofSessionConnected/);
  assert.match(shell, /startWildzSessionReconnect/);
});

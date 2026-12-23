import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  dismissIncomingChallengeWhenBlocked,
  shareWildzInviteWhenEnabled,
  shouldShowIncomingChallenge
} from "../src/features/play/wilds-multiplayer-controls";

const read = (path: string) => readFileSync(path, "utf8");

test("world HUD is one proof-bound explorer capsule, one objective, and orientation", () => {
  const hud = read("src/features/play/WildzReferenceHud.tsx");
  assert.match(hud, /projectWildsExplorerAppearance\(character\)/);
  assert.match(hud, /character\.digest/);
  assert.match(hud, /wildz-explorer-portrait/);
  assert.match(hud, /model\.player\.level/);
  assert.match(hud, /model\.energy\.current/);
  assert.match(hud, /wildz-mission-chip/);
  assert.match(hud, /<WildzMinimap/);
  assert.match(hud, /className="wildz-identity-home"/);
  assert.match(hud, /className="wildz-mission-home"/);
  assert.match(hud, /className="wildz-map-home"/);
  assert.match(hud, /const explorerName = model\.player\.displayName \|\| model\.player\.username;/);
  assert.match(hud, /<strong>\{explorerName\}<i>✓<\/i><\/strong>/);
  assert.doesNotMatch(hud, /activeCard|WildsCreatureThumbnail|wildz-companion-vitality/);
  assert.doesNotMatch(hud, /wildz-status-rail|wildz-xp-meter/);
});

test("campaign projects one modal owner and gates underlying world input", () => {
  const campaign = read("src/features/play/PlayCampaign.tsx");

  assert.match(campaign, /const modalOwner = projectPlayShellOwner/);
  assert.match(campaign, /const combatSurface = projectPlayCombatSurface\(\{[\s\S]*trainer:[\s\S]*wild:[\s\S]*pvp:/);
  assert.match(campaign, /combat: combatSurface !== null/);
  assert.match(campaign, /trainer: Boolean\(activeTrainer && activeAsset && trainerEncounter/);
  assert.match(campaign, /map: mapOpen/);
  assert.match(campaign, /exclusiveOwner=\{exclusiveOwner\}/);
  assert.match(campaign, /const worldInteractionEnabled = canAcceptPlayShellInput\(interactionEnabled, modalOwner, commandPanelOpen\)/);
  assert.match(campaign, /if \(!worldInteractionEnabled\) return/);
  assert.match(campaign, /searchEnabled=\{worldInteractionEnabled && \(creationPlacing \|\| discoveryActive \|\| Boolean\(stewardPlacementMode\) \|\| continuousBuilder.open \|\| burrowBuilder.open\)\}/);
  assert.match(campaign, /if\s*\(creationPlacing\)\s*\{\s*creationPoint\.current\?\.\(/);
  assert.match(campaign, /onPlacementModeChange=\{setCreationPlacing\}/);
});

test("exclusive ownership dismisses multiplayer expansions and blocks roster and challenge actions", () => {
  const campaign = read("src/features/play/PlayCampaign.tsx");
  const statusHud = read("src/features/play/WildsBalancedStatusHud.tsx");
  const multiplayer = read("src/features/play/WildsMultiplayer.tsx");

  assert.match(campaign, /<WildsBalancedStatusHud[\s\S]*blocked=\{backgroundHomesBlocked\}[\s\S]*dismissSignal=\{commandDismissSignal\}[\s\S]*interactionEnabled=\{worldInteractionEnabled\}/);
  assert.match(statusHud, /const homeInteractionEnabled = interactionEnabled && !blocked;/);
  assert.match(statusHud, /<WildsMultiplayer[\s\S]*dismissSignal=\{dismissSignal\}[\s\S]*interactionEnabled=\{homeInteractionEnabled\}/);
  assert.match(multiplayer, /dismissSignal: number/);
  assert.match(multiplayer, /interactionEnabled: boolean/);
  assert.match(multiplayer, /setRosterOpen\(false\);[\s\S]*selectPlayer\(null\);/);
  assert.match(multiplayer, /if \(interactionEnabled && !dismissalChanged\) return;[\s\S]*closeMessenger\(\)/);
  assert.match(multiplayer, /className=\{`wilds-live-badge[\s\S]*disabled=\{!interactionEnabled\}/);
  assert.match(multiplayer, /disabled=\{!interactionEnabled \|\| !canInteract\}/);
  assert.match(multiplayer, /if \(!interactionEnabled\) return;[\s\S]*multiplayer\.offerChallenge/);
  assert.match(multiplayer, /disabled=\{!challengeInteractionEnabled\}[\s\S]*multiplayer\.answerChallenge/);
});

test("exclusive ownership suppresses an incoming multiplayer challenge", () => {
  const incomingChallenge = { id: "challenge-1" };

  assert.equal(shouldShowIncomingChallenge(true, incomingChallenge), true);
  assert.equal(shouldShowIncomingChallenge(false, incomingChallenge), false);
  assert.equal(shouldShowIncomingChallenge(true, null), false);
});

test("exclusive ownership safely declines an incoming multiplayer challenge", async () => {
  const answers: Array<{ id: string; action: "accept" | "decline" }> = [];

  const dismissed = await dismissIncomingChallengeWhenBlocked(
    false,
    "challenge-1",
    async (id, action) => {
      answers.push({ id, action });
    }
  );

  assert.equal(dismissed, true);
  assert.deepEqual(answers, [{ id: "challenge-1", action: "decline" }]);
});

test("exclusive ownership prevents invite creation and sharing", async () => {
  let createCalls = 0;
  let shareCalls = 0;

  const result = await shareWildzInviteWhenEnabled(
    false,
    async () => {
      createCalls += 1;
      return "https://wildz.quest/?wildsJoin=room";
    },
    async () => {
      shareCalls += 1;
      return "shared" as const;
    }
  );

  assert.equal(result, null);
  assert.equal(createCalls, 0);
  assert.equal(shareCalls, 0);
});

test("multiplayer UI connects exclusive ownership to incoming challenge and share guards", () => {
  const multiplayer = read("src/features/play/WildsMultiplayer.tsx");

  assert.match(multiplayer, /shouldShowIncomingChallenge\(challengeInteractionEnabled, multiplayer\.incomingChallenge\)/);
  assert.match(multiplayer, /shareWildzInviteWhenEnabled\([\s\S]*interactionEnabled,[\s\S]*multiplayer\.createInviteLink/);
  assert.match(multiplayer, /className="wilds-live-share"[\s\S]*disabled=\{!interactionEnabled\}/);
});

test("multiplayer dismissal depends on a stable player-selection action", () => {
  const hook = read("src/features/play/use-wilds-multiplayer.ts");
  const controls = read("src/features/play/WildsMultiplayer.tsx");

  assert.match(hook, /const selectPlayer = useCallback\(\(player: WildsPresence \| null\) => setSelectedPlayerId\(player\?\.playerId \?\? null\), \[\]\);/);
  assert.match(hook, /selectedPlayerId,[\s\S]*?selectPlayer,/);
  assert.match(controls, /const \{ selectPlayer \} = multiplayer;/);
  assert.match(controls, /selectPlayer\(null\);[\s\S]*?\}, \[dismissSignal, interactionEnabled, modalOwned, selectPlayer\]\);/);
});

test("campaign removes duplicate world chrome and persistent distant trainer navigation", () => {
  const campaign = read("src/features/play/PlayCampaign.tsx");
  for (const legacy of ["wilds-hud-top", "wilds-resource-strip", "runner-card", "wilds-mission-meter", "wilds-trainer-navigator"]) {
    assert.doesNotMatch(campaign, new RegExp(legacy));
  }
  const hudStart = campaign.indexOf("<WildzReferenceHud");
  const hudEnd = campaign.indexOf("/>", hudStart);
  const hudMount = campaign.slice(hudStart, hudEnd);
  assert.match(hudMount, /character=\{character\}/);
  assert.doesNotMatch(hudMount, /activeCard|condition/);
});

test("visible trainers remain directly tappable and show challenge copy only within twelve meters", () => {
  const world = read("src/features/play/WildsWorldCanvas.tsx");
  assert.match(world, /onClick=\{onSelect \? \(event\) => \{ event\.stopPropagation\(\); onSelect\(trainer\); \} : undefined\}/);
  assert.match(world, /onSelect=\{playerTapEnabled \? onSelectTrainer : undefined\}/);
  assert.match(world, /distance <= 12/);
  assert.match(world, /wilds-trainer-challenge-prompt/);
  assert.match(world, /Battle trainer/);
});

test("building taps pass through nearby actors and food to the placement surface", () => {
  const campaign = read("src/features/play/PlayCampaign.tsx");
  const world = read("src/features/play/WildsWorldCanvas.tsx");
  assert.match(campaign, /const placingInWorld = creationPlacing \|\| burrowBuilder.open \|\| continuousBuilder.open \|\| !!stewardPlacementMode/);
  assert.match(campaign, /playerTapEnabled=\{worldInteractionEnabled && !placingInWorld\}/);
  assert.match(world, /onSelect=\{playerTapEnabled \? onSelectPlayer : undefined\}/);
  assert.match(world, /interactive=\{playerTapEnabled\}/);
  assert.match(world, /onInteractSource=\{playerTapEnabled \? onInteractResource : undefined\}/);
  assert.match(world, /onCollect=\{playerTapEnabled \? onCollectClearance : undefined\}/);
});

test("mobile HUD reserves corners and leaves target prompts unobstructed", () => {
  const css = read("app/globals.css");
  assert.match(css, /\.wildz-explorer-capsule\s*\{/);
  assert.match(css, /\.wilds-trainer-challenge-prompt\s*\{/);
  assert.match(css, /@media \(max-width: 640px\)[\s\S]*\.wildz-explorer-capsule/s);
});

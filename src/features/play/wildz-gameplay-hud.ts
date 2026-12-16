import type {WorldPoint} from "./wilds-world-frame";
import {playerBreathReadout,projectPlayerBreathState} from "./player-breath-energy";
import { livingMissionTitle, selectedCard, selectedAsset, exactCompanionProgress, type PlayState } from "./game-state";
import {projectWildsExplorerProgress} from "./wilds-explorer-progression";

const percent = (value: number) => Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));

export type WildzHudModel = {
  player: { username: string; displayName: string; level: number; rank: string };
  companion: { id: string; name: string; level: number; bond: number };
  energy: { current: number; maximum: 100; breaths?: ReturnType<typeof playerBreathReadout> };
  xp: { current: number; progress: number; levelXp:number;nextLevelAt:number|null;remaining:number;achievementCount:number };
  mission: { title: string; progress: number };
  location: WorldPoint;
};

export function projectWildzHud(
  state: PlayState,
  identity: { username: string; displayName: string },
  kaiUPulse?:number
): WildzHudModel {
  const energyState=kaiUPulse===undefined?state:projectPlayerBreathState(state,kaiUPulse);
  const companion = selectedCard(state);
  const asset = selectedAsset(state);
  const progression = asset ? exactCompanionProgress(state, asset) : { level: 1, xp: 0, bond: 0 };
  const explorer=projectWildsExplorerProgress(state);
  const username = identity.username.trim();
  const displayName = identity.displayName.trim();
  // Profile saves use "Wildz Explorer" for a blank name.
  const handle = username.replace(/^@/, "");
  const hasName = displayName && displayName !== "Wildz Explorer" && displayName.replace(/^@/, "") !== handle;
  const automatic = !handle || /^wildz_[0-9a-f]{16}$/i.test(handle);
  return {
    player: {
      username,
      displayName: hasName ? displayName : automatic ? "Wildz Explorer" : `@${handle}`,
      level: explorer.level,
      rank: state.worldRank
    },
    companion: {
      id: companion.id,
      name: companion.name,
      level: progression.level,
      bond: progression.bond
    },
    energy: { current: percent(energyState.energy), maximum: 100, ...(energyState.playerBreaths?{breaths:playerBreathReadout(energyState.playerBreaths)}:{}) },
    xp: {current:explorer.xp,progress:explorer.progress,levelXp:explorer.levelXp,nextLevelAt:explorer.nextLevelAt,remaining:explorer.remaining,achievementCount:explorer.achievementCount},
    mission: { title: livingMissionTitle(state), progress: Math.min(99, percent(state.missionProgress)) },
    location: state.player
  };
}

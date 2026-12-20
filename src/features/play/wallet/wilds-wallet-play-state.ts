import type { PlayState } from "@/features/play/game-state";
import type { WildsWalletReadResponse } from "./wilds-wallet-controller";
import { availableWildsFood } from "../wilds-nourishment";

export type WildsWalletPlayStateSeed = Readonly<{
  resourceUnits: number;
  creatureCards: number;
  unavailableCreatureCards: number;
}>;

export function projectWildsWalletResourceUnits(state: Pick<PlayState, "beans" | "fusionSparks" | "ascensionCatalysts" | "playerNourishment">, nourishment=state.playerNourishment) {
  return state.beans + state.fusionSparks + state.ascensionCatalysts.length + availableWildsFood(nourishment).length;
}

export function projectWildsWalletPlayStateSeed(state: Pick<PlayState, "beans" | "fusionSparks" | "ascensionCatalysts" | "inventory" | "playerNourishment">): WildsWalletPlayStateSeed {
  return Object.freeze({
    resourceUnits: projectWildsWalletResourceUnits(state),
    creatureCards: state.inventory.length,
    unavailableCreatureCards: state.inventory.filter((asset) => asset.status === "listed" || asset.status === "suspended" || asset.status === "revoked").length
  });
}

export function seedWildsWalletFromPlayState(
  response: WildsWalletReadResponse,
  seed: WildsWalletPlayStateSeed
): WildsWalletReadResponse {
  return Object.freeze({
    ...response,
    summary: Object.freeze({
      ...response.summary,
      assetCountsStatus: "available" as const,
      transferableResourceCount: seed.resourceUnits,
      transferableCardCount: seed.creatureCards,
      reservedCardCount: seed.unavailableCreatureCards,
      pendingCount: response.summary.pendingCount ?? 0
    })
  });
}

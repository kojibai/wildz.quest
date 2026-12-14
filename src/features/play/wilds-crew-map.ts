import { trailPartyPositions } from "./trail-card-index";
import { canOperateWildzCrewCard, type WildzCrewCustody } from "../../lib/receiz/wildz-artifact-codec";
import { sameWildzPlayerCoordinate } from "../../lib/receiz/wildz-player-coordinate";
import type { PortableCardAsset } from "./portable-card";
import type { WildsCrewExpedition } from "./wilds-crew-expedition";
import type { WildsCrewTravelEntry } from "./wilds-crew-travel-runtime";

export type WildsCrewMapSource = {
  owner: string;
  custody?: WildzCrewCustody | null;
  cards: readonly PortableCardAsset[];
  expeditions: ReadonlyMap<string, WildsCrewExpedition>;
  runtime: ReadonlyMap<string, WildsCrewTravelEntry>;
};
export type WildsCrewMapMarker = {
  assetId: string;
  ownerId?: string;
  ownerHandle?: string;
  proofDigest?: string;
  remote?: boolean;
  name: string;
  position: { x: number; z: number };
  status: "Roaming" | "Observing" | "Returning" | "Blocked" | "Return blocked" | "Paused" | "Return paused";
  returning: boolean;
};

/** Owner/proof-bound physical positions, independent of the selected companion slots.
 * Never substitute a route destination for a creature's actual location. */
export function projectWildsCrewMap(source?: WildsCrewMapSource): WildsCrewMapMarker[] {
  return projectWildsCrewPositions(source, Infinity, marker => marker);
}

// Use the same checked card for map display and presence. The heartbeat can
// stop at its wire limit without constructing a second index of the vault.
export function projectWildsCrewPositions<T>(source: WildsCrewMapSource | undefined, limit: number,
  project: (marker: WildsCrewMapMarker, card: PortableCardAsset) => T): T[] {
  if (!source?.owner || !source.expeditions.size || limit <= 0) return [];
  const markers: T[] = [];
  const seen = new Set<string>();
  // Sparse expeditions reuse the inventory index. Still resolve every
  // live row and proof below, including a changed row on a retained map.
  const { cards, expeditions } = source;
  const slots = cards.length >= 128 && expeditions.size * 4 < cards.length
    ? trailPartyPositions(cards, [...expeditions.keys()]) : undefined;
  for (let i = 0; i < (slots?.length ?? cards.length); i++) {
    const card = cards[slots ? slots[i]! : i]!;
    const row = source.expeditions.get(card.id);
    if (!row || row.phase === "completed") continue;
    if (seen.has(card.id) || !canOperateWildzCrewCard(card, source.owner, source.custody)) continue;
    seen.add(card.id);
    if (row.assetId !== card.id || row.proofDigest !== card.proof.digest
      || !sameWildzPlayerCoordinate(row.ownerReceizId, source.owner)) continue;
    const candidate = source.runtime.get(card.id);
    const live = candidate?.proofDigest === card.proof.digest ? candidate : undefined;
    const position = live?.position ?? row.actualPosition;
    const spaceId = live?.position ? live.spaceId : row.actualSpaceId;
    if (spaceId !== "wildz.space.outer.v1" || !position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) continue;
    const returning = row.phase === "returning" || row.recallRequested;
    const status = row.phase === "blocked" || live?.blocked ? (returning ? "Return blocked" : "Blocked")
      : live?.paused ? (returning ? "Return paused" : "Paused")
      : returning ? "Returning" : row.phase === "observing" ? "Observing" : "Roaming";
    markers.push(project({ assetId: card.id, name: card.manifest.name, position: { x: position.x, z: position.z }, status, returning }, card));
    if (markers.length >= limit) break;
  }
  return markers;
}

/** Keep distant travelers visible at the minimap rim without changing its scale. */
export function projectWildsCrewMinimapPoint(position: { x: number; z: number }, center: { x: number; z: number }, size = 180, radius = 22) {
  const dx = (position.x - center.x) / radius * size / 2;
  const dz = (position.z - center.z) / radius * size / 2;
  const distance = Math.hypot(dx, dz);
  const scale = distance > size / 2 - 8 ? (size / 2 - 8) / distance : 1;
  return { x: size / 2 + dx * scale, y: size / 2 + dz * scale, distant: scale < 1 };
}

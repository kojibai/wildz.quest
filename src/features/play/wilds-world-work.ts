import {
  prepareQualifiedWildsWorldOutboxEntry,
  enqueueWildsWorldCommand,
  readWildsWorldOutbox,
  acknowledgeWildsWorldCommand,
  restoreWildsWorldEdgeSource,
  projectWildsWorldOutboxCooperatively,
  type WildsWorldOutboxEntry
} from "./wilds-world-outbox";
import type { WildsWorldProjection } from "./wilds-world-state";
import { projectWildsConstructionTerrain, type WildsConstructionTerrainSource } from './wilds-construction-terrain';

import { projectWildsResourceRegion, wildsResourceRegionForPosition } from "./wilds-resource-authority";
import { WILDS_TERRAIN_TILE_SIZE } from "./wilds-terrain-authority";
import { wildsTerrainObstaclesForTile } from "./wilds-terrain-obstacles";
import type { WorldPoint } from "./wilds-world-frame";

export type WildsWorldWork =
  | { kind: "resource-region"; position: WorldPoint }
  | { kind: "prepare"; base: WildsWorldProjection; entry: WildsWorldOutboxEntry; anchorId?: string | null }
  | { kind: "persist"; entry: WildsWorldOutboxEntry }
  | { kind: "read"; actorId: string }
  | { kind: "acknowledge"; actorId: string; commandId: string }
  | { kind: "project"; base: WildsWorldProjection; actorId: string; entries: WildsWorldOutboxEntry[] }
  | { kind: "restore"; base: WildsWorldProjection; actorId: string }
  | { kind: "construction-terrain"; origin?:import("./wilds-world-frame").WorldPoint["origin"]; world: WildsConstructionTerrainSource };

export async function performWildsWorldWork(work: WildsWorldWork) {
  switch (work.kind) {
    case "resource-region": {
      // First contact verifies the exact source in this worker. Only prime
      // its existing terrain caches. Never plan a command or read inventory.
      const { x, z, origin } = work.position;
      const region = wildsResourceRegionForPosition(work.position);
      projectWildsResourceRegion(region.x, region.z, origin);
      wildsTerrainObstaclesForTile(Math.floor(x / WILDS_TERRAIN_TILE_SIZE), Math.floor(z / WILDS_TERRAIN_TILE_SIZE), origin);
      return;
    }
    case "project": return projectWildsWorldOutboxCooperatively(work.base, work.actorId, work.entries);
    case "prepare": return prepareQualifiedWildsWorldOutboxEntry(work.base, work.entry, work.anchorId);
    case "persist": await enqueueWildsWorldCommand(work.entry); return undefined;
    case "read": return readWildsWorldOutbox(work.actorId);
    case "acknowledge": return acknowledgeWildsWorldCommand(work.actorId, work.commandId);
    case "restore": return restoreWildsWorldEdgeSource(work.base, work.actorId);
    case "construction-terrain": return projectWildsConstructionTerrain(work.world as WildsWorldProjection,work.origin);
  }
}

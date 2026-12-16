import { constructionRegion, createWildsConstructionProject } from "./wilds-construction-project";
import { projectWildsProductionPlacementEvidence, type WildsConstructionPlacementRequest } from "./wilds-construction-placement";
import { previewWildsBlueprintPlacement, type WildsConstructionKind } from "./wilds-world-construction";
import { type WildsWorldProjection } from "./wilds-world-state";
import { type WildsConstructionProgress } from "./wilds-construction-component";
import { type WildsMaterialLotV1 } from "./wilds-steward-construction";
import { sameOrigin } from "./wilds-world-frame";

export function previewWildsContinuousBuild(world: WildsWorldProjection, owner: string, kind: WildsConstructionKind, request: WildsConstructionPlacementRequest) {
  const resolve = (region: ReturnType<typeof constructionRegion>) => {
    const project = Object.values(world.constructionProjects).filter(p => p.ownerReceizId === owner && sameOrigin(p.region.origin, region.origin) && p.region.x === region.x && p.region.z === region.z)
      .sort((a, b) => a.projectId.localeCompare(b.projectId))[0];
    const draft = project ?? createWildsConstructionProject({ ownerReceizId: owner, name: "My place", region, commandId: "construction:preview", kaiUPulse: 0 });
    const source = project ? world : { ...world, constructionProjects: { ...world.constructionProjects, [draft.projectId]: draft } };
    const evidence = projectWildsProductionPlacementEvidence(source, draft.projectId, request);
    const placement = previewWildsBlueprintPlacement({ ...evidence, blueprint: evidence.sourceBlueprint, kind });
    return { project: project ?? null, region, placement, request };
  };
  const preview = resolve(constructionRegion(request.pointer));
  // Snapping can cross a region boundary. Admission binds the final position.
  const placedRegion = constructionRegion(preview.placement.transform.position);
  return placedRegion.x === preview.region.x && placedRegion.z === preview.region.z ? preview : resolve(placedRegion);
}

export function projectWildsConstructionSupply(lots: readonly WildsMaterialLotV1[], progress: WildsConstructionProgress) {
  const carried = { hay: 0, timber: 0, stone: 0 };
  const chosen: Record<WildsMaterialLotV1["kind"], string[]> = { hay: [], timber: [], stone: [] };
  // A recipe uses only a handful of lots. Keep the first required IDs in
  // stable sort order without copying and sorting the entire satchel.
  for (const lot of lots) {
    const kind = lot.kind;
    carried[kind]++;
    const ids = chosen[kind];
    const limit = progress.materials[kind].remaining;
    if (!limit || (ids.length === limit && lot.lotId.localeCompare(ids[limit - 1]!) >= 0)) continue;
    if (ids.length === limit) ids.pop();
    let at = ids.length;
    while (at > 0 && lot.lotId.localeCompare(ids[at - 1]!) < 0) {
      ids[at] = ids[at - 1]!;
      at--;
    }
    ids[at] = lot.lotId;
  }
  return { carried, deposit: [...chosen.hay, ...chosen.timber, ...chosen.stone] };
}

export function selectWildsConstructionDeposit(lots: readonly WildsMaterialLotV1[], progress: WildsConstructionProgress): string[] {
  return projectWildsConstructionSupply(lots, progress).deposit;
}

export function wildsConstructionCue(cue: string): string {
  return ({ "needs-structure-anchor": "Choose Foundation first and place its plan, then position this piece on its support.", "needs-dry-ground": "Move the whole footing onto dry ground.", "needs-level-ground": "Choose a gentler slope or level mountain shoulder for the whole footing.", "needs-water": "Choose water for this piece.",
    "needs-terrain-support": "Lower this piece onto the ground.", blocked: "Move or rotate this piece into a clear spot. It overlaps another structure.",
    "blueprint-collision": "Move or rotate this piece clear of the existing plan." } as Record<string, string>)[cue] ?? "Choose another spot.";
}

export function wildsConstructionLabel(kind: WildsConstructionKind): string {
  const architecture: Partial<Record<WildsConstructionKind, string>> = { "solid-wall": "Solid wall", "window-wall": "Window wall", "pitched-roof": "Pitched roof", gable: "Gable end", "stair-flight": "Full-storey stairs", "stairwell-floor": "Stairwell floor", beam: "Support beam" };
  if (architecture[kind]) return architecture[kind]!;
  return kind === "stair" ? "Stairs" : kind === "workshop" ? "Workbench" : kind.charAt(0).toUpperCase() + kind.slice(1);
}

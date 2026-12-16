import { WildsWorldService } from "../../src/features/play/wilds-world-service";
import { previewWildsContinuousBuild } from "../../src/features/play/wilds-continuous-builder";
import { createWildsMaterialContribution, createWildsWorkContribution } from "../../src/features/play/wilds-construction-component";
import { canonicalPortableCardJson, sha256PortableBasis } from "../../src/features/play/portable-card";
import type { WildsMaterialLotV1 } from "../../src/features/play/wilds-steward-construction";
import { constructionRegion } from "../../src/features/play/wilds-construction-project";
import type { WildsConstructionPlacementRequest } from "../../src/features/play/wilds-construction-placement";

// Used by the reducer tests and the disposable local browser world.
export function constructionFixture(actorId: string) {
  const authority = { actorId, canonical: true, occurredAt: "2026-09-07T12:00:00.000Z", pulse: "2026-09-07T12:00:00.000Z", uPulse: 10 };
  const request = { pointer: { x: 20, y: 0, z: 20 }, rotationQuarterTurns: 0, heightStep: 0, surfaceSnap: true };
  const defaultRequest = request;
  function fixture(kind: "foundation" | "stair" | "floor" = "foundation", request: WildsConstructionPlacementRequest = defaultRequest) {
    const service = new WildsWorldService();
    service.execute({ type: "construction.project.create", name: "Home", region: constructionRegion(request.pointer), commandId: "project:1" }, authority);
    const preview = previewWildsContinuousBuild(service.snapshot(), actorId, kind, request);
    service.execute({ type: "construction.component.place", projectId: preview.project!.projectId, placement: preview.placement, request, actorPosition: request.pointer, commandId: "place:1" }, authority);
    return { world: service.snapshot(), component: Object.values(service.snapshot().constructionComponents)[0] };
  }
  function lot(index: number, kind: WildsMaterialLotV1["kind"]): WildsMaterialLotV1 {
    const basis = { schema: "wildz.material-lot.v1" as const, lotId: `wildz:material:${kind}:${index.toString(16).padStart(64, "0")}`, kind, quantity: 1 as const, quality: 1 as const, ownerReceizId: actorId, source: { sourceId: "source:test", sourceHead: `sha256:${"a".repeat(64)}`, admittedSourceHead: `sha256:${"b".repeat(64)}`, kaiUPulse: 1 }, contributors: { explorerReceizId: actorId }, authority: "source-proof-object" as const };
    return { ...basis, head: sha256PortableBasis(canonicalPortableCardJson(basis)) };
  }
  function finish(kind: "foundation" | "stair" | "floor", placement?: WildsConstructionPlacementRequest) {
    const f = fixture(kind, placement);
    let index = 0;
    const materials = f.component.recipe.stages.flatMap(stage => (["hay", "timber", "stone"] as const).flatMap(kind => Array.from({ length: stage.materials[kind] }, () => createWildsMaterialContribution({ component: f.component, lot: lot(++index, kind), custodianReceizId: actorId, contributorReceizId: actorId, commandId: `deposit:${index}`, kaiUPulse: 11 }))));
    const work = createWildsWorkContribution({ component: f.component, materials, worker: { kind: "player", receizId: actorId }, amount: 20, commandId: "work:1", kaiUPulse: 12 });
    return { ...f, world: { ...f.world, constructionMaterialContributions: Object.fromEntries(materials.map(m => [m.contributionId, m])), constructionWorkContributions: { [work.contributionId]: work } }, materials, work };
  }
  return {authority, request, fixture, lot, finish};
}

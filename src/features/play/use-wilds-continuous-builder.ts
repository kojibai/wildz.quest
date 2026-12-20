"use client";
import { indexWildsConstruction } from "./wilds-construction-neighborhood";
import { projectWildsEarnedPhi } from "./wilds-earned-phi";
import { formatWildsPhiExact } from "./wallet/wilds-wallet-format";
import { useCallback, useMemo, useRef, useState } from "react";
import type { useWildsWorld } from "./use-wilds-world";
import type { WildsConstructionKind } from "./wilds-world-construction";
import type { WildsInteractionSurfacePoint } from "./wilds-surface-interaction";
import type { WildsMaterialLotV1 } from "./wilds-steward-construction";
import { projectWildsConstructionProgressFromWorld } from "./wilds-world-state";
import { previewWildsContinuousBuild, projectWildsConstructionSupply, wildsConstructionLabel, wildsConstructionCue } from "./wilds-continuous-builder";
import { missingBuildMaterials, gatherBuildGuidance } from "./wilds-build-guidance";
import { previewWildsConstructionAdjustment, type WildsConstructionPlacementRequest } from "./wilds-construction-placement";
import { frameTerrain } from "./wilds-addressed-terrain";
import { worldDistance, type WorldPoint } from "./wilds-world-frame";

function buildPointer(point: WildsInteractionSurfacePoint & WorldPoint, fallbackY?: number) {
  const { x, z, origin } = point;
  const y = point.surfaceWorldY ?? fallbackY ?? frameTerrain(x, z, origin).elevation;
  return origin ? { x, y, z, origin } : { x, y, z };
}

export function useWildsContinuousBuilder({ world, owner, player, lots, feedback, spaceId = "wildz.space.outer.v1" }: {
  world: ReturnType<typeof useWildsWorld>; owner: string; player: WorldPoint;
  spaceId?:string;
  lots: readonly WildsMaterialLotV1[]; feedback: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<WildsConstructionKind>("foundation");
  const [rotation, setRotation] = useState(0);
  const [height, setHeight] = useState(0);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [pointer, setPointer] = useState<(WildsInteractionSurfacePoint & WorldPoint) | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adjustmentHead, setAdjustmentHead] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging,setDragging]=useState(false);
  const dragSource=useRef<{id:string;head:string;rotation:number;height:number}|null>(null);
  // The mutation outlives its panel. Closing only detaches its view.
  const lock = useRef(false);
  const panelSession = useRef(0);
  const [inspectRequest, requestInspection] = useState(0);
  const snapshot = world.snapshot;
  const components = snapshot?.constructionComponents;
  const queryComponents = useMemo(() => components ? indexWildsConstruction(components, player.origin) : null, [components, player.origin]);
  // HUD pulses, tray expansion and rotation leave the neighborhood intact.
  // Retain only this query, invalidating on movement or construction changes.
  const {x, z, origin} = player;
  const localComponents = useMemo(() => queryComponents
    ? queryComponents({minX: x - 24, maxX: x + 24, minZ: z - 24, maxZ: z + 24})
    : [], [queryComponents, x, z]);
  const nearbyPieces = useMemo(() => {
    if (!open) return [];
    const position = {x, z, origin};
    return localComponents.filter(component => component.ownerReceizId === owner
      && (component.evidence.spaceId ?? "wildz.space.outer.v1") === spaceId
      && worldDistance(component.transform.position, position) <= 24);
  }, [open, localComponents, owner, spaceId, x, z, origin]);
  const selectKind = useCallback((next: WildsConstructionKind) => {
    if (lock.current) return;
    dragSource.current = null;
    setDragging(false); setAdjustmentHead(null); setInspecting(false);
    setKind(next); setPointer(null); setSelectedId(null); setError(null);
  }, []);
  // Gameplay still needs nearby workbenches. Only the open inspector needs
  // the piece list, contribution history or an exact material selection.
  const selected = open && selectedId ? snapshot?.constructionComponents[selectedId] ?? null : null;
  const progress = useMemo(() => selected && snapshot ? projectWildsConstructionProgressFromWorld(snapshot, selected.componentId) : null, [selected, snapshot]);
  const adjusting = adjustmentHead !== null;
  const adjustmentRequest = useMemo<WildsConstructionPlacementRequest | null>(() => pointer ? {
    ...(spaceId !== "wildz.space.outer.v1" ? { spaceId } : {}),
    pointer: buildPointer(pointer), rotationQuarterTurns: rotation, heightStep: height,
    surfaceSnap: snapEnabled, snapVersion: 2, landscapeRule: "wildz.build-ground.v2", reliefVersion: 2
  } : null, [pointer, rotation, height, spaceId, snapEnabled]);
  const adjustment = useMemo(() => {
    if (!adjusting || !selected || !snapshot || !adjustmentRequest) return null;
    try { return previewWildsConstructionAdjustment(snapshot, selected.componentId, adjustmentRequest); }
    catch { return null; }
  }, [adjusting, selected, snapshot, adjustmentRequest]);
  const preview = useMemo(() => {
    if (!open || selectedId || adjusting || !snapshot || !adjustmentRequest) return null;
    try { return previewWildsContinuousBuild(snapshot, owner, kind, adjustmentRequest); }
    catch { return null; }
  }, [open, selectedId, adjusting, snapshot, adjustmentRequest, kind, owner]);
  const inReach = (point: WorldPoint) => worldDistance(player, point) <= 6;
  const nextStage = progress?.stages.find(stage => !stage.complete);
  const supply = useMemo(() => progress && progress.stage !== "finished"
    ? projectWildsConstructionSupply(lots, progress) : null, [lots, progress]);
  const deposit = supply?.deposit ?? [];
  const materialKinds = ["hay", "timber", "stone"] as const;
  const remaining = Object.fromEntries(materialKinds.map(kind => [kind, nextStage?.materials[kind].remaining ?? 0]));
  const missing = supply ? missingBuildMaterials(remaining, supply.carried) : "";
  const workBlocker = !snapshot ? "Your world is loading. Wait for your saved builds to appear." : !selected ? "Select a nearby build to continue it." : !inReach(selected.transform.position) ? "Move within 6 metres of this piece, then try again." : !nextStage ? "This piece is finished. Choose another piece above to keep building." : !nextStage.materialsComplete ? missing ? gatherBuildGuidance(missing) : "You carry the materials for this stage. Tap Add what I carry first, then build." : null;
  const depositBlocker = !selected ? "Select a nearby build to add materials." : !inReach(selected.transform.position) ? "Move within 6 metres of this piece to add materials." : !deposit.length ? nextStage?.materialsComplete ? "This stage is funded. Tap Build to do the work." : workBlocker : null;
  const placeBlocker = !snapshot ? "Your world is loading. Wait for it to finish before placing a plan." : !preview ? pointer ? "This preview could not be resolved. Tap a clear ground spot to try again." : "Tap the ground to choose a position for this plan." : !preview.placement.valid ? preview.placement.cues.map(wildsConstructionCue).join(" ") : !inReach(preview.placement.transform.position) ? "Move within 6 metres of the plan to place it." : null;
  const adjustBlocker = !selected || selected.ownerReceizId !== owner ? "Select one of your pieces." : selected.head !== adjustmentHead ? "This piece changed. Cancel and select it again." : !inReach(selected.transform.position) ? "Move within 6 metres of this piece." : !adjustment ? "Drag the piece or its handles to adjust it." : adjustment.blocker ? adjustment.blocker : !adjustment.placement.valid ? adjustment.placement.cues.map(wildsConstructionCue).join(" ") : !inReach(adjustment.placement.transform.position) ? "Keep the new position within 6 metres." : JSON.stringify(adjustment.placement.transform) === JSON.stringify(selected.transform) ? "Move or rotate the piece to make an adjustment." : null;
  const cancelAdjustment = () => { if (lock.current) return; dragSource.current=null; setDragging(false); setAdjustmentHead(null); setPointer(null); setError(null); };
  const run = async (action: () => Promise<void>) => {
    if (lock.current) return;
    const session = panelSession.current;
    lock.current = true; setBusy(true); setError(null);
    try { await action(); } catch (error) {
      const message = error instanceof Error ? error.message : "";
      console.warn("wildz_build_action_failed", /^[a-z][a-z0-9_]{0,100}$/.test(message) ? message : "unclassified");
      const explanation = /unreachable/.test(message) ? "Move closer to this piece (within 6 metres)."
        : /lot|material/.test(message) ? "Those materials have changed. Check your satchel and try again."
        : /placement|component_invalid|conflict/.test(message) ? "This piece could not be placed or adjusted here. Check its support and spacing, then try again."
        : "That build action could not complete. Your saved work is still here; try again.";
      if (session === panelSession.current) setError(explanation);
      feedback(explanation);
    } finally { lock.current = false; setBusy(false); }
  };
  const placePreview = (preview: ReturnType<typeof previewWildsContinuousBuild> | null) => void run(async () => {
      if (!preview?.placement.valid || !snapshot || !inReach(preview.placement.transform.position)) return;
      const session = panelSession.current;
      let current = snapshot;
      let project = preview.project;
      if (!project) {
        current = await world.createConstructionProject("My place", preview.region);
        project = previewWildsContinuousBuild(current, owner, kind, preview.request).project;
      }
      if (!project) throw new Error("construction_project_missing");
      const fresh = previewWildsContinuousBuild(current, owner, kind, preview.request);
      if (!fresh.placement.valid || !inReach(fresh.placement.transform.position)) throw new Error("wilds_construction_placement_changed");
      const before = new Set(Object.keys(current.constructionComponents));
      const result = await world.placeConstructionComponent(project.projectId, fresh.placement, preview.request, player);
      const component = Object.values(result.constructionComponents).find(c => !before.has(c.componentId) && c.ownerReceizId === owner
        && c.projectId === project.projectId && c.placement.placementId === fresh.placement.placementId);
      if (session === panelSession.current) {
        if (component) { setSelectedId(component.componentId); setInspecting(true); }
        setPointer(null);
      }
      feedback(`${wildsConstructionLabel(kind)} planned and locked. Add materials, then build each stage. You can do the work yourself.`);
    });
  return {
    condition: selected ? snapshot?.constructionConditions?.[selected.componentId] ?? null : null,
    maintain: (repair: boolean) => void run(async () => {
      if (!snapshot || !selected || !inReach(selected.transform.position)) { feedback("Move within 6 metres of this piece to maintain it."); return; }
      const lot = repair ? lots.find(lot => ["timber", "stone"].includes(lot.kind) && !snapshot.consumedMaterialLots[lot.lotId] && !snapshot.reservedMaterialLots[lot.lotId] && !snapshot.storedMaterialLots[lot.lotId]) : undefined;
      if (repair && !lot) { feedback("Carry one free timber or stone material to repair this piece."); return; }
      await world.maintainConstructionComponent(selected.componentId, selected.head, snapshot.constructionConditions?.[selected.componentId]?.head ?? null, player, lot?.lotId);
      feedback(repair ? "Repair complete: restored up to 25 condition using one material." : "Weather condition checked and saved.");
    }),
    dragging,
    inspecting,
    selectionEnabled: open && !adjusting,
    editPieces: () => { if (lock.current) return; cancelAdjustment(); setInspecting(true); setSelectedId(null); setOpen(true); feedback("Tap the piece you want to edit. It stays locked until you unlock it."); },
    dragPiece:(id:string,point:WildsInteractionSurfacePoint,phase:"move"|"drop"|"cancel",transform?:{rotation:number;height:number})=>{
      if(phase==="cancel"){dragSource.current=null;setDragging(false);cancelAdjustment();return;}
      const component=snapshot?.constructionComponents[id];
      if(!adjusting || selectedId !== id || lock.current||!snapshot||!component||component.ownerReceizId!==owner)return;
      const source=dragSource.current??{id,head:component.head,rotation:component.transform.rotationQuarterTurns,height:component.evidence.heightStep};
      if(transform){source.rotation=transform.rotation;source.height=transform.height;}
      dragSource.current=source;
      setSelectedId(id);setOpen(true);setAdjustmentHead(source.head);setKind(component.kind);setRotation(source.rotation);setHeight(source.height);setPointer({...point, origin:component.transform.position.origin});setError(null);
      if(phase==="move"){setDragging(true);return;}
      setDragging(false);dragSource.current=null;
      void run(async()=>{
        if(source.head!==component.head)throw new Error("This piece changed. Select it again.");
        const request:WildsConstructionPlacementRequest={...(spaceId!=="wildz.space.outer.v1"?{spaceId}:{}),pointer:buildPointer({...point, origin:component.transform.position.origin}, component.evidence.pointer.y),rotationQuarterTurns:source.rotation,heightStep:source.height,surfaceSnap:snapEnabled,snapVersion:2,landscapeRule:'wildz.build-ground.v2',reliefVersion:2};
        const next=previewWildsConstructionAdjustment(snapshot,id,request);
        if(!inReach(component.transform.position)||!inReach(next.placement.transform.position)){setAdjustmentHead(null);setPointer(null);setError("Keep the piece within 6 metres.");feedback("Keep the piece within 6 metres.");return;}
        if(next.blocker||!next.placement.valid){const reason=next.blocker??next.placement.cues.map(wildsConstructionCue).join(" ");setAdjustmentHead(null);setPointer(null);setError(reason);feedback(reason);return;}
        if(JSON.stringify(next.placement.transform)!==JSON.stringify(component.transform))await world.adjustConstructionComponent(id,source.head,next.placement,request,player);
        setAdjustmentHead(null);setPointer(null);feedback("Piece moved and locked. Materials and progress preserved.");
      });
    },
    localComponents,
    nearbyPieces,
    snapEnabled, toggleSnap: () => { if (!lock.current && !dragSource.current) setSnapEnabled(value => !value); },
    open, kind, rotation, height, error, adjusting, adjustBlocker, placeBlocker, depositBlocker, workBlocker, preview: adjusting ? adjustment ? {...adjustment.placement, valid:adjustment.placement.valid && !adjustment.blocker} : null : preview?.placement ?? null, selected, progress, busy,
    canPlace: Boolean(preview?.placement.valid && inReach(preview.placement.transform.position)),
    canDeposit: Boolean(selected && inReach(selected.transform.position) && deposit.length),
    canWork: Boolean(selected && inReach(selected.transform.position) && nextStage?.materialsComplete),
    inspectRequest,
    begin: () => { panelSession.current++; setInspecting(false); setAdjustmentHead(null); setOpen(true); setPointer(null); setSelectedId(null); setError(null); },
    close: () => {
      panelSession.current++;
      dragSource.current = null;
      setDragging(false); setInspecting(false); setSelectedId(null);
      setAdjustmentHead(null); setOpen(false); setPointer(null);
    },
    selectKind,
    selectComponent: (id: string) => { if (lock.current || adjusting) return; requestInspection(n => n + 1); setInspecting(true); setAdjustmentHead(null); setSelectedId(id); setPointer(null); setOpen(true); setError(null); },
    point: (next: WildsInteractionSurfacePoint) => {
      if (lock.current || inspecting || adjusting) return;
      setPointer(player.origin ? {...next, origin:player.origin} : next); setSelectedId(null); setError(null);
    },
    repeatPiece: () => {
      if (!selected || selected.ownerReceizId !== owner || adjusting || lock.current) return;
      // Copy only placement preferences. The next tap gets a new preview,
      // project resolution and material requirements through the normal path.
      setKind(selected.kind);
      setRotation(selected.transform.rotationQuarterTurns);
      setHeight(selected.evidence.heightStep);
      setSelectedId(null); setInspecting(false); setPointer(null); setError(null);
      feedback("Tap a new spot to preview another " + wildsConstructionLabel(selected.kind).toLowerCase() + ".");
    },
    beginAdjustment: () => {
      if (!selected || selected.ownerReceizId !== owner || lock.current) return;
      setInspecting(true); setAdjustmentHead(selected.head); setKind(selected.kind); setRotation(selected.transform.rotationQuarterTurns);
      setHeight(selected.evidence.heightStep); setPointer(null); setError(null);
      feedback("Unlocked. Drag this piece or its handles. Release to save and lock.");
    },
    cancelAdjustment,
    nudge: (x: number, z: number) => { if (lock.current) return; setPointer(current => current ? {...current,x:Math.round((current.x+x*.5)*2)/2,z:Math.round((current.z+z*.5)*2)/2} : current); },
    confirmAdjustment: () => void run(async () => {
      if (adjustBlocker || !selected || !adjustment || !adjustmentRequest || !adjustmentHead) return;
      await world.adjustConstructionComponent(selected.componentId, adjustmentHead, adjustment.placement, adjustmentRequest, player);
      setAdjustmentHead(null); setPointer(null); feedback(`${wildsConstructionLabel(selected.kind)} adjusted. Materials and progress preserved.`);
    }),
    rotate: () => setRotation(value => (value + 1) % 4),
    raise: () => setHeight(value => Math.min(32, value + 1)),
    lower: () => setHeight(value => Math.max(-32, value - 1)),
    undoPreview: () => { if (!lock.current) { setPointer(null); setError(null); } },
    hasPlacementPoint: pointer !== null,
    place: () => { if (!placeBlocker) placePreview(preview); },
    addCarried: () => void run(async () => {
      if (!selected || !deposit.length || !inReach(selected.transform.position)) return;
      await world.depositConstructionMaterial(selected.componentId, selected.head, deposit, player);
      feedback("Materials added. Build the next funded stage, or gather what remains.");
    }),
    work: () => void run(async () => {
      if (!selected || !nextStage?.materialsComplete || !inReach(selected.transform.position)) return;
      const result = await world.workConstructionComponent(selected.componentId, selected.head, player);
      const earnings = projectWildsEarnedPhi({ awards: Object.values(result.stewardPhiAwards), ownerReceizId: owner, previousAwardIds: Object.keys(snapshot?.stewardPhiAwards ?? {}) });
      const earned = earnings.freshPhiMicro !== "0" ? `+Φ${formatWildsPhiExact(earnings.freshPhiMicro)} earned · ` : "";
      const next = projectWildsConstructionProgressFromWorld(result, selected.componentId);
      feedback(earned + (next.stage === "finished" ? `${wildsConstructionLabel(selected.kind)} finished. Choose another piece to keep building.` : `${wildsConstructionLabel(selected.kind)} · ${next.percentage}% complete.`));
    })
  };
}

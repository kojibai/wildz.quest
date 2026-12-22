"use client";
import { buildingOffset, placementInFrame, stageInFrame } from "./wilds-construction-frame";
import type { WorldPoint } from "./wilds-world-frame";
import { useEffect, useLayoutEffect, useMemo, useRef, type Ref } from "react";
import { WildsConstructionGestureHandles } from "./WildsConstructionGestureHandles";
import * as THREE from "three";
import type { WildsInteractionSurfacePoint } from "./wilds-surface-interaction";
export type WildsConstructionDragHandler=(id:string,point:WildsInteractionSurfacePoint,phase:"move"|"drop"|"cancel",transform?:{rotation:number;height:number})=>void;
import { createWildsConstructionMaterials } from "./wilds-construction-materials";
import { wildsConstructionOccludesCamera } from "./wilds-construction-camera";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import type { WildsWorldProjection } from "./wilds-world-state";
import type { WildsBlueprintPlacement } from "./wilds-world-construction";
import { indexWildsConstruction, constructionGeometryForCollections } from "./wilds-construction-neighborhood";
import { CREATION_KIT_RADIUS, CREATION_KIT_WORLD_LIMIT, constructionKitModel, type CreationKitFit } from './creation/creation-kit';
import { CreationKitMesh, useCreationKitModel } from './creation/CreationKitMesh';

type Plan = WildsBlueprintPlacement["geometry"] & { id: string };

// One draw for all stakes, one for their translucent footprints. The active
// drag target keeps its own pointer capture and remains outside this batch.
function PlanMarkers({ plans, select }: {
  plans: Plan[];
  select?: (id: string, event: ThreeEvent<MouseEvent>) => void;
}) {
  const stakes = useRef<THREE.InstancedMesh>(null);
  const bases = useRef<THREE.InstancedMesh>(null);
  const previous = useRef<Plan[]>([]);
  const capacity = THREE.MathUtils.ceilPowerOfTwo(Math.max(4, plans.length));
  const origin = plans[0]!.center;
  useLayoutEffect(() => {
    const old = previous.current;
    if (plans.length === old.length && plans.every((p, i) =>
      p.center === old[i]!.center && p.halfExtents === old[i]!.halfExtents)) return;
    previous.current = plans;
    const matrix = new THREE.Matrix4();
    plans.forEach(({ center, halfExtents: half }, i) => {
      // Keep instance translations small even far from the world origin.
      const x = center.x - origin.x, z = center.z - origin.z;
      const y = center.y - origin.y - half.y;
      bases.current!.setMatrixAt(i, matrix.makeScale(half.x * 2, .05, half.z * 2).setPosition(x, y + .025, z));
      for (let corner = 0; corner < 4; corner++) {
        stakes.current!.setMatrixAt(i * 4 + corner, matrix.makeTranslation(
          x + (corner & 2 ? half.x : -half.x), y + .3, z + (corner & 1 ? half.z : -half.z)));
      }
    });
    bases.current!.count = plans.length;
    stakes.current!.count = plans.length * 4;
    for (const mesh of [bases.current!, stakes.current!]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [origin, plans]);
  const pick = (stride: number) => select && ((event: ThreeEvent<MouseEvent>) => {
    const plan = event.instanceId === undefined ? undefined : plans[Math.floor(event.instanceId / stride)];
    if (plan) select(plan.id, event);
  });
  return <group name="construction-plan-stakes" position={[origin.x,origin.y,origin.z]}>
    <instancedMesh args={[undefined, undefined, capacity * 4]} ref={stakes} onClick={pick(4)}>
      <boxGeometry args={[.09,.6,.09]} /><meshStandardMaterial color="#9dddbf" />
    </instancedMesh>
    <instancedMesh args={[undefined, undefined, capacity]} ref={bases} onClick={pick(1)}>
      <boxGeometry /><meshStandardMaterial color="#72d9b7" transparent opacity={.32} depthWrite={false} />
    </instancedMesh>
  </group>;
}

function ConstructionSurface({ position, geometry, material, fit, groupRef }: {
  position: [number, number, number]; geometry: THREE.BufferGeometry; material: THREE.Material;
  fit?: CreationKitFit; groupRef?: Ref<THREE.Object3D>;
}) {
  const { model } = useCreationKitModel(fit?.model);
  if (!fit || !model) return <mesh ref={groupRef as Ref<THREE.Mesh>} castShadow receiveShadow position={position} geometry={geometry} material={material} dispose={null}/>;
  return <group ref={groupRef as Ref<THREE.Group>}>
    {/* Keep the original picking volume, including the clearances of adjacent pieces. */}
    <mesh visible={false} position={position} geometry={geometry} material={material} dispose={null}/>
    <CreationKitMesh fit={fit} model={model}/>
  </group>;
}

export function WildsContinuousConstruction({ world, player, terrainElevation, preview: sourcePreview, selectable, onSelect, onDrag, activeComponentId, spaceId="wildz.space.outer.v1" }: {
  spaceId?:string;
  onDrag?:WildsConstructionDragHandler;
  activeComponentId?:string;
  world?: WildsWorldProjection | null; player: WorldPoint; terrainElevation: number;
  preview?: WildsBlueprintPlacement | null; selectable?: boolean; onSelect?: (id: string) => void;
}) {
  const preview = useMemo(() => sourcePreview && placementInFrame(sourcePreview, player.origin), [sourcePreview, player.origin]);
  const active = activeComponentId && world?.constructionComponents[activeComponentId];
  const offset = active && buildingOffset(active.transform.position,player.origin);
  const controls=useThree(state=>state.controls) as {enabled:boolean}|null;
  const gl=useThree(state=>state.gl);
  const dragCallback=useRef(onDrag);
  useLayoutEffect(()=>{dragCallback.current=onDrag;},[onDrag]);
  const controlsEnabled=useRef(true);
  const releaseControls=()=>{if(controls)controls.enabled=controlsEnabled.current;};
  const drag=useRef<{id:string;pointerId:number;clientX:number;clientY:number;start:THREE.Vector3;origin:WildsInteractionSurfacePoint;last:WildsInteractionSurfacePoint;plane:THREE.Plane;moved:boolean}|null>(null);
  const suppressClick=useRef(false);
  useEffect(()=>{
    const cancel=(event?:PointerEvent)=>{
      const d=drag.current;if(!d||(event&&event.pointerId!==d.pointerId))return;
      drag.current=null;suppressClick.current=false;
      if(controls)controls.enabled=controlsEnabled.current;
      if(d.moved)dragCallback.current?.(d.id,d.last,"cancel");
    };
    const canvas=gl.domElement;
    canvas.addEventListener("pointercancel",cancel);
    canvas.addEventListener("lostpointercapture",cancel);
    return()=>{canvas.removeEventListener("pointercancel",cancel);canvas.removeEventListener("lostpointercapture",cancel);cancel();};
  },[controls,gl]);
  const root = useRef<THREE.Group>(null);
  const origin = useRef(new THREE.Vector3());
  const cutaways = useRef(new Map<string, { mesh: THREE.Object3D; box: { center: { x: number; y: number; z: number }; halfExtents: { x: number; y: number; z: number } } }>());
  const cameraPoint = useRef({ x: 0, y: 0, z: 0 });
  const actorPoint = useRef({ x: 0, y: 0, z: 0 });
  useFrame(({ camera }) => {
    if (!root.current || cutaways.current.size === 0) return;
    root.current.getWorldPosition(origin.current);
    cameraPoint.current.x = camera.position.x - origin.current.x;
    cameraPoint.current.y = camera.position.y - origin.current.y;
    cameraPoint.current.z = camera.position.z - origin.current.z;
    actorPoint.current.x = -origin.current.x; actorPoint.current.y = .9 - origin.current.y; actorPoint.current.z = -origin.current.z;
    for (const { mesh, box } of cutaways.current.values()) {
      mesh.visible = Boolean(selectable || activeComponentId) || !wildsConstructionOccludesCamera(box, cameraPoint.current, actorPoint.current);
    }
  });
  const surfaces = useMemo(createWildsConstructionMaterials, []);
  useEffect(() => () => surfaces.dispose(), [surfaces]);
  // Proof and stage projections run only when the snapshot changes, never in useFrame.
  const components = world?.constructionComponents;
  const materialContributions = world?.constructionMaterialContributions;
  const workContributions = world?.constructionWorkContributions;
  const projectGeometry = useMemo(() => {
    if (!components || !materialContributions || !workContributions) return null;
    const project = constructionGeometryForCollections(materialContributions, workContributions);
    // Lazily project each visible piece once for this render snapshot, including worker clones.
    const visibleGeometry = new WeakMap<Parameters<typeof project>[0], ReturnType<typeof project>>();
    return (component: Parameters<typeof project>[0]) => {
      let geometry = visibleGeometry.get(component);
      if (!geometry) { geometry = stageInFrame(component, project, player.origin)!; visibleGeometry.set(component, geometry); }
      return geometry;
    };
  }, [components, materialContributions, workContributions, player.origin]);
  // The first solid switches from untextured stakes to a bump-mapped surface.
  // Let the driver link that variant while the player supplies the plan. Use
  // the same cached material as the solid and never attach a second mesh.
  const camera = useThree(state => state.camera);
  const scene = useThree(state => state.scene);
  const plannedKind = active && projectGeometry?.(active).stage === "planned" ? active.kind : null;
  useEffect(() => {
    if (!plannedKind || !gl.extensions.has("KHR_parallel_shader_compile")) return;
    const mesh = new THREE.Mesh(undefined, surfaces.material(plannedKind, "framed"));
    try {
      gl.compile(mesh, camera, scene);
      gl.getContext().flush();
    } catch { /* A lost context will prepare the surface on its normal first draw. */ }
    finally { mesh.geometry.dispose(); }
  }, [plannedKind, gl, surfaces, camera, scene]);
  const queryComponents = useMemo(() => components ? indexWildsConstruction(components, player.origin) : null, [components, player.origin]);
  const centerOf = queryComponents?.position;
  const pieces = queryComponents && centerOf ? queryComponents({ minX: player.x - 64, maxX: player.x + 64, minZ: player.z - 64, maxZ: player.z + 64 })
    .filter(component => (component.evidence.spaceId ?? "wildz.space.outer.v1") === spaceId
      && (centerOf(component).x - player.x) ** 2 + (centerOf(component).z - player.z) ** 2 <= 64 ** 2) : [];
  const kitPieces = new Map(pieces.flatMap(component => {
    const model = constructionKitModel(component.kind), center = centerOf!(component);
    const distance = (center.x - player.x) ** 2 + (center.z - player.z) ** 2;
    if (!model || distance > CREATION_KIT_RADIUS ** 2 || !projectGeometry) return [];
    const { stage, solids } = projectGeometry(component);
    return (stage === 'functional' || stage === 'finished') && solids.length === 1
      ? [{ id: component.componentId, model, distance }] : [];
  }).sort((a, b) => a.distance - b.distance).slice(0, CREATION_KIT_WORLD_LIMIT).map(row => [row.id, row.model]));
  // Reuse the already admitted stage projection; bound local lighting regardless
  // of how many fixtures are built. No shadow maps or per-frame scene scans.
  const interiorLights: typeof pieces = [];
  let nearestDistance = Infinity, secondDistance = Infinity;
  if (spaceId !== "wildz.space.outer.v1" && projectGeometry) for (const component of pieces) {
    if (component.kind !== "light" && component.kind !== "hearth") continue;
    const point = centerOf!(component);
    const dx = point.x - player.x, dz = point.z - player.z;
    const distance = dx * dx + dz * dz;
    if (distance > 81 || distance >= secondDistance) continue;
    const stage = projectGeometry(component).stage;
    if (stage !== "functional" && stage !== "finished") continue;
    if (distance < nearestDistance) {
      if (interiorLights[0]) interiorLights[1] = interiorLights[0];
      secondDistance = nearestDistance; nearestDistance = distance; interiorLights[0] = component;
    } else { secondDistance = distance; interiorLights[1] = component; }
  }
  const plans: Plan[] = [];
  const individual = pieces.filter(component => {
    if (!projectGeometry || activeComponentId === component.componentId || projectGeometry(component).stage !== "planned") return true;
    plans.push({id:component.componentId, center:centerOf!(component), halfExtents:component.placement.geometry.halfExtents});
    return false;
  });
  const selectPiece = (id: string, event: ThreeEvent<MouseEvent>) => {
    if (suppressClick.current) {event.stopPropagation(); suppressClick.current=false; return;}
    if (selectable) {event.stopPropagation(); onSelect?.(id);}
  };
  return <group ref={root} name="continuous-construction" position={[-player.x, -terrainElevation, -player.z]}>
    {plans.length > 0 && <PlanMarkers plans={plans} select={selectable ? selectPiece : undefined} />}
    {interiorLights.map(component => <pointLight key={`light:${component.componentId}`} castShadow={false}
      color={component.kind === "hearth" ? "#ffb76a" : "#ffe5ad"} intensity={component.kind === "hearth" ? 7 : 5}
      distance={9} decay={2} position={[centerOf!(component).x, component.placement.geometry.center.y + component.placement.geometry.halfExtents.y + .1, centerOf!(component).z]} />)}
    {individual.map(component => {
      if (!projectGeometry) return null;
      const geometry = projectGeometry(component);
      const box = {...component.placement.geometry, center:centerOf!(component)};
      const planned = geometry.stage === "planned";
      // R3F recursively raycasts every group with a move handler during orbit.
      const canDrag = onDrag && activeComponentId === component.componentId;
      const select = (event: ThreeEvent<MouseEvent>) => selectPiece(component.componentId, event);
      return <group key={component.componentId} name={`construction-stage-${geometry.stage}`} visible={!(preview&&activeComponentId===component.componentId)} onClick={select}
        onPointerDown={event=>{if(!onDrag||activeComponentId!==component.componentId||event.button!==0||drag.current)return;suppressClick.current=false;event.stopPropagation();if(controls){controlsEnabled.current=controls.enabled;controls.enabled=false;}const origin={x:component.evidence.pointer.x,z:component.evidence.pointer.z,surfaceWorldY:component.evidence.pointer.y};drag.current={id:component.componentId,pointerId:event.pointerId,clientX:event.clientX,clientY:event.clientY,start:event.point.clone(),origin,last:origin,plane:new THREE.Plane(new THREE.Vector3(0,1,0),-event.point.y),moved:false};(event.target as Element).setPointerCapture(event.pointerId);}}
        onPointerMove={canDrag ? event=>{const d=drag.current;if(!d||d.pointerId!==event.pointerId||d.id!==component.componentId)return;event.stopPropagation();if(!d.moved&&Math.hypot(event.clientX-d.clientX,event.clientY-d.clientY)<6)return;const hit=event.ray.intersectPlane(d.plane,new THREE.Vector3());if(!hit)return;d.moved=true;suppressClick.current=true;const next={...d.origin,x:Math.round((d.origin.x+hit.x-d.start.x)*2)/2,z:Math.round((d.origin.z+hit.z-d.start.z)*2)/2};if(next.x===d.last.x&&next.z===d.last.z)return;d.last=next;onDrag(d.id,d.last,"move");} : undefined}
        onPointerUp={event=>{const d=drag.current;if(!d||d.pointerId!==event.pointerId)return;event.stopPropagation();drag.current=null;releaseControls();(event.target as Element).releasePointerCapture(event.pointerId);if(d.moved)onDrag?.(d.id,d.last,"drop");}}
        onPointerCancel={event=>{const d=drag.current;if(!d||d.pointerId!==event.pointerId)return;drag.current=null;releaseControls();if(d.moved)onDrag?.(d.id,d.last,"cancel");}}
      >
        {planned ? <group name="construction-plan-stakes">
          {[-1, 1].flatMap(x => [-1, 1].map(z => <mesh key={`${x}:${z}`} position={[box.center.x + x * box.halfExtents.x, box.center.y - box.halfExtents.y + .3, box.center.z + z * box.halfExtents.z]}><boxGeometry args={[.09, .6, .09]} /><meshStandardMaterial color="#9dddbf" /></mesh>))}
          <mesh position={[box.center.x, box.center.y - box.halfExtents.y + .025, box.center.z]}><boxGeometry args={[box.halfExtents.x * 2, .05, box.halfExtents.z * 2]} /><meshStandardMaterial color="#72d9b7" transparent opacity={.32} depthWrite={false} /></mesh>
        </group> : geometry.solids.map(solid => {
          const model = kitPieces.get(component.componentId);
          const yaw = component.transform.rotationQuarterTurns * Math.PI / 2;
          const { center, halfExtents: half } = solid;
          const turned = component.transform.rotationQuarterTurns % 2 !== 0;
          const fit: CreationKitFit | undefined = model ? { model, yaw, position: [center.x, center.y - half.y, center.z],
            size: [(turned ? half.z : half.x) * 2, half.y * 2, (turned ? half.x : half.z) * 2] } : undefined;
          return <ConstructionSurface key={solid.id} fit={fit} groupRef={mesh => {
          if (mesh && ["wall", "partition", "room", "roof", "solid-wall", "window-wall", "pitched-roof", "gable"].includes(component.kind) && !solid.id.endsWith(":floor")) {
            cutaways.current.set(solid.id, { mesh, box: solid });
          } else cutaways.current.delete(solid.id);
        }} position={[center.x, center.y, center.z]} geometry={surfaces.geometry(half)} material={surfaces.material(component.kind, geometry.stage)}/>;
        })}
        {(geometry.stage === "functional" || geometry.stage === "finished") && component.kind === "bed" && <group name="finished-bed-mattress" position={[box.center.x, box.center.y + box.halfExtents.y, box.center.z]} rotation={[0, component.transform.rotationQuarterTurns * Math.PI / 2, 0]}>
          <mesh castShadow receiveShadow position={[0, .055, 0]}><boxGeometry args={[1.92, .11, 1.02]} /><meshStandardMaterial color="#b8cdb1" roughness={.94} /></mesh>
          <mesh castShadow position={[-.68, .14, 0]}><boxGeometry args={[.42, .12, .82]} /><meshStandardMaterial color="#e4e9d7" roughness={.96} /></mesh>
          <mesh castShadow position={[.22, .12, 0]}><boxGeometry args={[1.3, .035, 1.04]} /><meshStandardMaterial color="#527e70" roughness={.96} /></mesh>
        </group>}
        {!planned && component.kind === "water" && <mesh position={[box.center.x, box.center.y, box.center.z]}><boxGeometry args={[box.halfExtents.x * 2, .08, box.halfExtents.z * 2]} /><meshStandardMaterial color="#70cddd" transparent opacity={.7} /></mesh>}
        {(geometry.stage === "functional" || geometry.stage === "finished") && (component.kind === "light" || component.kind === "hearth") && <mesh position={[box.center.x, box.center.y + box.halfExtents.y, box.center.z]}><sphereGeometry args={[.16, 8, 6]} /><meshStandardMaterial color="#ffe7a4" emissive="#ffbf60" emissiveIntensity={2} /></mesh>}
      </group>;
    })}
    {active && onDrag && offset && <group position={[offset.x,0,offset.z]}><WildsConstructionGestureHandles component={active} onDrag={onDrag}/></group>}
    {preview && <group name="construction-placement-ghost">
      {preview.collisionSolids.map(solid => <mesh key={solid.id} position={[solid.center.x, solid.center.y, solid.center.z]} raycast={() => {}}><boxGeometry args={[solid.halfExtents.x * 2, solid.halfExtents.y * 2, solid.halfExtents.z * 2]} /><meshBasicMaterial color={preview.valid ? "#78efbc" : "#ff8a82"} transparent opacity={.38} depthWrite={false} /></mesh>)}
      {preview.collisionSolids.length === 0 && <mesh position={[preview.geometry.center.x, preview.geometry.center.y, preview.geometry.center.z]} raycast={() => {}}><boxGeometry args={[preview.geometry.halfExtents.x * 2, .1, preview.geometry.halfExtents.z * 2]} /><meshBasicMaterial color={preview.valid ? "#78efbc" : "#ff8a82"} transparent opacity={.38} depthWrite={false} /></mesh>}
    </group>}
  </group>;
}

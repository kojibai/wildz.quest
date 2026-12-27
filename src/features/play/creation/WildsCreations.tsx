"use client";
import { memo, useMemo, useEffect, useLayoutEffect, useState, useRef, useSyncExternalStore, useCallback } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { createCreationRenderGeometry } from './render-geometry';
import { prepareCreationCameraCutaway } from './camera-presentation';
import { Vector3, type Group, type Mesh } from 'three';
import { type createCreationMaterialLibrary, creationSceneMaterials } from './material-library';
import type { CreationPhysicalSnapshot } from './physical-store';
import type { CreationNavigation } from './navigation';
import type { CreationChunk } from './compiler';
import type { CreationPoint } from './types';
import type { WildsQualityProfile } from '../wilds-quality-profile';
import { createCreationSceneRuntime } from './scene-runtime';
import { creationSceneOffset } from './preview';
import { deriveCreationResidencyBudget } from './residency';
import { CREATION_KIT_RADIUS, CREATION_KIT_WORLD_LIMIT, creationKitFit, type CreationKitFit } from './creation-kit';
import { CreationKitMesh, useCreationKitModel } from './CreationKitMesh';

const Page = memo(function Page({ chunk, materials, onRendered, fit }: {
    chunk: CreationChunk;
    materials: ReturnType<typeof createCreationMaterialLibrary>;
    onRendered: (id: string, vertices: number) => void;
    fit?: CreationKitFit;
}) {
    const { model, useFallbackMaterials } = useCreationKitModel(fit?.model);
    const geometry = useMemo(() => createCreationRenderGeometry(chunk), [chunk]);
    const cutaway = useMemo(() => prepareCreationCameraCutaway(chunk, geometry), [chunk, geometry]);
    const mesh = useRef<Mesh>(null), art = useRef<Group>(null), origin = useRef(new Vector3()), cameraPoint = useRef(new Vector3()), targetPoint = useRef(new Vector3());
    const shared = useMemo(() => chunk.materials.map(m => materials.material(m.material)), [chunk, materials]);
    useEffect(() => { if (useFallbackMaterials) chunk.materials.forEach(m => { void materials.load(m.material); }); }, [chunk, materials, useFallbackMaterials]);
    useEffect(() => () => { geometry.dispose(); }, [geometry]);
    useFrame(({ camera, controls }) => {
        const root = mesh.current ?? art.current?.parent;
        if (!root) return;
        root.getWorldPosition(origin.current);
        cameraPoint.current.copy(camera.position).sub(origin.current);
        const target = (controls as { target?: CreationPoint } | null)?.target;
        targetPoint.current.set(target?.x ?? 0, target?.y ?? .9, target?.z ?? 0).sub(origin.current);
        cutaway.write(cameraPoint.current, targetPoint.current);
        if (art.current) art.current.visible = fit?.model !== 'stone-wall' || geometry.drawRange.count !== 0;
    });
    if (fit && model) return <CreationKitMesh fit={fit} model={model} groupRef={art} onRendered={vertices => onRendered(chunk.id, vertices)}/>;
    return <mesh ref={mesh} geometry={geometry} material={shared} onAfterRender={(_renderer, _scene, _camera, _geometry, _material, group) => onRendered(chunk.id, group?.count ?? chunk.positions.length / 3)} castShadow receiveShadow/>;
});
/** Only the admission store supplies the source projections for paced scene residency. */
export default memo(function WildsCreations({ source, worldId, spaceId, position, profile, reserveNearbyCreations = false, onNavigation }: {
    source: Pick<CreationPhysicalSnapshot, 'projections' | 'definitions'>;
    worldId: string;
    spaceId: string;
    position: CreationPoint;
    profile: WildsQualityProfile;
    reserveNearbyCreations?: boolean;
    onNavigation?: (navigation: CreationNavigation | null) => void;
}) {
    const gl = useThree(state => state.gl), [runtime] = useState(() => createCreationSceneRuntime({ defer: work => queueMicrotask(work) }));
    const snapshot = useSyncExternalStore(runtime.subscribe, runtime.snapshot, runtime.snapshot), lifecycle = useMemo(() => ({ epoch: 0 }), []);
    const renderMeter = useRef({ calls: 0, triangles: 0 });
    const onRendered = useCallback((id: string, vertices: number) => { renderMeter.current.calls++; renderMeter.current.triangles += vertices / 3; runtime.rendered(id); }, [runtime]);
    const materialLease = useMemo(() => creationSceneMaterials(gl,profile.tier === 'low' ? 256 : 512), [profile.tier, gl]);
    const materials = materialLease.library;
    useEffect(() => materialLease.retain(), [materialLease]);
    const tileX = Math.floor(position.x / 8), tileZ = Math.floor(position.z / 8), height = Math.round(position.y * 4);
    const nearbyModels = useMemo(() => {
        const x = tileX * 8 + 4, z = tileZ * 8 + 4;
        return new Map(snapshot.renderProjections.flatMap(projection => projection.chunks.flatMap(chunk => {
            const definition = source.definitions[projection.definitionDigest];
            const fit = creationKitFit(definition, chunk);
            if (!fit) return [];
            const distance = (fit.position[0] - x) ** 2 + (fit.position[2] - z) ** 2;
            return distance <= CREATION_KIT_RADIUS ** 2 ? [{ id: chunk.id, fit, distance }] : [];
        })).sort((a, b) => a.distance - b.distance).slice(0, CREATION_KIT_WORLD_LIMIT).map(row => [row.id, row.fit]));
    }, [snapshot.renderProjections, source.definitions, tileX, tileZ]);
    const uploadFrame = useRef(-1);
    useLayoutEffect(() => {
        const budget = deriveCreationResidencyBudget(profile, { drawCalls: Math.max(0, gl.info.render.calls - renderMeter.current.calls), triangles: Math.max(0, gl.info.render.triangles - renderMeter.current.triangles), textureBytes: materials.textureBytes(), maximumTextureBytes: materials.maximumTextureBytes }, reserveNearbyCreations);
        runtime.refresh(source, budget);
        runtime.select({ worldId, spaceId, position: { x: position.x, y: position.y, z: position.z }, radius: 64, limit: 128 });
        // Stage the first admitted pages as the preview unmounts. Waiting
        // for useFrame leaves the home absent for a complete render. Share
        // that frame's normal upload allowance with the ongoing scheduler.
        if (uploadFrame.current !== gl.info.render.frame) {
            uploadFrame.current = gl.info.render.frame;
            runtime.paint();
        }
        runtime.flushLayout();
        // Selection is batched by source/space/quality and a small spatial cell, outside the render callback.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [source, worldId, spaceId, profile, gl, runtime, materials, tileX, tileZ, height, reserveNearbyCreations]);
    // Publish the admitted collision snapshot in the same commit as its
    // visible pages, before the next input can observe the previous layout.
    useLayoutEffect(() => { onNavigation?.(snapshot.navigation); }, [snapshot.navigation, onNavigation]);
    useEffect(() => { const epoch = ++lifecycle.epoch; return () => { queueMicrotask(() => { if (lifecycle.epoch === epoch) {
        runtime.close();
        onNavigation?.(null);
    } }); }; }, [runtime, onNavigation, lifecycle]);
    useFrame(() => {
        renderMeter.current.calls = 0;
        renderMeter.current.triangles = 0;
        if (uploadFrame.current !== gl.info.render.frame) {
            uploadFrame.current = gl.info.render.frame;
            runtime.paint();
        }
        materialLease.paint();
    });
    return <group position={creationSceneOffset(position)} name="source-admitted-creations">{snapshot.renderProjections.map(p => <group key={`${p.instanceId}:${p.head}`} name={p.instanceId}>{p.chunks.map(chunk => <Page key={chunk.id} chunk={chunk} materials={materials} onRendered={onRendered} fit={nearbyModels.get(chunk.id)}/>)}</group>)}</group>;
});

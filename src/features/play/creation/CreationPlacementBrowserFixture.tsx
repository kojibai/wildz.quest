'use client';

import { Component, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type ComponentRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { createReceizInMemoryOfflineProofQueueStorage } from '@receiz/sdk';
import { sealCollectedCard } from '../portable-card';
import { emptyAdventureCondition } from '../adventure/card-condition';
import { projectWildsResourceRegion } from '../wilds-resource-authority';
import { admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySiteRegionForPosition } from '../wilds-discovery-sites';
import { createWildsMaterialHarvest, initialWildsHarvestedSourceState } from '../wilds-steward-construction';
import { checkpointWildsWorld, initialWildsWorldProjection, replayWildsWorld, type WildsWorldCheckpoint, type WildsWorldProjection } from '../wilds-world-state';
import { createWildsWorldEdgeAdmissionQueue, persistWildsWorldCommandDurably } from '../wilds-world-outbox';
import { wildsQualityProfileForTier } from '../wilds-quality-profile';
import { proposeLocalCreation } from '@/lib/receiz/wilds-local-creation-planner';
import { compileCreation, type CreationCompileContext } from './compiler';
import { projectCreationCompilePhysical } from './compile-environment';
import { creationWorldSourceHead } from './world-source';
import { combineCreationTechniques, projectCreationWorkers } from './capabilities';
import { createWorldCreationController } from './world-controller';
import { createCreationPhysicalWorkerClient } from './physical-worker-client';
import { resolveCreationMovement, type CreationNavigation } from './navigation';
import WildsCreations from './WildsCreations';
import CreationSession from './CreationSession';
import WildsCreationPreview, { CreationSurfacePreparation } from './WildsCreationPreview';
import type { CreationPreview } from './preview';
import type { CreationPose } from './types';

const capturedAt = '2026-10-07T06:00:00.000Z';
const position = { x: 5000, y: 100, z: 5000 };
const storageKey = 'wildz:test-fixture:creation-placement:v1';
const profile = wildsQualityProfileForTier('low', false);

export function createPlacementFixture(scope?:{ownerId:string;storageKey:string;formId?:string;anchor?:typeof position;buildingMaterials?:boolean;captureOwnerId?:string}) {
  const owner=scope?.ownerId??'fixture:creation-placement',saveKey=scope?.storageKey??storageKey;
  const anchor = scope?.anchor ?? position;
  const card = sealCollectedCard({ ownerReceizId: scope?.captureOwnerId ?? owner, formId: scope?.formId ?? 'mintcub-1', encounterId: 'fixture:creation-placement', capturedAt });
  const conditions = { [card.id]: emptyAdventureCondition(card.id) };
  const sources = Array.from({ length: 25 }, (_, i) => projectWildsResourceRegion(i - 12, 0)).flat();
  const timber = sources.filter(source => source.kind === 'timber').slice(0, 20);
  const buildingStone = scope?.buildingMaterials ? sources.filter(source => source.kind === 'stone').slice(0, 8) : [];
  const harvested = [...timber, ...buildingStone]
    .map(source => createWildsMaterialHarvest({ source, current: initialWildsHarvestedSourceState(source), ownerReceizId: owner, actorPosition: source.position, kaiUPulse: 10 }));
  let world: WildsWorldProjection = { ...initialWildsWorldProjection(), materialLots: Object.fromEntries(harvested.map(row => [row.lot.lotId, row.lot])), harvestedSources: Object.fromEntries(harvested.map(row => [row.source.sourceId, row.source])) };
  const saved = sessionStorage.getItem(saveKey);
  if (saved) world = replayWildsWorld([], JSON.parse(saved) as WildsWorldCheckpoint);
  const durable = createReceizInMemoryOfflineProofQueueStorage();
  const queue = createWildsWorldEdgeAdmissionQueue({ initialProjection: world, persist: candidate => persistWildsWorldCommandDurably(candidate, durable) });
  const coordinates = { worldId: world.worldId, spaceId: 'wildz.space.outer.v1', sourceHead: creationWorldSourceHead(world) };
  const region = scope?.anchor ? wildsDiscoverySiteRegionForPosition(anchor) : null;
  const physical = region ? projectCreationCompilePhysical({ ...coordinates, projections: [], obstacles: [], sites: admitWildsDiscoveryPhysicalNeighborhood(region.x, region.z) }) : [];
  const context: CreationCompileContext = { ...coordinates, pose: { position: anchor, yaw: 0 }, budget: { timber: timber.length }, techniques: combineCreationTechniques(projectCreationWorkers([card], conditions)), physical, quality: 'low' };
  const proposal = proposeLocalCreation({ requestId: 'fixture:placed-home', actorId: owner, selected: null, message: 'Build a timber home with a usable bed', workers: [], context }, new AbortController().signal);
  if (!('definition' in proposal)) throw Error('creation_fixture_definition_missing');
  const definition = proposal.definition;
  const worker = createCreationPhysicalWorkerClient();
  const activeCompileContexts = new Map<string, CreationCompileContext>();
  const controller = createWorldCreationController({ environment: () => ({ ownerId: owner, worldId: world.worldId, spaceId: context.spaceId }), world: queue.current, crew: () => ({ cards: [card], conditions }), position: () => anchor, compileContext: plan => activeCompileContexts.get(plan.digest) ?? context,
    admit: async (command, beforeAdmit) => {
      const projection = await queue.admit({ schema: 'receiz.wilds_world_outbox_entry.v1', actorId: owner, guestId: 'fixture:creation-placement', command, queuedAt: capturedAt }, { beforeAdmit });
      sessionStorage.setItem(saveKey, JSON.stringify(checkpointWildsWorld(projection)));
      return { projection, events: [] };
    }, warmProjection: worker.warm, project: worker.project });
  const commit = async (definition: typeof proposal.definition, plan: Parameters<typeof controller.commit>[1], workers: readonly string[], selected: Parameters<typeof controller.commit>[3], previewContext?: CreationCompileContext) => {
    if (previewContext) activeCompileContexts.set(plan.digest, {
      ...context, budget: previewContext.budget, ...(previewContext.evolution ? { evolution: previewContext.evolution } : {})
    });
    try { return await controller.commit(definition, plan, workers, selected); }
    finally { activeCompileContexts.delete(plan.digest); }
  };
  return { controller, commit, worker, queue, context, definition, workerId: card.id, card, conditions, owner };
}

class FixtureErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: Error) { return { error: error.stack || error.message }; }
  render() { return this.state.error ? <pre data-testid="creation-placement-error">{this.state.error}</pre> : this.props.children; }
}

function PlacementScene({ fixture }: { fixture: ReturnType<typeof createPlacementFixture> }) {
  const source = useSyncExternalStore(fixture.controller.subscribe, fixture.controller.snapshot, fixture.controller.snapshot);
  const [navigation, setNavigation] = useState<CreationNavigation | null>(null);
  const [result, setResult] = useState('Ready to build');
  const [viewer, setViewer] = useState({ ...position, z: position.z - 3.5 });
  const [travel, setTravel] = useState('Outside');
  const [cameraReadout, setCameraReadout] = useState('');
  const [cameraView, setCameraView] = useState<'doorway' | 'inside' | 'wall' | 'outside'>('doorway');
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [preview, setPreview] = useState<CreationPreview | null>(null);
  const preparingCreation = creatorOpen || Boolean(preview);
  useEffect(() => { if (preparingCreation) fixture.worker.warm(); }, [preparingCreation,fixture]);
  const placement = useRef<((position: CreationPose['position']) => void) | null>(null);
  const world = fixture.queue.current();
  const lots = useMemo(() => Object.values(world.materialLots).filter(lot => !world.consumedMaterialLots[lot.lotId]), [world]);
  const admitted = Object.values(source.instances)[0];
  const closeCreator = useCallback(() => setCreatorOpen(false), []);
  const planner = useMemo(() => ({ propose: async (...args: Parameters<typeof proposeLocalCreation>) => proposeLocalCreation(...args) }), []);
  const move = (x: number, z: number, steps = 1) => {
    if (!navigation?.instanceCount) return;
    let next = viewer, blocked = false;
    for (let i = 0; i < steps; i++) {
      const movement = resolveCreationMovement(navigation, fixture.context.spaceId, next, { x: next.x + x, y: position.y, z: next.z + z });
      next = movement.position; blocked ||= movement.blocked;
    }
    setViewer(next);
    setTravel(`${blocked ? 'Blocked at wall' : 'Walked'} · x ${(next.x - position.x).toFixed(2)} · y ${(next.y - position.y).toFixed(2)} · z ${(next.z - position.z).toFixed(2)}`);
  };
  return <>
    <Canvas camera={{ position: [0, 3, -7], fov: 45, near: .1 }}>
      <ambientLight intensity={1.5} /><directionalLight position={[6, 10, 4]} />
      <gridHelper args={[40, 40, '#607b6c', '#24392c']} />
      {creatorOpen && <mesh name="creation-fixture-ground" rotation={[-Math.PI / 2, 0, 0]} onClick={event => {
        placement.current?.({ x: event.point.x + viewer.x, y: viewer.y, z: event.point.z + viewer.z });
      }}><planeGeometry args={[40, 40]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} /></mesh>}
      {creatorOpen && !preview && <CreationSurfacePreparation />}
      {preview && <WildsCreationPreview preview={preview} viewer={viewer} />}
      <WildsCreations source={source} worldId={fixture.context.worldId} spaceId={fixture.context.spaceId} position={viewer} profile={profile} onNavigation={setNavigation} />
      <mesh position={[0, .8, 0]}><capsuleGeometry args={[.25, .8, 4, 8]} /><meshStandardMaterial color="#83ddb0" /></mesh>
      <PlacementCamera navigation={navigation} viewer={viewer} spaceId={fixture.context.spaceId} view={cameraView} onReadout={setCameraReadout} />
    </Canvas>
    <aside style={{ position: 'absolute', zIndex: 10, top: 12, left: 16, background: '#101c18dd', padding: 12, maxWidth: 420 }}>
      <details open><summary>Building entry checks</summary>
      <p>Placement regression fixture · synthetic finite resources · real admission, physical worker, scene and saved source replay</p>
      <button disabled={source.projections.length > 0 || creatorOpen} onClick={() => setCreatorOpen(true)}>Create and place a home</button>{' '}
      <button disabled={source.projections.length > 0} onClick={() => {
        const plan = compileCreation(fixture.definition, fixture.context);
        if (plan.status !== 'ready') { setResult(JSON.stringify(plan.blockers)); return; }
        setResult('Saving and projecting');
        void fixture.controller.commit(fixture.definition, plan.plan, [fixture.workerId]).then(result => setResult(result.status));
      }}>Build saved home</button>{' '}
      <button onClick={() => location.reload()}>Reload saved world</button>{' '}
      <button onClick={() => { sessionStorage.removeItem(storageKey); location.reload(); }}>Reset fixture</button>
      <p><button disabled={!navigation?.instanceCount} onClick={() => move(0, .25, 14)}>Walk through doorway</button>{' '}<button disabled={!navigation?.instanceCount} onClick={() => move(0, -.25, 14)}>Walk outside</button></p>
      <p><button disabled={!navigation?.instanceCount} onClick={() => move(-.25, 0)}>Walk left</button>{' '}<button disabled={!navigation?.instanceCount} onClick={() => move(.25, 0)}>Walk right</button></p>
      <p><button disabled={!navigation?.instanceCount} onClick={() => move(.25, .25, 8)}>Walk diagonally along wall</button></p>
      <p><button onClick={() => setCameraView('inside')}>Camera inside</button>{' '}<button onClick={() => setCameraView('wall')}>Orbit toward wall</button>{' '}<button onClick={() => setCameraView('outside')}>Camera outside</button>{' '}<button onClick={() => setCameraView('doorway')}>Camera doorway</button></p>
      </details>
      <p><output data-testid="creation-placement-state">{result} · admitted: {source.projections.length} · rendered collision: {navigation?.instanceCount ?? 0}</output></p>
      <p><output data-testid="creation-walk-state">{travel}</output></p>
      <p><output data-testid="creation-camera-state">{cameraReadout}</output></p>
      <p><output data-testid="creation-resource-state">Timber carried: {lots.length} · spent: {Object.keys(world.consumedMaterialLots).length}</output></p>
      {admitted && <output data-testid="creation-admitted-head" hidden data-instance={admitted.instanceId} data-pose={JSON.stringify(admitted.pose)}>{admitted.head}</output>}
    </aside>
    {creatorOpen && <CreationSession ownerId={fixture.owner} spaceId={fixture.context.spaceId} cards={[fixture.card]} conditions={fixture.conditions}
      context={fixture.context} lots={lots} cardAdmissions={{}} planner={planner} placementRef={placement} onPreview={setPreview} onClose={closeCreator}
      onManualBuild={closeCreator} commit={async (definition, plan, workers, selected, context) => {
        const outcome = await fixture.commit(definition, plan, workers, selected, context);
        setResult(outcome.status);
        return outcome;
      }} />}
  </>;
}

function PlacementCamera({ navigation, view, onReadout }: { navigation: CreationNavigation | null; viewer: typeof position; spaceId: string; view: 'doorway' | 'inside' | 'wall' | 'outside'; onReadout: (value: string) => void }) {
  const { camera } = useThree(), controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const desiredCamera = useMemo(() => camera.clone(), [camera]), previous = useRef('');
  useEffect(() => {
    if (view === 'inside') desiredCamera.position.set(0, 1.5, -1.1);
    else if (view === 'wall') desiredCamera.position.set(6, 3, 0);
    else if (view === 'outside') desiredCamera.position.set(12, 3, 0);
    else desiredCamera.position.set(0, 3, -7);
    controls.current?.update();
  }, [desiredCamera, view]);
  useFrame(() => {
    const orbit = controls.current;
    if (!orbit || !navigation) return;
    camera.position.copy(desiredCamera.position);
    camera.lookAt(orbit.target);
    const value = `Camera · x ${camera.position.x.toFixed(2)} · y ${camera.position.y.toFixed(2)} · z ${camera.position.z.toFixed(2)} · distance ${camera.position.distanceTo(orbit.target).toFixed(2)} · free zoom`;
    if (value !== previous.current) { previous.current = value; onReadout(value); }
  }, -.25);
  return <OrbitControls ref={controls} camera={desiredCamera} makeDefault target={[0, .9, 0]} minDistance={.45} maxDistance={12.5} enablePan={false} />;
}

export default function CreationPlacementBrowserFixture() {
  const [fixture, setFixture] = useState<ReturnType<typeof createPlacementFixture> | null>(null);
  useEffect(() => {
    const current = createPlacementFixture();
    setFixture(current);
    void current.controller.restore();
    return () => { current.controller.close(); current.worker.close(); };
  }, []);
  return <main style={{ position: 'fixed', inset: 0, background: '#101c18', color: '#edf2e5' }}><FixtureErrorBoundary>{fixture ? <PlacementScene fixture={fixture} /> : <p>Preparing placement fixture</p>}</FixtureErrorBoundary></main>;
}

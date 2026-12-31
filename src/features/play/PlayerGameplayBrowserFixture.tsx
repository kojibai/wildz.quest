"use client";

import { createReceizIdIdentity } from "@receiz/sdk";
import { watchWildzKai } from "../../lib/receiz/wildz-kai";
import { MORTAL_ARENA_POSITION } from "./wilds-landmarks";
import { WAYFINDER_HOLLOW } from "./wilds-settlements";
import { useEffect, useMemo, useState } from "react";
import { createPlacementFixture } from "./creation/CreationPlacementBrowserFixture";
import { compileCreation } from "./creation/compiler";
import { createCreationDefinition } from "./creation/definition";
import { groundCreationCompileContext } from "./creation/ground-placement";
import { applyWildsInput, createOwnerBoundInitialPlayState, type PlayState } from "./game-state";
import { creatureForm } from "./creature-catalog";
import { discoverLivingCreature } from "./living-taxonomy";
import { deriveKaiKlokMoment } from "./kai-klok-moment";
import { wildsSagaFramework } from "./wilds-saga-content";
import { projectWildsSaga } from "./wilds-saga-director";
import { projectSagaTrainers } from "./wilds-saga-trainers";
import { observeWildsKaiUPulse, resolveWildsRuntimeKaiMoment } from "./wilds-kai-runtime";
import { PlayCampaign } from "./PlayCampaign";
import { generateWildzCharacter } from "../identity/wildz-genesis";
import { admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySitesForRegion, wildsSiteSurfaceAt } from "./wilds-discovery-sites";
import { wildsSpillwaySite } from "./wilds-discovery-sites";
import { projectWildsWaterfallCrossing } from './wilds-waterfall-crossing';
import { WILDS_BUILDING_SHOWCASES } from './wilds-building-showcases';
import { prepareWildsSiteRuntime, wildsSiteRuntimeGroundY } from "./wilds-site-runtime";
import { createWildsPlayerVault } from "./wilds-player-vault";
import { sealCollectedCard } from "./portable-card";
import { emptyAdventureCondition } from "./adventure/card-condition";
import { projectWildsAquaticPresentationAtPosition } from "./wilds-aquatic-presentation";
import { projectWildsWildAnimals } from './wilds-livestock';
import { sampleWildsBuildGround } from "./wilds-build-ground";
import {WildzMarketSheet} from '../market/WildzMarketSheet';
import type {WildzMarketServiceV128} from '../market/wildz-market-service-v128';
import type { WildzCrewCustody } from '@/lib/receiz/wildz-artifact-codec';

async function admitFixtureUpload(owner: string, card: ReturnType<typeof sealCollectedCard>) {
  const [{ defaultIdentityRepository, defaultContinuityDatabase: database }, upload, codec] = await Promise.all([
    import('@/lib/receiz/wildz-active-identity'), import('@/lib/receiz/wildz-upload-ownership'), import('@/lib/receiz/wildz-artifact-codec')
  ]);
  let session = await defaultIdentityRepository.active();
  if (session?.actorId !== owner) {
    const { keyFile } = await createReceizIdIdentity({ username: owner, displayName: 'Imported crew fixture' });
    const prepared = await defaultIdentityRepository.prepare(keyFile);
    await database.transaction(['identities','meta'], 'readwrite', tx => defaultIdentityRepository.writePrepared(tx, prepared, true));
    session = prepared.session;
  }
  const active = session;
  const claims = await upload.readWildzOwnerUploadOwnershipClaims(database, active, [card]);
  const retained = claims.length ? claims : await defaultIdentityRepository.withKeyFile(active.keyId, keyFile => upload.recordWildzUploadOwnershipClaims({
    database, session: active, keyFile, assets: [card], sourceBytes: new TextEncoder().encode(JSON.stringify(card)),
    attemptId: 'fixture-imported-crew', kaiUPulse: '10000001', uploadedAt: card.manifest.capturedAt
  }));
  const custody = await codec.admitWildzUploadClaimCrewCustody({ session: active, cards: [card], claims: retained });
  if (!custody) throw Error('fixture_imported_crew_custody_missing');
  return custody;
}

/** Exercises the production canvas, input, rest and overlay path without a live identity. */
export default function PlayerGameplayBrowserFixture() {
  const [ready, setReady] = useState(false);
  useEffect(() => watchWildzKai(() => setReady(true)), []);
  return ready ? <PreparedFixture /> : <p>Opening Kai…</p>;
}

// A repeatable daylight view for offline renderer checks only. Simulation,
// player history and every action keep the running Kai moment.
const daylight = deriveKaiKlokMoment({ occurredAt: '2026-12-18T14:09:31.822Z', authority: 'local' });

function PreparedFixture() {
  const [fixture, setFixture] = useState<(ReturnType<typeof createPlacementFixture> & { battle: boolean; building: boolean; shore: boolean; waterfall: boolean; builtLedge: boolean; shelter: "inside" | "outside" | null; start?: { x: number; z: number }; crewCustody?: WildzCrewCustody }) | null>(null);
  const [fixtureError, setFixtureError] = useState("");
  const [sleeping, setSleeping] = useState(false);
  const [movementMode, setMovementMode] = useState<"walk" | "run">("walk");
  const [observed, setObserved] = useState<PlayState | null>(null);
  const [localIdentity, setLocalIdentity] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [marketService, setMarketService] = useState<WildzMarketServiceV128|null>(null);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const route = params.get('route');
    const swim = route === 'swim';
    const waterfall = route === 'waterfall' || route === 'highland';
    const builtLedge = route === 'built-ledge';
    const summit = route === 'summit' ? admitWildsDiscoveryPhysicalNeighborhood(3, 2).climbingLandmarks
      ?.find(value => value.id === 'wildz.climbing-landmark.v1:3:2')?.ridge.nodes.reduce((a,b) => a.topY > b.topY ? a : b) : undefined;
    const regionalLedge = route === 'regional-ledge'
      ? admitWildsDiscoveryPhysicalNeighborhood(3, 2).climbingLandmarks?.find(value => value.id === 'wildz.climbing-landmark.v1:3:2')?.ledges[1]
      : undefined;
    const crossing = waterfall ? projectWildsWaterfallCrossing(wildsDiscoverySitesForRegion(0, 0)[0]!) : null;
    const checkpoint = params.get('checkpoint');
    const showcase = route === 'showcase' ? WILDS_BUILDING_SHOWCASES.find(building => building.id.endsWith(params.get('building') ?? 'alderspan-manor')) : undefined;
    const counter = showcase?.solids.find(box => box.id.endsWith(checkpoint === 'shop' ? ':far-counter' : ':rear-counter'));
    const showcaseStart = counter && (checkpoint === 'table' || checkpoint === 'shop') ? {x:counter.center.x, z:counter.center.z+1.15}
      : showcase && checkpoint === 'workbench' && showcase.plans
      ? { x: showcase.plans.x, z: showcase.plans.z + 1 } : showcase ? { x: showcase.entrance.x, z: showcase.entrance.z + 2.78 } : undefined;
    const firstLedge = crossing?.ledges[0];
    const vault = crossing?.ledges.find(ledge=>ledge.vault);
    const region = Number(params.get('region') || -3);
    const falls = waterfall && (checkpoint === 'basin' || checkpoint === 'terrace')
      ? wildsSpillwaySite(wildsDiscoverySitesForRegion(region, 0)[0]!, admitWildsDiscoveryPhysicalNeighborhood(region, 0)).waterfall : null;
    const waterfallStart = falls ? checkpoint === 'basin'
      ? { x: (falls.source.x + falls.pool.x) / 2, z: falls.pool.z + 10 }
      : { x: falls.source.x + Math.sign(falls.source.x - falls.pool.x) * 2, z: falls.source.z }
      : crossing && firstLedge && vault
      ? checkpoint === 'trail' ? crossing.approach : checkpoint === 'pool' ? crossing.lowerPortal
        : checkpoint === 'foot' ? { x: crossing.waterfall.lip.x + 2, z: crossing.waterfall.lip.z + 10 }
        : checkpoint === 'spring' ? crossing.spring : checkpoint === 'lookout' ? crossing.lookout : checkpoint === 'vault' ? { x: vault.x + .75, z: vault.z }
          : checkpoint === 'slide' ? { x: 531.45, z: 541.80 }
          : { x: firstLedge.x + .57, z: firstLedge.z }
      : undefined;
    const prey = route === 'hunt' ? projectWildsWildAnimals({ player: { x: 4995, z: 4999 }, radius: 25, kaiUPulse: observeWildsKaiUPulse() })[0] : undefined;
    const regionalStart = regionalLedge ? { x: regionalLedge.x + Math.sin(regionalLedge.heading) * .56, z: regionalLedge.z + Math.cos(regionalLedge.heading) * .56 } : undefined;
    const plateau = route === 'apple-summit' ? { x:6952, z:-46124 }
      : route === 'highland' ? { x: 1137.4, z: -850.85 }
      : route === 'moonwater-meadow' ? { x: 6130, z: -38339 } : undefined;
    const trainerStart = route === 'trainers' ? projectSagaTrainers({
      saga: projectWildsSaga({
        moment: resolveWildsRuntimeKaiMoment({mode:"local",uPulse:observeWildsKaiUPulse(),cursor:null}),
        framework: wildsSagaFramework(), memories:[]
      }),
      playerLevel:1, battleMemories:[]
    }).flatMap(({position:[x,,z]}) => [6, 8, 4].map(distance => ({x:x-1.4,z:z+distance})))
      .find(point => projectWildsAquaticPresentationAtPosition({...point,canSwim:false,airborne:false}).mode==="land") : undefined;
    const start = trainerStart ?? plateau ?? (route === 'moonwater-cap' ? {x:6486,z:-35492} : undefined) ?? (route === 'rock-swap' ? {x:5830,z:-34212} : undefined) ?? (summit && {x:summit.x,z:summit.z}) ?? waterfallStart ?? regionalStart ?? showcaseStart ?? (swim ? { x: 4996, z: 4932 } : route === 'prism' ? { x: 5852, z: -33181 }
      : route === 'echoes' ? { x: MORTAL_ARENA_POSITION.x, z: MORTAL_ARENA_POSITION.z + 3 }
      : route === 'hollow' ? { x: WAYFINDER_HOLLOW.position.x, z: WAYFINDER_HOLLOW.position.z + 8 }
      : route === 'vault-rock' ? { x: 182.230797, z: 209.294679 }
      : builtLedge ? { x: 5000, z: 5001.90 }
      : route === 'orchard' ? { x: 4995.5, z: 4999.35 }
      : route === 'berries' ? { x: 4996.85, z: 4998.05 }
      : prey ? { x: prey.position.x, z: prey.position.z + 1.85 } : undefined);
    const quarry = params.get("companion") === "quarry";
    const capability = params.get('companion');
    const crossingCompanion = capability === 'flight' ? 'voltray-1' : capability === 'climb' ? 'coralbeak-1' : capability === 'swim' || checkpoint === 'pool' ? 'ledgerfox-1' : 'mintcub-1';
    const imported = params.get("route") === "imported-building";
    const building = imported || params.get("route") === "building";
    const shelter: "inside" | "outside" | null = params.get("route") === "shelter" ? params.has("inside") ? "inside" : "outside" : null;
    const current = createPlacementFixture(shelter || builtLedge
      ? {ownerId: builtLedge ? 'player_built_ledge_fixture' : 'player_shelter_fixture',
        storageKey: builtLedge ? 'wildz:test-fixture:built-ledge:v1' : 'wildz:test-fixture:player-shelter:v3',
        anchor: { x: 5000, y: sampleWildsBuildGround(5000, 5000).elevation, z: 5000 }}
      : swim ? { ownerId: 'player_swim_fixture', storageKey: 'wildz:test-fixture:swim:v1', formId: quarry ? 'titanseal-1' : 'ledgerfox-1' }
      : waterfall ? { ownerId: 'player_fernveil_fixture', storageKey: 'wildz:test-fixture:fernveil:v1', formId: crossingCompanion }
      : quarry
      ? {ownerId: "player_quarry_fixture", storageKey: "wildz:test-fixture:quarry:v1", formId: "titanseal-1"}
      : building ? {ownerId: imported ? "imported_build_fixture" : "player_building_fixture", storageKey: imported ? "wildz:test-fixture:imported-build:v1" : "wildz:test-fixture:player-building:v1", buildingMaterials: true, ...(imported ? {captureOwnerId:"fixture_capture_keeper"} : {})}
      : {ownerId: "player_gameplay_fixture", storageKey: "wildz:test-fixture:player-gameplay:v1"});
    let cancelled = false;
    const ready = { ...current, battle: params.get("encounter") === "battle", building, shore: route === "shore", waterfall, builtLedge, shelter, start };
    if (imported) void admitFixtureUpload(current.owner, current.card).then(crewCustody => {
      if (!cancelled) setFixture({...ready, crewCustody});
    }).catch(error => { if (!cancelled) setFixtureError(String(error)); });
    else if (!shelter && !builtLedge) setFixture(ready);
    else void (async () => {
      if (!await current.controller.restore()) {
        const node = current.definition.nodes[0]!;
        const definition = createCreationDefinition({ schema: current.definition.schema, grammarVersion: 1,
          creatorId: current.owner, seed: builtLedge ? 'fixture-climbing-deck' : 'fixture-low-shelter', assets: [], nodes: [{
            ...node, id: builtLedge ? 'climbing-deck' : 'low-shelter', parentId: null, supports: [], attachments: [], behaviors: [],
            material: "timber", pose: { position: { x: 0, y: 0, z: 0 }, yaw: 0 },
            shape: builtLedge ? { kind: 'box', width: 2.6, depth: 2.6, height: 1.84 }
              : { kind: 'shell', width: 3, depth: 3, height: 1.65, thickness: .13, doorway: { width: 1.8, height: 1.45 } }
          }] });
        const compiled = compileCreation(definition, groundCreationCompileContext(definition, current.context));
        if (compiled.status !== "ready") throw Error(compiled.blockers.map(blocker => blocker.message).join(" "));
        const result = await current.controller.commit(definition, compiled.plan, [current.workerId]);
        if (result.status !== "admitted") throw Error(result.status === "rejected" ? result.reason : "Shelter admission unresolved");
      }
      if (!cancelled) setFixture(ready);
    })().catch(error => { if (!cancelled) setFixtureError(String(error)); });
    return () => {cancelled = true; current.controller.close(); current.worker.close();};
  }, []);
  const initial = useMemo(() => {
    if (!fixture) return null;
    const base = createOwnerBoundInitialPlayState(fixture.owner);
    const player = fixture.start ?? (fixture.shore ? { x: 4993.34316, z: 4949.43631 } : { x: 5000, z: fixture.shelter === "outside" ? 4997.4 : 5000 });
    const runtime = prepareWildsSiteRuntime(admitWildsDiscoveryPhysicalNeighborhood(Math.floor(player.x / 128), Math.floor(player.z / 128)));
    const y = fixture.shelter === "inside" ? fixture.context.pose.position.y + .13 : projectWildsAquaticPresentationAtPosition({ ...player, airborne: false, canSwim: false,
      groundElevation: wildsSiteRuntimeGroundY(runtime, base.siteSpace.spaceId, player.x, player.z, Number.NaN) }).terrainElevation;
    const reserves = fixture.waterfall || new URLSearchParams(location.search).get('route') === 'rock-swap' ? ['ledgerfox-1','voltray-1','coralbeak-1'].filter(formId=>formId!==fixture.card.manifest.formId).map(formId=>sealCollectedCard({
      formId, ownerReceizId: fixture.owner, encounterId: `fixture:fernveil:${formId}`, capturedAt: '2026-10-09T00:00:00.000Z'
    })) : [];
    const roster = new URLSearchParams(location.search).get("largeRoster");
    if (roster !== null) {
      // The 100-card movement profile counts the leader and any route reserves.
      const count = roster === "100" ? 99 - reserves.length : roster === "3000" ? 3000 : 500;
      for (let i = 0; i < count; i++) reserves.push(sealCollectedCard({
        formId: i % 2 ? "mintcub-1" : "titanseal-1", ownerReceizId: fixture.owner,
        encounterId: `fixture:large-roster:${i}`, capturedAt: "2026-10-09T00:00:00.000Z"
      }));
    }
    const surface = wildsSiteSurfaceAt(runtime.physical,base.siteSpace.spaceId,player.x,player.z,y);
    const hall = surface?.id.endsWith(":crossing:hall-floor") && Math.abs(y-surface.center.y)<.1 ? surface : undefined;
    const state = {...base, inventory: [fixture.card,...reserves], discoveredCardIds: [fixture.card,...reserves].map(card=>card.manifest.familyId), selectedAssetId: fixture.card.id, selectedCardId: fixture.card.manifest.familyId,
      adventureConditions: { ...fixture.conditions, ...Object.fromEntries(reserves.map(card=>[card.id,emptyAdventureCondition(card.id)])) }, player, siteSpace: {...base.siteSpace, position: {...player, y}, ...(hall ? {surfaceId:hall.id} : {})}};
    if (new URLSearchParams(location.search).has("trailStory")) {
      const subject = { assetId: fixture.card.id, ownerReceizId: fixture.owner };
      const at = (seconds: number) => new Date(Date.parse(fixture.card.proof.sealedAt) + seconds * 1000).toISOString();
      const active = applyWildsInput(state, { type: "activate-creature-continuity", ...subject, at: at(1) });
      const lived = applyWildsInput(active, { type: "settle-creature-continuity", ...subject, at: at(122) });
      return applyWildsInput(lived, { type: "pause-creature-continuity", ...subject, at: at(123) });
    }
    if (fixture.battle) {
      const reserves = ["voltray-1", "ledgerfox-1"].map(formId => sealCollectedCard({
        formId, ownerReceizId: fixture.owner, encounterId: `fixture:battle-reserve:${formId}`, capturedAt: "2026-10-09T00:00:00.000Z"
      }));
      // Exercise the same permanent identity from encounter through reveal.
      const inventory = [fixture.card, ...reserves];
      const searchedAt = "2026-10-09T00:00:00.000Z";
      const searchPoint = { x: player.x, z: player.z - 3 };
      const form = creatureForm("mintcub-1")!;
      const discoveryIdentity = discoverLivingCreature({
        encounterId: "fixture:battle-motion", form, discoveredAt: searchedAt, location: searchPoint,
        ownerScope: fixture.owner, moment: deriveKaiKlokMoment({ occurredAt: searchedAt, authority: "world" })
      }, new Set(inventory.map(asset => asset.manifest.name.toLowerCase())));
      return applyWildsInput({ ...state, inventory,
        adventureConditions: { ...state.adventureConditions, ...Object.fromEntries(reserves.map(card => [card.id, emptyAdventureCondition(card.id)])) },
        encounter: {
          phase: "battle_intro", hotspotId: discoveryIdentity.encounterId, searchedAt, discoveryIdentity,
          ownerReceizId: fixture.owner, familyId: form.familyId, formId: form.id, searchPoint,
          cover: "grass", proximity: "hot", trend: null
        } }, { type: "start-battle", at: searchedAt });
    }
    return sleeping ? applyWildsInput(state, {type: "sleep", kaiUPulse: observeWildsKaiUPulse()}) : state;
  }, [fixture, sleeping]);
  const continuity = useMemo(() => fixture && initial ? createWildsPlayerVault({ playerId: fixture.owner, exportedAt: "2026-10-09T00:00:00.000Z", playState: initial,
    settings: { avatarStyle: null, movementMode, audio: {} }, personalEvents: [], canonicalCursor: { worldId: "wilds:global:v3", revision: 0, eventId: null }, receipts: [] }) : null, [fixture, initial, movementMode]);
  if (fixtureError) return <pre role="alert">{fixtureError}</pre>;
  if (!fixture || !initial) return <p>Loading gameplay fixture…</p>;
  return <main className="wildz-app-shell">
    <nav aria-label="Gameplay fixture modes" style={{position: "fixed", top: 3, left: 3, zIndex: 2000, display: "flex", alignItems: "flex-start", gap: 5}}>
      <button type="button" onClick={() => setSleeping(false)}>Awake fixture</button>
      <button type="button" onClick={() => setSleeping(true)}>Sleeping fixture</button>
      <button type="button" onClick={() => setMovementMode(mode => mode === "walk" ? "run" : "walk")}>{movementMode === "walk" ? "Running fixture" : "Walking fixture"}</button>
      <button type="button" onClick={()=>setLocalIdentity(value=>!value)}>{localIdentity?'Remove local ID fixture':'Connect local ID fixture'}</button>
      {localIdentity?<button type="button" onClick={()=>setMarketOpen(value=>!value)}>{marketOpen?'Close Market fixture':'Open Market fixture'}</button>:null}
      <output data-testid="gameplay-state" style={{fontSize: 7, maxWidth: 140, maxHeight: 24, overflow: "hidden", pointerEvents: "none"}}>{JSON.stringify({cards: (observed ?? initial).inventory.length, player: observed?.player ?? initial.player, mode: observed?.playerBreaths?.mode ?? initial.playerBreaths?.mode,
        event: observed?.lastEvent, cardXp: observed?.cardXp, progress: observed?.companionProgress[fixture.card.manifest.familyId], beans: observed?.beans,
        ...(fixture.start ? { food: Object.keys(observed?.playerNourishment?.items ?? {}).length } : {}),
        ...(fixture.waterfall || fixture.start ? { siteSpace: (observed ?? initial).siteSpace } : {}),
        ...(fixture.shelter || fixture.builtLedge ? { head: Object.values(fixture.queue.current().creations ?? {})[0]?.instance.head, floor: (observed ?? initial).siteSpace.position.y } : {})})}</output>
      {fixture.crewCustody && <output hidden data-testid="imported-creation-state">{JSON.stringify(Object.values(observed?.ownedWorldAdditions.creations ?? {}).map(({instance,command}) => ({
        id:instance.instanceId,head:instance.head,pose:instance.pose,plan:command.planDigest,worker:command.workerSources[0]?.card.manifest.ownerReceizId,materials:instance.embeddedResources
      })))}</output>}
    </nav>
    {marketOpen?<div className="wildz-app wildz-shell-overlay" role="dialog" aria-modal="true" aria-label="market panel" data-surface="market" data-presentation="popover"><WildzMarketSheet service={marketService} connected={localIdentity} onClose={()=>setMarketOpen(false)} /></div>:null}
    <div className="wildz-app"><PlayCampaign key={`${sleeping}:${movementMode}`} enabled networkEnabled={false} creationController={fixture.building ? undefined : fixture.controller}
      fixtureDaylight={new URLSearchParams(location.search).has('daylight') ? daylight : undefined}
      ownerReceizId={fixture.owner} initialState={initial} initialWorld={{projection: fixture.queue.current(), mode: "kai_live"}}
      initialPlayerContinuity={continuity} crewCustody={fixture.crewCustody}
      character={generateWildzCharacter({identityRef: fixture.owner, kaiPulse: "1", gender: "female", version: 1})}
      playerDisplayName="Gameplay fixture" walletAuthorityGeneration="fixture" walletIdentityKey={fixture.owner}
      walletReadIdentityKey={localIdentity?'a'.repeat(64):undefined} walletPublicUsername={localIdentity?'player_gameplay_fixture':null}
      onMarketServiceChange={setMarketService}
      shellOverlayOwner={marketOpen ? "market" : "none"} onOpenMarket={()=>setMarketOpen(true)}
      onPlayStateChange={state => setObserved(state)} onPrepareCard={async () => {throw Error("fixture_export_disabled");}}
      onExportCard={async () => {}} onExportVault={async () => {}} vaultAdmission={null}
      onRestoreArtifact={async () => {throw Error("fixture_import_disabled");}} onRestoreRoamingCapture={async () => {throw Error("fixture_import_disabled");}} />
    </div>
  </main>;
}

import { resolveWildsGroundMovement } from "../src/features/play/wilds-grounded-movement";
import assert from "node:assert/strict";
import { test } from "node:test";
import { initialWildsWorldProjection, checkpointWildsWorld, usesHeldCreationMaterials, hasHeldWildsConstructionMaterials } from "../src/features/play/wilds-world-state";
import { WildsWorldService } from "../src/features/play/wilds-world-service";
import { previewWildsContinuousBuild, selectWildsConstructionDeposit } from "../src/features/play/wilds-continuous-builder";
import { projectWildsConstructionObstacles } from "../src/features/play/wilds-construction-physics";
import { projectWildsStructureSupports, wildsStructureSupportAt } from "../src/features/play/wilds-structure-support";
import { constructionFixture } from "./support/construction-fixture";
import { createWildsWorkContribution, projectWildsConstructionProgress } from "../src/features/play/wilds-construction-component";
import { useWildsContinuousBuilder } from "../src/features/play/use-wilds-continuous-builder";
import type { useWildsWorld } from "../src/features/play/use-wilds-world";
import { mountPanelComponent, panelElements } from "./support/panel-component-harness";
import { WildsNearbyBuilds } from "../src/features/play/WildsContinuousBuilderPanel";

import { FRAME_EDGE, readWorldCoordinates } from "../src/features/play/wilds-world-frame";
import { indexWildsConstruction } from "../src/features/play/wilds-construction-neighborhood";
import { geometryInFrame } from "../src/features/play/wilds-world-geometry-selector";
import { projectWildsConstructionTerrain, terrainPadsInFrame } from "../src/features/play/wilds-construction-terrain";

const actorId = "owner";
const {authority, request, fixture, lot, finish} = constructionFixture(actorId);

test("local construction routes only exact, unencumbered held materials to baseline admission", () => {
  const own = lot(1, "stone"), id = own.lotId;
  const world = { ...initialWildsWorldProjection(), materialLots: { [id]: own } };
  const deposit = { type: "construction.component.deposit" as const, lotIds: [id] };
  const construct = { type: "creation.construct" as const, resources: [{ id, head: own.head }] };
  const qualifies = (patch: Partial<typeof world> = {}, command: typeof deposit | typeof construct = deposit, lockedMemberIds = new Set<string>(), actor = actorId) =>
    hasHeldWildsConstructionMaterials({ world: { ...world, ...patch }, actorId: actor, command, lockedMemberIds });
  assert.equal(qualifies(), true);
  assert.equal(qualifies({}, construct), true);
  assert.equal(qualifies({}, { ...construct, resources: [{ id, head: `sha256:${"f".repeat(64)}` }] }), false);
  assert.equal(qualifies({}, deposit, new Set([id])), false);
  assert.equal(qualifies({}, deposit, new Set(), "another-explorer"), false);
  assert.equal(qualifies({ reservedMaterialLots: { [id]: "build:reserved" } }), false);
  assert.equal(qualifies({ materialLots: { [id]: { ...own, quality: 2 } } }), false);
  assert.equal(qualifies({ materialLots: {} }), false);
});

test("zero-material preview is disposable and confirmation persists an admitted plan", () => {
  const world = initialWildsWorldProjection();
  const before = checkpointWildsWorld(world);
  const preview = previewWildsContinuousBuild(world, actorId, "foundation", request);
  assert.equal(preview.placement.valid, true);
  assert.equal(preview.project, null);
  assert.deepEqual(checkpointWildsWorld(world), before);
  const f = fixture();
  assert.equal(projectWildsConstructionObstacles(f.world).length, 0);
  assert.equal(projectWildsStructureSupports(f.world).length, 0);
  assert.deepEqual(new WildsWorldService({ checkpoint: checkpointWildsWorld(f.world) }).snapshot(), f.world);
});

test("ground taps and rotation stay in preview until the player confirms one exact plan", async () => {
  const service = new WildsWorldService();
  let builder!: ReturnType<typeof useWildsContinuousBuilder>;
  const panel = mountPanelComponent(() => {
    const world = {
      snapshot: service.snapshot(),
      createConstructionProject: async (name, region) => service.execute({type:"construction.project.create",name,region,commandId:"preview:project"},authority).projection,
      placeConstructionComponent: async (projectId, placement, request, actorPosition) => service.execute({type:"construction.component.place",projectId,placement,request,actorPosition,commandId:"preview:confirm"},authority).projection
    } satisfies Pick<ReturnType<typeof useWildsWorld>, "snapshot" | "createConstructionProject" | "placeConstructionComponent">;
    builder = useWildsContinuousBuilder({ world: world as ReturnType<typeof useWildsWorld>, owner: actorId, player: request.pointer, lots: [], feedback() {} });
    return null;
  });
  const render = () => { panel.render(null); return builder; };
  render().begin();
  render().point({ x: request.pointer.x, z: request.pointer.z, surfaceWorldY: request.pointer.y });
  const preview = render();
  assert.ok(preview.preview?.valid, preview.placeBlocker ?? undefined);
  assert.equal(service.snapshot().revision, 0);
  preview.rotate();
  const rotated = render();
  assert.equal(rotated.preview?.transform.rotationQuarterTurns, 1);
  assert.equal(service.snapshot().revision, 0);
  rotated.place(); rotated.place();
  await new Promise(resolve => setImmediate(resolve));
  const placed = render();
  assert.equal(placed.selected?.transform.rotationQuarterTurns, 1);
  assert.equal(Object.keys(service.snapshot().constructionComponents).length, 1);
  const reopened = new WildsWorldService({ checkpoint: structuredClone(checkpointWildsWorld(service.snapshot())) }).snapshot();
  assert.equal(reopened.constructionComponents[placed.selected!.componentId].head, placed.selected!.head);
  const before = service.snapshot().revision;
  placed.repeatPiece();
  const repeat = render();
  assert.equal(repeat.selected, null);
  assert.equal(repeat.hasPlacementPoint, false);
  assert.equal(repeat.kind, placed.selected!.kind);
  assert.equal(repeat.rotation, 1);
  assert.equal(repeat.height, placed.selected!.evidence.heightStep);
  repeat.point({x:request.pointer.x + 4, z:request.pointer.z, surfaceWorldY:request.pointer.y});
  const next = render();
  assert.equal(next.preview?.transform.rotationQuarterTurns, 1);
  assert.notEqual(next.preview?.placementId, placed.selected!.placement.placementId);
  assert.equal(service.snapshot().revision, before);
  assert.equal(Object.keys(service.snapshot().constructionComponents).length, 1);
  panel.unmount();
});
test("completed construction projects matching physical solids and walkable support", () => {
  const f = finish("foundation");
  const solids = projectWildsConstructionObstacles(f.world);
  const supports = projectWildsStructureSupports(f.world);
  assert.equal(solids.length, 1);
  assert.equal(supports.length, 1);
  assert.equal(supports[0].deckY, solids[0].position.y + (solids[0].shape.kind === "box" ? solids[0].shape.halfY : 0));
  assert.equal(wildsStructureSupportAt(request.pointer, supports, 0, supports[0].deckY - .6)?.structureId, f.component.componentId);
  assert.equal(wildsStructureSupportAt(request.pointer, supports, 0, supports[0].deckY - 5), null);
});
test("stairs expose eight increasing tread heights and share rendering/collision geometry", () => {
  const f = finish("stair");
  const solids = projectWildsConstructionObstacles(f.world);
  const supports = projectWildsStructureSupports(f.world);
  assert.equal(solids.length, 8); assert.equal(supports.length, 8);
  assert.equal(new Set(supports.map(s => s.deckY)).size, 8);
  assert.equal(Math.max(...supports.map(s => s.deckY)) - Math.min(...supports.map(s => s.deckY)), 1.75);
});
test("partial deposits select only remaining materials, in stable order", () => {
  const f = fixture();
  const progress = projectWildsConstructionProgress(f.component, [], []);
  const lots = [lot(4, "stone"), lot(1, "stone"), lot(3, "stone"), lot(2, "stone"), lot(5, "hay")];
  const selected = selectWildsConstructionDeposit(lots, progress);
  assert.equal(selected.length, 4);
  assert.equal(selected.includes(lots[0].lotId), false);
  assert.deepEqual(selected, selectWildsConstructionDeposit([...lots].reverse(), progress));
});
test("a dense village mounts only the visible page and still selects the exact final piece", () => {
  const {component}=fixture();
  const nearbyPieces=Array.from({length:1001},(_,i)=>({...component,componentId:`village:${i}`}));
  let chosen="";
  const panel=mountPanelComponent(WildsNearbyBuilds);
  const render=()=>panelElements(panel.render({nearbyPieces,selectComponent:id=>{chosen=id;}}));
  const toggle=(open:boolean)=>(render()[0]!.props.onToggle as (e:unknown)=>void)({currentTarget:{open}});
  const buttons=()=>render().filter(el=>el.type==="button");
  assert.equal(buttons().length,0);
  toggle(true);
  const visited:string[]=[];
  while (visited.length<nearbyPieces.length) {
    const page=buttons();
    assert.ok(page.length>2 && page.length<=26);
    for(const piece of page.slice(2)) {
      (piece.props.onClick as () => void)();
      visited.push(chosen);
    }
    if(page[1]!.props.disabled) break;
    (page[1]!.props.onClick as () => void)();
  }
  assert.deepEqual(visited,nearbyPieces.map(piece=>piece.componentId));
  nearbyPieces.length=1;
  assert.equal(buttons().length,1);
  toggle(false);
  assert.equal(buttons().length,0);
  panel.unmount();
});
test("tray and tool taps reuse the current neighborhood and update it on movement and new snapshots", () => {
  const {world,component} = fixture();
  let snapshot = world;
  let player = request.pointer;
  let builder!: ReturnType<typeof useWildsContinuousBuilder>;
  const panel = mountPanelComponent(() => {
    builder = useWildsContinuousBuilder({world: {snapshot} as ReturnType<typeof useWildsWorld>,
      owner:actorId, player, lots:[], feedback() {}});
    return null;
  });
  const render = () => { panel.render(null); return builder; };
  render().begin();
  const {nearbyPieces, localComponents, selectKind} = render();
  assert.equal(nearbyPieces[0]?.componentId,component.componentId);
  for (let i=0;i<1000;i++) {
    selectKind(i%2 ? "wall" : "foundation");
    render().rotate();
    assert.equal(builder.selectKind,selectKind);
    assert.equal(builder.nearbyPieces,nearbyPieces);
    assert.equal(builder.localComponents,localComponents);
  }
  player = {...request.pointer, x: request.pointer.x + 200};
  assert.equal(render().nearbyPieces.length,0);
  player = request.pointer;
  assert.equal(render().nearbyPieces[0]?.componentId,component.componentId);
  snapshot = {...snapshot, constructionComponents:{}};
  assert.equal(render().nearbyPieces.length,0);
  panel.unmount();
});

test("large satchels stay off the closed builder path and refresh once on selection", () => {
  const {world, component}=fixture();
  let snapshot=world;
  const base=lot(0,"stone");
  let reads=0;
  const lots=Array.from({length:10_000},(_,i)=>({
    ...base, lotId:"wildz:material:stone:"+(10_000-i).toString(16).padStart(64,"0"),
    get kind() {reads++; return base.kind;}
  }));
  let builder!:ReturnType<typeof useWildsContinuousBuilder>;
  const panel=mountPanelComponent(()=>{
    builder=useWildsContinuousBuilder({world:{snapshot} as ReturnType<typeof useWildsWorld>,
      owner:actorId, player:request.pointer, lots, feedback(){}});
    return null;
  });
  const render=()=>{panel.render(null);return builder;};
  assert.equal(render().localComponents.length,1,"world interactions still see the same nearby piece");
  assert.equal(reads,0);
  render().begin();
  render().selectComponent(component.componentId);
  assert.equal(render().canDeposit,true);
  assert.equal(reads,lots.length);
  for(let i=0;i<50;i++)render();
  assert.equal(reads,lots.length);
  render().close();
  for(let i=0;i<50;i++){
    snapshot={...snapshot};
    assert.equal(render().progress,null);
    assert.equal(builder.nearbyPieces.length,0);
  }
  assert.equal(reads,lots.length);
  render().begin();
  assert.equal(render().nearbyPieces[0]?.componentId,component.componentId);
  render().selectComponent(component.componentId);
  assert.equal(render().canDeposit,true);
  assert.equal(reads,2*lots.length);
  const progress=builder.progress!;
  assert.deepEqual(selectWildsConstructionDeposit(lots,progress),
    lots.slice(-progress.materials.stone.remaining).reverse().map(lot=>lot.lotId));
  panel.unmount();
});
test("surface snapping positions walls and furniture across a foundation without rewriting legacy plans", () => {
  const f = fixture();
  const edge = previewWildsContinuousBuild(f.world, actorId, "wall", { ...request, pointer: { ...request.pointer, y: f.component.transform.position.y, z: 23 } });
  assert.equal(edge.placement.valid, true);
  assert.equal(edge.placement.transform.position.z, 23);
  const legacy = previewWildsContinuousBuild(f.world, actorId, "wall", { ...request, surfaceSnap: undefined, pointer: { ...request.pointer, y: f.component.transform.position.y, z: 23 } });
  assert.equal(legacy.placement.transform.position.z, 20);
  const bed = previewWildsContinuousBuild(f.world, actorId, "bed", { ...request, pointer: { ...request.pointer, y: f.component.transform.position.y, x: 21 } });
  assert.equal(bed.placement.valid, true);
  assert.equal(bed.placement.transform.position.x, 21);
});

test("a visible framed floor is walkable and its edge does not block small walking steps", () => {
  const f = finish("floor");
  const framedWork = createWildsWorkContribution({ component: f.component, materials: f.materials, worker: { kind: "player", receizId: actorId }, amount: 1, commandId: "work:frame", kaiUPulse: 12 });
  const world = { ...f.world, constructionWorkContributions: { [framedWork.contributionId]: framedWork } };
  const supports = projectWildsStructureSupports(world);
  const obstacles = projectWildsConstructionObstacles(world);
  assert.equal(supports.length, 1);
  assert.equal(supports[0].deckY, obstacles[0].position.y + (obstacles[0].shape.kind === "box" ? obstacles[0].shape.halfY : 0));
  let point = { x: 16.4, z: 20 };
  let footY = supports[0].deckY - .24;
  for (let step = 0; step < 30; step++) {
    const next = resolveWildsGroundMovement(point, { x: point.x + .1, z: point.z }, { obstacles, structureSupports: supports, verticalWorldY: footY, capabilities: ["climb", "swim"] });
    point = next.position; footY = next.elevation;
  }
  assert.ok(point.x > 18, `floor edge blocked walking at ${point.x}`);
  assert.equal(footY, supports[0].deckY);
});

test("adjusting a worked piece preserves exact contributions through checkpoint and merge", async () => {
  const { previewWildsConstructionAdjustment } = await import("../src/features/play/wilds-construction-placement");
  const { mergeWildsConstructionPersistence } = await import("../src/features/play/wilds-construction-persistence");
  const f = finish("foundation");
  const service = new WildsWorldService({checkpoint:checkpointWildsWorld(f.world)});
  const nextRequest = {...request,pointer:{...request.pointer,x:22}};
  const preview = previewWildsConstructionAdjustment(service.snapshot(),f.component.componentId,nextRequest);
  assert.equal(preview.blocker,null);
  assert.equal(preview.placement.valid,true);
  const command = {type:"construction.component.adjust" as const, componentId:f.component.componentId,componentHead:f.component.head,placement:preview.placement,request:nextRequest,actorPosition:request.pointer,commandId:"adjust:1"};
  const before = projectWildsConstructionProgress(f.component,f.materials,[f.work]);
  service.execute(command,{...authority,uPulse:13});
  const changed = service.snapshot();
  const next = changed.constructionComponents[f.component.componentId];
  assert.equal(next.transform.position.x,22);
  assert.deepEqual(projectWildsConstructionProgress(next,f.materials,[f.work]),{...before,componentHead:next.head});
  assert.deepEqual(changed.constructionMaterialContributions,f.world.constructionMaterialContributions);
  assert.deepEqual(changed.constructionWorkContributions,f.world.constructionWorkContributions);
  const checkpoint = checkpointWildsWorld(changed);
  assert.deepEqual(new WildsWorldService({checkpoint}).snapshot(),changed);
  const merged = mergeWildsConstructionPersistence(f.world,changed);
  assert.equal(merged.constructionComponents[next.componentId].head,next.head);
  assert.ok(Object.values(merged.constructionChunks).some(chunk=>chunk.references.some(ref=>ref.componentHead===next.head)));
  service.execute(command,{...authority,uPulse:14});
  assert.deepEqual(service.snapshot(),changed);
  assert.throws(()=>service.execute({...command,commandId:"stale:1"},{...authority,uPulse:14}));
  assert.throws(()=>service.execute({...command,componentHead:next.head,commandId:"foreign:1"},{...authority,actorId:"other",uPulse:14}));
  assert.deepEqual(service.snapshot(),changed);
});

test("moving a supporting foundation is blocked until its wall is moved", async () => {
  const { previewWildsConstructionAdjustment } = await import("../src/features/play/wilds-construction-placement");
  const f=fixture();
  const service=new WildsWorldService({checkpoint:checkpointWildsWorld(f.world)});
  const wallRequest={...request,pointer:{...request.pointer,y:f.component.transform.position.y,z:23}};
  const wall=previewWildsContinuousBuild(service.snapshot(),actorId,"wall",wallRequest);
  assert.ok(wall.placement.valid);
  service.execute({type:"construction.component.place",projectId:f.component.projectId,placement:wall.placement,request:wallRequest,actorPosition:request.pointer,commandId:"wall:1"},authority);
  const nextRequest={...request,pointer:{...request.pointer,x:22}};
  const preview=previewWildsConstructionAdjustment(service.snapshot(),f.component.componentId,nextRequest);
  assert.match(preview.blocker ?? "",/supported/);
  const before=checkpointWildsWorld(service.snapshot());
  assert.throws(()=>service.execute({type:"construction.component.adjust",componentId:f.component.componentId,componentHead:f.component.head,placement:preview.placement,request:nextRequest,actorPosition:request.pointer,commandId:"support:1"},{...authority,uPulse:13}));
  assert.deepEqual(checkpointWildsWorld(service.snapshot()),before);
});

test("admitted foundations keep their solids, support and grading across frame edges and corners", async () => {
  const { cloneWildsWorldWorkerInput } = await import("../src/features/play/wilds-world-worker-transfer");
  const { performWildsWorldWork } = await import("../src/features/play/wilds-world-work");
  for (const edge of [BigInt(FRAME_EDGE), -BigInt(FRAME_EDGE), 49152n * 10n**300n]) {
    for (const side of [-1n, 1n]) {
      const pos = readWorldCoordinates(String(edge + side * 2n), String(edge + side * 2n))!;
      const placement = { ...request, pointer: {...pos, y:0}, snapVersion: 2 as const, landscapeRule: "wildz.build-ground.v2" as const };
      const f = finish("foundation", placement);
      const before = JSON.stringify(f.world);
      const world: typeof f.world = JSON.parse(before);
      const heldPads = projectWildsConstructionTerrain(world, pos.origin);
      const packet = cloneWildsWorldWorkerInput({kind:"construction-terrain",world,origin:pos.origin});
      assert.equal("sites" in packet.world,false);
      assert.notEqual(packet.world.constructionComponents,world.constructionComponents);
      assert.deepEqual(await performWildsWorldWork(structuredClone(packet)),heldPads);
      const originalPads = JSON.stringify(heldPads);
      assert.equal(terrainPadsInFrame(heldPads,pos.origin,pos.origin),heldPads);
      for (const [dx,dz] of [[side,side],[-side,side],[side,-side],[-side,-side],[side,side]]) {
        const player = readWorldCoordinates(String(edge + dx), String(edge + dz))!;
        const expected = [player.x + Number(2n*side-dx), player.z + Number(2n*side-dz)];
        const query = indexWildsConstruction(world.constructionComponents, player.origin);
        const found = query({minX:player.x-6,maxX:player.x+6,minZ:player.z-6,maxZ:player.z+6});
        assert.equal(found.length, 1);
        assert.equal(found[0],world.constructionComponents[f.component.componentId]);
        const view = geometryInFrame(world, player.origin)!;
        const obstacle = projectWildsConstructionObstacles(view, player.origin)[0]!;
        const support = projectWildsStructureSupports(view, undefined, player.origin)[0]!;
        const pad = projectWildsConstructionTerrain(world,player.origin)[0]!;
        // The worker may return after a full crossing and return journey.
        const pending = terrainPadsInFrame(heldPads,pos.origin,player.origin);
        assert.equal(pending[0]!.sourceHead, pad.sourceHead);
        assert.deepEqual(terrainPadsInFrame(pending,player.origin,pos.origin)[0]!.center,heldPads[0]!.center);
        assert.equal(JSON.stringify(heldPads),originalPads);
        for (const point of [query.position(found[0]!), obstacle.position, support.center, pad.center, pending[0]!.center]) {
          assert.deepEqual([point.x,point.z], expected);
        }
        const attempt = previewWildsContinuousBuild(world,actorId,"foundation",{
          ...placement, pointer:{...player, x:expected[0]!, z:expected[1]!, y:0}
        });
        assert.equal(attempt.placement.valid,false);
        assert.ok(attempt.placement.cues.includes("blueprint-collision"));
      }
      assert.equal(JSON.stringify(world), before);
    }
  }
});

test("a cold offline reopen on the other side of the frame retains paid ground", async () => {
  const {restorePlayState,serializePlayState,initialPlayState} = await import("../src/features/play/game-state");
  const {projectWildsOwnedWorldAdditions} = await import("../src/features/play/wilds-player-world-additions");
  const site = readWorldCoordinates(String(FRAME_EDGE-1), "0")!;
  const player = readWorldCoordinates(String(FRAME_EDGE), "0")!;
  const {world} = finish("foundation", {...request, pointer:{...site,y:0}, snapVersion:2, landscapeRule:"wildz.build-ground.v2"});
  const {deckY} = projectWildsStructureSupports(world)[0]!;
  const serialized = serializePlayState({...initialPlayState, player,
    ownedWorldAdditions: projectWildsOwnedWorldAdditions(world, actorId),
    siteSpace:{version:"wildz.site-space-state.v1", spaceId:"wildz.space.outer.v1", siteKey:null, surfaceId:null,
      position:{x:player.x,y:deckY,z:player.z}, flooded:false}});
  const restored = restorePlayState(serialized, actorId);
  assert.deepEqual(restored.player,player);
  assert.equal(Object.keys(restored.ownedWorldAdditions.constructionComponents ?? {}).length,1);
  assert.equal(restored.siteSpace.position.y,deckY);
  const [id] = Object.keys(restored.ownedWorldAdditions.constructionComponents!);
  const component = restored.ownedWorldAdditions.constructionComponents![id];
  const {deeplyImmutable} = await import("../src/features/play/wilds-construction-geometry");
  assert.ok(deeplyImmutable(component));
  const changed = JSON.parse(serialized);
  changed.state.ownedWorldAdditions.constructionComponents[id].transform.position.x += 1;
  const rejected = restorePlayState(JSON.stringify(changed), actorId);
  assert.ok(!rejected.ownedWorldAdditions.constructionComponents?.[id]);
  assert.equal(restored.ownedWorldAdditions.constructionComponents![id], component);
});

test("a dense paid mountain apron does not collapse a clear diagonal camera orbit", async () => {
  const {prepareWildsSiteRuntime, writeWildsMountainCameraPosition} = await import("../src/features/play/wilds-site-runtime");
  const {composeWildsConstructionTerrain} = await import("../src/features/play/wilds-construction-terrain");
  const {admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySiteRegionForPosition} = await import("../src/features/play/wilds-discovery-sites");
  const site = readWorldCoordinates(String(FRAME_EDGE-1), "0")!;
  const {world} = finish("foundation",{...request, pointer:{...site,y:0}, snapVersion:2, landscapeRule:"wildz.build-ground.v2"});
  const {deckY} = projectWildsStructureSupports(world)[0]!;
  for (const x of [FRAME_EDGE-1, FRAME_EDGE, FRAME_EDGE+1]) {
    const player = readWorldCoordinates(String(x), "0")!;
    const region = wildsDiscoverySiteRegionForPosition(player);
    const terrain = admitWildsDiscoveryPhysicalNeighborhood(region.x, region.z, player.origin);
    const physical = composeWildsConstructionTerrain(terrain,projectWildsConstructionTerrain(world,player.origin));
    const runtime = prepareWildsSiteRuntime(physical);
    const desired = {x:5,y:4,z:7};
    const pose = writeWildsMountainCameraPosition({...desired}, runtime, "wildz.space.outer.v1",
      {...player,y:deckY}, {x:0,y:.9,z:0});
    assert.deepEqual(pose,desired);
  }
});

test("a follower crosses the paid deck with the player instead of steering toward soil under it", async () => {
  const {createCreatureTraffic} = await import("../src/features/play/wilds-creature-traffic");
  const {buildWildsObstacleIndex} = await import("../src/features/play/wilds-terrain-obstacles");
  const {prepareWildsSiteRuntime, wildsSiteRuntimeGroundY} = await import("../src/features/play/wilds-site-runtime");
  const {composeWildsConstructionTerrain} = await import("../src/features/play/wilds-construction-terrain");
  const {admitWildsDiscoveryPhysicalNeighborhood, wildsDiscoverySiteRegionForPosition} = await import("../src/features/play/wilds-discovery-sites");
  const site = readWorldCoordinates(String(FRAME_EDGE-1),"0")!;
  const {world} = finish("foundation",{...request, pointer:{...site,y:0}, snapVersion:2, landscapeRule:"wildz.build-ground.v2"});
  const traffic = createCreatureTraffic();
  const space = "wildz.space.outer.v1";
  let now = 0;
  for (const step of [-1,-.75,-.5,-.25,0,.25,.5,.75,1,.75,.5,.25,0,-.25,-.5,-.75,-1]) {
    const player = readWorldCoordinates(String(FRAME_EDGE+step),"0")!;
    const region = wildsDiscoverySiteRegionForPosition(player);
    const terrain = admitWildsDiscoveryPhysicalNeighborhood(region.x,region.z,player.origin);
    const runtime = prepareWildsSiteRuntime(composeWildsConstructionTerrain(terrain,projectWildsConstructionTerrain(world,player.origin)));
    const supports = projectWildsStructureSupports(world,space,player.origin);
    const cover = {...buildWildsObstacleIndex(projectWildsConstructionObstacles(world,player.origin)),supports};
    const leader = {...player,y:supports[0]!.deckY};
    const goal = {x:leader.x-1,z:.42,y:0};
    goal.y = wildsSiteRuntimeGroundY(runtime,space,goal.x,goal.z,0);
    assert.ok(leader.y-goal.y>.55);
    const pose = traffic.move("partner",goal,.4756,1.3284,now+=32,runtime,space,cover,leader);
    assert.ok(pose);
    assert.equal(pose.x,goal.x);
    assert.equal(pose.z,goal.z);
    assert.equal(pose.y,leader.y);
  }
});

test("closing a pending plan detaches its inspector without cancelling or duplicating the save", async () => {
  const service = new WildsWorldService();
  let complete!: () => void;
  const pending = new Promise<void>(resolve => { complete = resolve; });
  let calls = 0;
  let builder!: ReturnType<typeof useWildsContinuousBuilder>;
  const panel = mountPanelComponent(() => {
    const world = {
      snapshot: service.snapshot(),
      createConstructionProject: async (name, region) =>
        service.execute({ type:"construction.project.create",name,region,commandId:"detach:project" },authority).projection,
      placeConstructionComponent: async (projectId,placement,request,actorPosition) => {
        calls++;
        await pending;
        return service.execute({ type:"construction.component.place",projectId,placement,request,actorPosition,commandId:"detach:confirm" },authority).projection;
      }
    } satisfies Pick<ReturnType<typeof useWildsWorld>, "snapshot" | "createConstructionProject" | "placeConstructionComponent">;
    builder = useWildsContinuousBuilder({world:world as ReturnType<typeof useWildsWorld>,owner:actorId,player:request.pointer,lots:[],feedback(){}});
    return null;
  });
  const render = () => { panel.render(null); return builder; };
  render().begin();
  render().point({...request.pointer,surfaceWorldY:request.pointer.y});
  const original = render();
  original.place();
  await Promise.resolve();
  assert.equal(render().busy,true);
  render().close();
  assert.equal(render().open,false);
  render().begin();
  original.place();
  complete();
  await new Promise<void>(resolve => setImmediate(resolve));
  const fresh = render();
  assert.equal(calls,1);
  assert.equal(Object.keys(service.snapshot().constructionComponents).length,1);
  assert.equal(fresh.busy,false);
  assert.equal(fresh.open,true);
  assert.equal(fresh.inspecting,false);
  assert.equal(fresh.selected,null);
  panel.unmount();
});

test("a freshly harvested deposit follows local construction even when the wallet is present", () => {
  const { component, world } = fixture();
  const stone = lot(1, "stone"), id = stone.lotId;
  const held = { ...world, materialLots: { [id]: stone } };
  const command = { type: "construction.component.deposit" as const, componentId: component.componentId,
    componentHead: component.head, lotIds: [id], actorPosition: request.pointer, commandId: "deposit:local" };
  const entry = { schema: "receiz.wilds_world_outbox_entry.v1" as const, actorId, guestId: "deposit",
    command, queuedAt: "2026-10-10T00:00:00.000Z" };
  assert.ok(usesHeldCreationMaterials(entry, actorId, held, null, new Set()));
  assert.ok(!usesHeldCreationMaterials(entry, actorId, held, world, new Set()));
  assert.ok(!usesHeldCreationMaterials(entry, actorId, held, null, new Set([id])));
  assert.ok(!usesHeldCreationMaterials(entry, actorId, held, { ...initialWildsWorldProjection(), materialLots: held.materialLots }, new Set()));
  assert.ok(!usesHeldCreationMaterials({ ...entry, command: { ...command, componentHead: "stale" } }, actorId, held, null, new Set()));
  assert.ok(!usesHeldCreationMaterials({ ...entry, command: { ...command, lotIds: [id, "missing"] } }, actorId, held, null, new Set()));
});

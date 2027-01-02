import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

describe("Receiz Wilds rendering contract", () => {
  it("keeps the resource cylinder pickable without drawing its surface", async () => {
    const environment = await readFile("src/features/play/WildsStewardEnvironment.tsx", "utf8");
    assert.match(environment, /sourceHit: new THREE\.MeshBasicMaterial\(\{ visible: false \}\)/);
    assert.match(environment, /name="resource-tap-proxy" geometry=\{geometry.sourceHit\} material=\{materials.sourceHit\}/);
    const { CylinderGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } = await import("three");
    const proxy = new Mesh(new CylinderGeometry(.72, .72, 3.8, 10), new MeshBasicMaterial({ visible: false }));
    const ray = new Raycaster(new Vector3(.5, 1, 2), new Vector3(0, 0, -1));
    assert.equal(ray.intersectObject(proxy)[0]?.object, proxy);
    proxy.geometry.dispose();
    proxy.material.dispose();
  });
  it("projects and manifests canonical living hay alongside timber and stone", async () => {
    const environment = await readFile("src/features/play/WildsStewardEnvironment.tsx", "utf8");
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const panel = await readFile("src/features/play/WildsStewardCraftPanel.tsx", "utf8");

    assert.match(environment, /hay-source-manifestation/);
    assert.doesNotMatch(environment, /capacityRing|capacityFull|sourceReady|ResourceMarker\s/);
    assert.match(environment, /if \(!pending\) onInteract\(source\)/);
    assert.match(environment, /constructionSourcesNear/);
    assert.doesNotMatch(environment, /\[kaiUPulse, livingWorld\?\.harvestedSources, player\.x, player\.z, siteSpaceId\]/);
    assert.match(campaign, /projectWildsResourceRegion/);
    assert.match(panel, /Living hay/);
  });
  it("presents Steward Craft as one player-operated responsive blueprint selector", async () => {
    const panel = await readFile("src/features/play/WildsStewardCraftPanel.tsx", "utf8");
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");

    assert.match(panel, /You can build these yourself/);
    assert.match(panel, /projection\.blueprints\.map/);
    assert.match(panel, /onSelectBlueprint\(blueprint\.id\)/);
    assert.match(panel, /missingBuildMaterials\(blueprint\.materials, projection\.materials\)/);
    assert.match(panel, /WildsExplainedAction/);
    assert.match(campaign, /<WildsStewardCraftPanel/);
    assert.match(css, /\.wilds-steward-craft-catalog\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,/s);
    assert.match(css, /\.wilds-steward-blueprint[^}]*min-height:\s*44px/s);
  });

  it("requires an explicit physical preview before construction and renders its shared-geometry ghost", async () => {
    const hud = await readFile("src/features/play/WildsStewardPlacementHud.tsx", "utf8");
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const canvas = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    const environment = await readFile("src/features/play/WildsStewardEnvironment.tsx", "utf8");

    assert.match(hud, /Place site/);
    assert.match(hud, /Cancel placement/);
    assert.match(hud, /disabled=\{!preview\.valid \|\| pending\}/);
    assert.match(campaign, /setStewardPlacementPreview\(projectWildsStewardPlacement/);
    assert.match(campaign, /confirmStewardPlacement/);
    assert.match(campaign, /<WildsStewardPlacementHud/);
    assert.match(canvas, /stewardPlacementPreview/);
    assert.match(environment, /function StewardPlacementGhost/);
    assert.match(environment, /ghostValid/);
    assert.match(environment, /ghostInvalid/);
  });

  it("renders progressive shared construction sites with exact material and work actions", async () => {
    const panel = await readFile("src/features/play/WildsStewardCraftPanel.tsx", "utf8");
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const environment = await readFile("src/features/play/WildsStewardEnvironment.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");
    assert.match(panel, /Contribute what I carry/);
    assert.match(panel, /Finish shelter/);
    assert.match(panel, /A workbench costs 3 timber \+ 2 stone/);
    assert.match(campaign, /contributeConstructionSite/);
    assert.match(campaign, /workConstructionSite/);
    assert.match(environment, /function PartialConstructionSite/);
    assert.match(environment, /site\.contributedLots\.map/);
    assert.match(css, /\.wilds-construction-site-card/);
  });

  it("embodies exact-source creature work and assembles persistent structures in stages", async () => {
    const environment = await readFile("src/features/play/WildsStewardEnvironment.tsx", "utf8");
    const canvas = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");

    assert.match(environment, /projectWildsWorkPresentation/);
    assert.match(environment, /work-impact-fragments/);
    assert.match(environment, /construction-stage-foundation/);
    assert.match(environment, /construction-stage-finish/);
    assert.match(canvas, /activeWorkSource/);
    assert.match(canvas, /poseRef=\{presentationPose\}/);
  });

  it("renders admitted steward bridges and exposes a responsive bank-reading build action", async () => {
    const environment = await readFile("src/features/play/WildsStewardEnvironment.tsx", "utf8");
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const craft = await readFile("src/features/play/wilds-steward-craft.ts", "utf8");
    const css = await readFile("app/globals.css", "utf8");

    assert.match(environment, /structure\.blueprint === "trail-bridge"/);
    assert.match(environment, /function TrailBridge/);
    assert.match(environment, /bridgeDeck/);
    assert.match(environment, /bridgeRail/);
    assert.match(campaign, /selectWildsTrailBridgeRotation/);
    assert.match(campaign, /Tap a nearby crossing to preview it/);
    assert.match(craft, /id: "trail-bridge"[\s\S]*?timber: 4, stone: 2/);
    assert.match(css, /\.wilds-steward-craft-catalog\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit,/s);
  });

  it("projects workstation tools and exact-lot storage without adding frame-loop authority", async () => {
    const environment = await readFile("src/features/play/WildsStewardEnvironment.tsx", "utf8");
    const panel = await readFile("src/features/play/WildsStewardCraftPanel.tsx", "utf8");
    const world = await readFile("src/features/play/wilds-world-state.ts", "utf8");
    assert.match(environment, /function StewardWorkbench/);
    assert.match(environment, /function TrailCache/);
    assert.match(panel, /Field tools/);
    assert.match(panel, /stand within 6 metres/);
    assert.match(panel, /Store \$\{kind\}/);
    assert.match(world, /stewardTools/);
    assert.match(world, /storedMaterialLots/);
    const staticStructures = environment.slice(environment.indexOf("function StewardWorkbench"), environment.indexOf("function ResourceManifestation"));
    assert.doesNotMatch(staticStructures, /useFrame|setInterval|requestAnimationFrame/);
  });

  it("renders bounded ambient life as non-catchable instanced world detail", async () => {
    const ambient = await readFile("src/features/play/WildsAmbientLife.tsx", "utf8");
    const authority = await readFile("src/features/play/wilds-ambient-life.ts", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");

    assert.match(world, /<WildsAmbientLife/);
    assert.match(ambient, /instancedMesh/);
    assert.match(ambient, /qualityProfile\.reducedMotion/);
    assert.doesNotMatch(ambient, /\b(?:Html|capture|signal|ring|verify|requestAnimationFrame)\b|\bfetch\(/);
    assert.doesNotMatch(authority, /fetch\(|verify|setTimeout|setInterval|requestAnimationFrame|useFrame/);
  });

  it("renders swimming and flight as embodied traversal instead of grounded walking", async () => {
    const explorer = await readFile("src/features/play/WildsExplorer.tsx", "utf8");
    const creature = await readFile("src/features/play/WildsCreatureActor.tsx", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    const controls = await readFile("src/features/play/WildzWorldControls.tsx", "utf8");
    const atmosphere = await readFile("src/features/play/WildsUnderwaterAtmosphere.tsx", "utf8");

    assert.match(explorer, /const swimming = !sleeping && vertical\?\.layer === "water"/);
    assert.match(explorer, /name="wilds-scuba-kit"/);
    assert.match(explorer, /name="wilds-aerial-harness"/);
    assert.match(explorer, /const grounded = !sleeping && !jumping && !swimming && aerialMode === "ground"/);
    assert.match(explorer, /const stride = grounded && moving/);
    assert.match(explorer, /writeWildsExplorerSwimPose/);
    assert.doesNotMatch(explorer, /root\.current\.rotateY\(swim\.bank/);
    assert.match(explorer, /spine\.current\.rotation\.y = .*swim\.bank \* wet/);
    assert.match(explorer, /leftBoot\.current\.matrixWorld/);
    assert.match(explorer, /rightBoot\.current\.matrixWorld/);
    assert.match(creature, /WildsCreatureLocomotion = "ground" \| "swim" \| "air"/);
    assert.match(creature, /projectWildsCreatureLocomotionFrame/);
    assert.match(world, /aquaticPresentation\.actorLocalY/);
    assert.match(world, /visible=\{!swimming\}/);
    assert.match(world, /<WildsUnderwaterAtmosphere/);
    assert.match(world, /actualCameraSubmergedRef/);
    assert.match(controls, /Swimming with \$\{activeEntry\.name\}/);
    assert.match(atmosphere, /useFrame/);
    assert.doesNotMatch(atmosphere, /useState|set[A-Z][A-Za-z]*\(/);
    assert.doesNotMatch(atmosphere, /EffectComposer|postprocessing/);
    assert.doesNotMatch(atmosphere, /presentation\.cameraSubmersionAllowed/);
  });

  it("keeps map selection and explicit Rift travel on separate controls", async () => {
    const map = await readFile("src/features/play/WildsWorldMap.tsx", "utf8");

    assert.match(map, /onSelectTerrain=\{inspectTerrain\}/);
    assert.match(map, /onSelectLandmark=\{inspectLandmark\}/);
    assert.match(map, /onClick=\{confirmRift\}[\s\S]*?Teleport/);
    assert.equal(map.match(/\bonRift\(/g)?.length, 1);
    assert.match(map, /await onRift\(destination\)/);
    assert.doesNotMatch(map, /wilds-atlas-destinations/);
    assert.doesNotMatch(map, /wilds-atlas-fallback/);
    assert.doesNotMatch(map, /wilds-atlas-destination-card/);
    assert.doesNotMatch(map, /Drop anywhere\. Learn everywhere\./);
  });

  it("opens a focus-safe unobstructed 3D atlas", async () => {
    const map = await readFile("src/features/play/WildsWorldMap.tsx", "utf8");
    const canvas = await readFile("src/features/play/WildsAtlasCanvas.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");

    assert.match(map, /role="dialog"/);
    assert.match(map, /aria-modal="true"/);
    assert.match(map, /aria-label="Close world map"/);
    assert.match(map, /landmarkApproachPoint\(selection\.landmark\)/);
    assert.doesNotMatch(map, /wilds-atlas-destinations/);
    assert.match(map, /createPortal/);
    assert.match(map, /document\.body/);
    assert.match(map, /\.focus\(\)/);
    assert.match(map, /event\.key === "Escape"/);
    assert.match(map, /previousFocus/);
    assert.match(canvas, /<Canvas/);
    assert.match(canvas, /MapControls/);
    assert.match(canvas, /mouseButtons=\{\{[^}]*LEFT:\s*THREE\.MOUSE\.PAN/);
    assert.match(canvas, /touches=\{\{[^}]*ONE:\s*THREE\.TOUCH\.PAN/);
    assert.doesNotMatch(canvas, /<OrbitControls/);
    assert.doesNotMatch(canvas, /minPan|maxPan|clamp.*target|target.*clamp/);
    assert.match(canvas, /maxDistance/);
    assert.match(canvas, /qualityProfile\.dpr/);
    assert.match(canvas, /instancedMesh/);
    assert.doesNotMatch(canvas, /function AtlasBackdrop/);
    assert.match(map, /const staticProjection = useMemo/);
    assert.match(map, /players:\s*\[\]/);
    assert.match(map, /aria-label="Center map on your current location"/);
    assert.match(map, /aria-label="Fit all discovered territory"/);
    assert.match(canvas, /projection\.regionUnit/);
    assert.match(canvas, /buildWildsAtlasRenderTiles/);
    assert.match(canvas, /clipWildsAtlasRouteSegments/);
    assert.match(canvas, /ATLAS_MAX_TERRAIN_VERTICES/);
    assert.match(canvas, /ATLAS_MAX_DETAIL_INSTANCES/);
    assert.match(canvas, /event\.delta > ATLAS_CLICK_DRAG_THRESHOLD/);
    assert.match(canvas, /wildsAtlasContainsWorld/);
    assert.doesNotMatch(canvas, /const ATLAS_SCALE = 1\.35/);
    assert.doesNotMatch(canvas, /\* 1\.35/);
    assert.doesNotMatch(canvas, /Math\.sqrt\(nodes\.length\).*span/);
    assert.doesNotMatch(canvas, /\}, \[projection, size\]\)/);
    assert.doesNotMatch(canvas, /gridHelper/);
    assert.match(css, /@media \(max-width: 760px\)[\s\S]*?\.wilds-world-map-header h2\s*\{[^}]*white-space:\s*normal/s);
  });

  it("keeps map gestures connected across live atlas refreshes", async () => {
    const canvas = await readFile("src/features/play/WildsAtlasCanvas.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");
    const cameraRig = canvas.slice(canvas.indexOf("function AtlasCameraRig"), canvas.indexOf("function TrainerLights"));
    const htmlLabels = canvas.match(/<Html\b/g) ?? [];
    const passThroughLabels = canvas.match(/<Html\b[^>]*wrapperClass="wilds-atlas-pass-through-label"/g) ?? [];

    assert.match(cameraRig, /enablePan/);
    assert.match(cameraRig, /enableRotate/);
    assert.match(cameraRig, /zoomToCursor/);
    assert.match(cameraRig, /touches=\{\{ ONE: THREE\.TOUCH\.PAN, TWO: THREE\.TOUCH\.DOLLY_PAN \}\}/);
    assert.match(cameraRig, /Apply the exact finger angle/);
    assert.doesNotMatch(cameraRig, /minAzimuthAngle|maxAzimuthAngle/);
    assert.equal(passThroughLabels.length + 1, htmlLabels.length);
    assert.match(canvas, /wrapperClass="wilds-atlas-interactive-label"/);
    assert.match(css, /\.wilds-atlas-pass-through-label\s*\{[^}]*pointer-events:\s*none/);
  });

  it("renders the continuous authoritative world and keeps map pins available without teleportation", async () => {
    const map = await readFile("src/features/play/WildsWorldMap.tsx", "utf8");
    const canvas = await readFile("src/features/play/WildsAtlasCanvas.tsx", "utf8");

    assert.match(canvas, /function ContinuousWorldSurface/);
    assert.match(canvas, /sampleWildsTerrain/);
    assert.match(canvas, /name="continuous-world-surface"/);
    assert.match(canvas, /surface === "deep-water"/);
    assert.match(canvas, /MapRoutes projection=\{projection\}/);
    assert.doesNotMatch(canvas, /OrganicWorldSurface|organic-world-island|islandRadius|AtlasWaters|geographicTopography/);
    assert.match(canvas, /onSelectTerrain/);
    assert.match(canvas, /DropPin/);
    assert.match(canvas, /ExactPlayerLights/);
    assert.match(canvas, /atlas-live-players/);
    assert.doesNotMatch(canvas, /gridHelper/);
    assert.match(map, /onSelectTerrain=\{inspectTerrain\}/);
  });

  it("shares stable named geography between the atlas and walkable world", async () => {
    const atlas = await readFile("src/features/play/WildsAtlasCanvas.tsx", "utf8");
    const environment = await readFile("src/features/play/WildsEnvironment.tsx", "utf8");
    const geography = await readFile("src/features/play/wilds-world-geography.ts", "utf8");

    assert.match(atlas, /WILDS_MAJOR_ROUTES/);
    assert.match(atlas, /WILDS_NAMED_REGIONS/);
    assert.match(environment, /WILDS_MAJOR_ROUTES/);
    assert.match(environment, /world-major-routes/);
    assert.match(geography, /Verdant Heartlands/);
    assert.match(geography, /Echo Highlands/);
    assert.match(geography, /Prism Coast/);
  });

  it("connects the Kai command pill, atlas, Rift travel, contextual sleep, and Pulse to the playable world", async () => {
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const statusHud = await readFile("src/features/play/WildsBalancedStatusHud.tsx", "utf8");
    const referenceHud = await readFile("src/features/play/WildzReferenceHud.tsx", "utf8");
    const minimap = await readFile("src/features/play/WildzMinimap.tsx", "utf8");
    const controls = await readFile("src/features/play/WildzWorldControls.tsx", "utf8");
    const route = await readFile("app/api/wilds/atlas/route.ts", "utf8");

    assert.match(campaign, /<WildsBalancedStatusHud/);
    assert.match(statusHud, /className="wilds-map-status-home"/);
    assert.match(statusHud, /className="wilds-left-instrument-home"/);
    assert.match(statusHud, /BEAT:STEP:PULSE/);
    assert.match(statusHud, /className="wilds-kai-command-pill"/);
    assert.match(campaign, /setRequestedCommand\("commandCenter"\)/);
    assert.match(campaign, /const setRequestedCommand = \(key: WildsCommandKey\) => \{[\s\S]*?dispatchStageOverlay\(\{type:"panel",key\}\)/);
    assert.doesNotMatch(campaign, /requestedCommand=\{/);
    assert.match(campaign, /onOpenMap=\{openWorldMap\}/);
    assert.match(referenceHud, /<WildzMinimap[\s\S]*onOpen=\{onOpenMap\}/);
    assert.match(minimap, /<button[\s\S]*aria-label=\{`Open world map\./);
    assert.match(campaign, /<WildsWorldMap/);
    assert.match(campaign, /<WildsWorldMap[\s\S]*open=\{exclusiveOwner === "map" && mapOpen\}/);
    assert.match(campaign, /<WildzWorldControls/);
    assert.doesNotMatch(campaign, /<WildzSocialDeck/);
    assert.match(campaign, /fetch\("\/api\/wilds\/rift"/);
    assert.match(campaign, /type: "apply-rift-grant"/);
    assert.doesNotMatch(campaign, /requestedAt|appliedAt/);
    assert.match(campaign, /grant: result\.grant,[\s\S]*?playerId: result\.grant\.playerId/);
    assert.doesNotMatch(controls, /Switch to running|Switch to walking/);
    assert.match(controls, /<WildsCompanionCommand/);
    assert.match(controls, /const handleTrainCharacter = useCallback[\s\S]*if \(worldHomesEnabled\) forwardInput/);
    assert.match(controls, /onTrainCharacter=\{handleTrainCharacter\}/);
    assert.doesNotMatch(controls, /onUsePower|onSelectAbility/);
    assert.match(controls, /<WildzDpad[\s\S]*movementMode=\{movementMode\}/);
    assert.match(controls, /cameraHeadingRef/);
    assert.match(route, /getWildsAtlasPresence/);
    assert.match(route, /cache-control": "private, no-store"/);
    assert.doesNotMatch(route, /activeCard/);
  });

  it("opens three full-screen proof-pinned landmark experiences", async () => {
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const experience = await readFile("src/features/play/WildsLandmarkExperience.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");

    assert.match(campaign, /<WildsLandmarkExperience/);
    assert.match(experience, /role="dialog"/);
    assert.match(experience, /createPortal/);
    assert.match(experience, /aria-label="Return to world"/);
    assert.match(experience, /HearttreeRuntimeExperience/);
    assert.match(experience, /createArenaMatch/);
    assert.match(experience, /createPrismRun/);
    assert.match(experience, /Arena of Echoes duel/);
    assert.match(experience, /Prism Arcade cooperative run/);
    assert.match(experience, /wilds-landmark-gate/);
    assert.match(experience, /access\?\.summary/);
    assert.doesNotMatch(campaign, /WILDS_ACHIEVEMENTS_KEY|WILDS_TRAIL_PACK_KEY|WILDS_AVATAR_KEY|WILDS_MOVEMENT_MODE_KEY/);
    assert.match(campaign, /evaluateLandmarkAccess/);
    assert.match(campaign, /evaluateLandmarkAccess/);
    assert.match(experience, /card\.proof\.digest/);
    assert.match(css, /\.wilds-landmark-experience\s*\{[^}]*position:\s*fixed;[^}]*height:\s*100dvh;[^}]*overflow:\s*hidden/s);
    assert.match(css, /\.wilds-arena-world/);
    assert.match(css, /\.wilds-prism-world/);
  });

  it("layers an authored biome around meaningful landmarks", async () => {
    const environment = await readFile("src/features/play/WildsEnvironment.tsx", "utf8");
    const worldArt = await readFile("src/features/play/WildsWorldArt.tsx", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");

    assert.match(environment, /name="world-layer-play"/);
    assert.match(environment, /function GroundField/);
    assert.match(environment, /function TerrainWaterField/);
    assert.match(environment, /name="world-shallow-water"/);
    assert.match(environment, /name="world-deep-water"/);
    assert.match(environment, /buildWildsTerrainWaterProjection/);
    assert.match(environment, /name="world-layer-mid"/);
    assert.match(environment, /name="world-layer-far"/);
    assert.match(environment, /function HearttreeSanctum/);
    assert.match(environment, /function FlagshipLandmarkEntrances/);
    assert.match(environment, /function ArenaOfEchoes/);
    assert.match(environment, /function PrismArcade/);
    assert.match(environment, /name="world-flagship-landmarks"/);
    assert.match(environment, /projectVisibleLandmarkEntrances\(player\)/);
    assert.match(environment, /function RootArch/);
    assert.match(environment, /TorusGeometry\(1\.18, \.22, 10, 32, Math\.PI\)\.translate\(0, 1\.14, 0\)/);
    assert.match(environment, /function SpringLandmark/);
    assert.match(environment, /const springStones = useRef<THREE\.InstancedMesh>/);
    assert.match(environment, /<WildsWorldArt/);
    assert.match(worldArt, /function RouteWaystones/);
    assert.doesNotMatch(worldArt, /WorldScaleSilhouettes|createFacetedRidgeGeometry|world-ridge-family/);
    assert.match(worldArt, /projectWildsRouteGuides/);
    assert.match(worldArt, /InstancedMesh/);
    assert.match(worldArt, /position=\{\[-player\.x, -terrainElevation, -player\.z\]\}/);
    assert.doesNotMatch(worldArt, /wildsTerrainElevation\(player\.x, player\.z\)/);
    assert.match(environment, /instancedMesh/);
    assert.match(world, /<WildsEnvironment/);
  });

  it("reveals terrain scale with bounded quality-aware depth", async () => {
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    const worldArt = await readFile("src/features/play/WildsWorldArt.tsx", "utf8");
    const environment = await readFile("src/features/play/WildsEnvironment.tsx", "utf8");

    assert.match(world, /const fogFar = qualityProfile\.tier === "low" \? 38 : qualityProfile\.tier === "medium" \? 46 : 52/);
    assert.match(world, /<fog attach="fog" args=\{\[interior \? "#020304" : kaiFog, interior \? 2 : fogNear, interior \? 22 : fogFar\]\}/);
    assert.match(environment, /terrainRadius = qualityProfile\.tier === "low" \? 2 : qualityProfile\.tier === "medium" \? 3 : 4/);
    assert.match(environment, /name="world-physical-water"/);
    assert.match(worldArt, /name="world-route-waystones"/);
    assert.doesNotMatch(worldArt, /useFrame|requestAnimationFrame|Math\.random/);
  });

  it("gives traversal discoveries and approaches authored readable forms", async () => {
    const environment = await readFile("src/features/play/WildsEnvironment.tsx", "utf8");

    assert.match(environment, /name="overlook-compass-inlay"/);
    assert.match(environment, /name="overlook-sightglass"/);
    assert.match(environment, /name="landmark-approach-crown"/);
    assert.match(environment, /Open \$\{overlook\.name\} vista/);
    assert.match(environment, /overlook\.distance <= 2\.2/);
  });

  it("builds the explorer from articulated anatomy and secondary motion", async () => {
    const explorer = await readFile("src/features/play/WildsExplorer.tsx", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");

    for (const joint of ["hips", "spine", "leftElbow", "rightElbow", "leftKnee", "rightKnee", "satchel", "scarf"]) {
      assert.match(explorer, new RegExp(joint));
    }
    assert.match(explorer, /movingUntil/);
    assert.match(explorer, /breath/);
    assert.match(explorer, /footPlant/);
    assert.match(world, /<WildsExplorer/);
    assert.match(explorer, /name="hips" position=\{\[0, 0\.72, 0\]\}/);
    assert.match(explorer, /hips\.current\.position\.y = ledgePose\?\.hipY \?\? \(0\.72 \+ footPlant \* 0\.012/);
    assert.match(explorer, /position=\{\[side \* WILDS_EXPLORER_HIP_HALF_WIDTH, WILDS_EXPLORER_HIP_Y, 0\]\} ref=\{knee\}/);
    assert.match(explorer, /object=\{trousers\.mesh\}/);
    assert.doesNotMatch(explorer, /"leftLeg"/);
    assert.doesNotMatch(explorer, /name="bootSole"/);
    assert.match(explorer, /name="rearHair"/);
    assert.match(explorer, /name="identity-bound-face"/);
    assert.match(explorer, /createWildsExplorerFace/);
  });

  it("adds deterministic canopy atmosphere and proximity motion", async () => {
    const atmosphere = await readFile("src/features/play/WildsAtmosphere.tsx", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");

    assert.match(atmosphere, /function SunShafts/);
    assert.match(atmosphere, /function PollenDrift/);
    assert.doesNotMatch(atmosphere, /canopy-shadows|circleGeometry/);
    assert.match(atmosphere, /<directionalLight\s+castShadow/);
    const trees = await readFile("src/features/play/WildsEnvironment.tsx", "utf8");
    assert.match(trees, /castShadow.*name="ecology-trunk"/);
    assert.match(atmosphere, /foliage-surge/);
    assert.match(world, /<WildsAtmosphere/);
  });

  it("avoids competing float transforms and unstable contact shadows", async () => {
    const source = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");

    assert.doesNotMatch(source, /\bFloat\b/);
    assert.doesNotMatch(source, /ContactShadows/);
    assert.doesNotMatch(source, /preserveDrawingBuffer/);
    assert.doesNotMatch(source, /<planeGeometry args=\{\[1\.05, 9\.6\]\}/);
    assert.doesNotMatch(source, /tubeGeometry/);
    assert.match(source, /StreamedTerrain/);
  });

  it("exposes renderer and game-state diagnostics for release profiling", async () => {
    const source = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");

    assert.match(source, /__THREE_GAME_DIAGNOSTICS__/);
    assert.match(source, /renderer:\s*gl\.info/);
  });

  it("uses a warning-free quality profile and publishes budget status", async () => {
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    const pkg = JSON.parse(await readFile("package.json", "utf8")) as { dependencies: Record<string, string> };

    assert.equal(pkg.dependencies.three, "0.182.0");
    assert.doesNotMatch(world, /\n\s*shadows\s*\n/);
    assert.match(world, /shadows=\{\{ type: THREE\.PCFShadowMap \}\}/);
    assert.match(world, /qualityProfile\.dpr/);
    assert.match(world, /rendererBudgetStatus/);
    assert.match(world, /warningFreeCompatibility/);
  });

  it("gives the four companions distinct authored silhouettes", async () => {
    const source = await readFile("src/features/play/WildsCreatureActor.tsx", "utf8");

    assert.match(source, /function CreatureIdentityDetail/);
    for (const id of ["mintcub", "voltray", "ledgerfox", "titanseal"]) {
      assert.match(source, new RegExp(`familyId === ["']${id}["']`));
    }
  });

  it("renders genome-driven creature actors with emotional battle poses", async () => {
    const actor = await readFile("src/features/play/WildsCreatureActor.tsx", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    for (const pose of ["idle", "curious", "attack", "impact", "weakened", "capture"]) {
      assert.match(actor, new RegExp(`"${pose}"`));
    }
    for (const body of ["long", "armored", "winged", "serpentine"]) {
      assert.match(actor, new RegExp(`body === "${body}"`));
    }
    assert.match(actor, /wilds-creature-face/);
    assert.match(actor, /wilds-creature-limbs/);
    assert.match(actor, /useFrame/);
    assert.match(world, /<WildsCreatureActor/);
  });

  it("keeps compact controls inside the world and opens strategy from one icon dock", async () => {
    const source = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const controls = await readFile("src/features/play/WildzWorldControls.tsx", "utf8");
    const creatureDrawer = await readFile("src/features/play/WildzCreatureDrawer.tsx", "utf8").catch(() => "");
    const commandDock = await readFile("src/features/play/WildsCommandDock.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");
    const stageControls = source.indexOf("<WildzWorldControls");
    const eventToast = source.indexOf('<div className={`wilds-event-toast');

    assert.ok(stageControls > source.indexOf("<WildsWorldCanvas") && stageControls < eventToast);
    assert.match(controls, /<WildsCommandDock/);
    assert.doesNotMatch(source, /<div className="wildz-social-stack">/);
    for (const key of ["mission", "fieldGuide", "satchel", "deck", "vault"]) assert.match(source, new RegExp(`key: "${key}"`));
    assert.match(source, /badge: `\$\{sagaProgressPercent\}%`/);
    assert.match(source, /badge: `\$\{discoveredKaiLineages\.size\}\/∞`/);
    assert.match(source, /badge: state\.beans/);
    assert.match(source, /badge: state\.inventory\.length/);
    assert.doesNotMatch(source, /<details className="wilds-mission-card">/);
    assert.doesNotMatch(source, /<details className="wilds-command-tray/);
    assert.doesNotMatch(source, /<details className="wilds-inventory-tray">/);
    assert.match(source, /Portable card vault/);
    assert.match(source, /type: "select-asset"/);
    assert.match(source, /<WildsInventory/);
    assert.match(controls, /<WildzCreatureDrawer/);
    assert.doesNotMatch(controls, /sortedCards\.map/);
    assert.doesNotMatch(creatureDrawer, /WildsInventory|cameraHeading|movementMode|playerPosition/);
    assert.match(commandDock, /activeItem = items\.find\(\(item\) => item\.key === activeKey\)/);
    assert.match(commandDock, /useMemo\(\(\) => activeItem\?\.renderContent\(\), \[activeItem\]\)/);
    assert.match(commandDock, /\{activeItem && typeof document !== "undefined" \? createPortal\([\s\S]*?\{activeContent\}/);
    assert.match(controls, /bedSleep \? <button aria-label=\{bedSleep.sleeping \? "Wake up" : "Sleep in bed"\}/);
    assert.match(source, /key: "mission"/);
    assert.match(css, /\.mobile-play-wrap \.wilds-stage\s*\{[^}]*min-height:\s*0/);
    assert.doesNotMatch(css, /\.mobile-play-wrap \.wilds-stage\s*\{[^}]*min-height: 286px/);
    const hudMount = source.slice(source.indexOf("<WildzReferenceHud"), source.indexOf("/>", source.indexOf("<WildzReferenceHud")));
    assert.match(hudMount, /character=\{character\}/);
    assert.doesNotMatch(hudMount, /activeCard|condition/);
    assert.doesNotMatch(source, /wilds-coordinate-badges/);
    assert.doesNotMatch(controls, /fieldPowers=\{fieldPowers\}|onUsePower|onSelectAbility/);
    assert.doesNotMatch(source, /setSearchArmed\(false\)/);
    assert.match(source, /state\.encounter\.proximity/);
  });

  it("balances quick utilities, movement, and the active companion thumb command", async () => {
    const controls = await readFile("src/features/play/WildzWorldControls.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");

    assert.doesNotMatch(controls, /wildz-play-control-rail|wildz-social-actions/);
    assert.match(controls, /className=(?:"|\{`)[^\n]*wildz-quick-utilities/);
    assert.match(controls, /<WildzDpad/);
    assert.match(controls, /<WildsCompanionCommand/);
    assert.match(css, /\.wildz-world-controls\s*\{[^}]*position:\s*absolute/s);
  });

  it("surfaces endless chapter equity and deterministic world events", async () => {
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const sagaPanel = await readFile("src/features/play/WildsSagaPanel.tsx", "utf8");
    const environment = await readFile("src/features/play/WildsEnvironment.tsx", "utf8");
    assert.match(campaign, /projectWorldProgression/);
    assert.match(campaign, /projectWildsSaga/);
    assert.match(campaign, /<WildsSagaPanel/);
    assert.match(sagaPanel, /Today['"]s living chapter/);
    assert.match(sagaPanel, /Why the world changed/);
    assert.match(environment, /worldMastery/);
  });

  it("uses a drag trackpad and streams terrain around the player", async () => {
    const controls = await readFile("src/features/play/WildzDpad.tsx", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    const environment = await readFile("src/features/play/WildsEnvironment.tsx", "utf8");

    assert.match(controls, /function WildzDpad/);
    assert.match(controls, /setPointerCapture/);
    assert.match(controls, /cameraRelativeMovement/);
    assert.match(world, /function StreamedTerrain/);
    assert.match(environment, /WILDS_TILE_SIZE/);
  });

  it("keeps mobile movement aligned while players orbit and pinch the gameplay camera", async () => {
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const controls = await readFile("src/features/play/WildzDpad.tsx", "utf8");

    assert.match(world, /OrbitControls/);
    assert.match(world, /enableDamping/);
    assert.match(world, /enablePan=\{false\}/);
    assert.match(world, /minDistance=\{\.45\}/);
    assert.match(world, /maxDistance=\{12\.5\}/);
    assert.match(world, /minPolarAngle=\{(?:0)?\.38\}/);
    assert.match(world, /maxPolarAngle=\{Math\.PI \/ 2\.15\}/);
    assert.match(world, /touches=\{\{ ONE: THREE\.TOUCH\.ROTATE, TWO: THREE\.TOUCH\.DOLLY_ROTATE \}\}/);
    const cameraRig = world.slice(world.indexOf("function CameraRig"), world.indexOf("function frameSeconds"));
    assert.match(cameraRig, /<OrbitControls/);
    assert.match(campaign, /cameraHeadingRef/);
    assert.doesNotMatch(campaign, /useState\(0\).*cameraHeading/);
    assert.match(controls, /cameraRelativeMovement/);
    assert.match(controls, /cameraHeadingRef\.current/);
    assert.doesNotMatch(world, /camera\.position\.lerp\(target/);
  });

  it("prevents accidental selection and long-press callouts across the gameplay surface", async () => {
    const css = await readFile("app/globals.css", "utf8");

    assert.match(css, /\.wilds-play-panel[\s\S]*?-webkit-touch-callout:\s*none/);
    assert.match(css, /\.wilds-play-panel[\s\S]*?-webkit-user-select:\s*none/);
    assert.match(css, /\.wilds-play-panel[\s\S]*?user-select:\s*none/);
  });

  it("renders an accessible Receiz Capsule reward and bounded card inventory", async () => {
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const reward = await readFile("src/features/play/WildsCaptureReward.tsx", "utf8");
    const inventory = await readFile("src/features/play/WildsInventory.tsx", "utf8");
    const card = await readFile("src/features/play/WildsCard.tsx", "utf8");
    const cardExport = await readFile("src/features/play/card-export.ts", "utf8");
    const css = await readFile("app/globals.css", "utf8");
    const growth = await readFile("src/features/play/WildsGrowthPanel.tsx", "utf8");
    const transformation = await readFile("src/features/play/WildsTransformation.tsx", "utf8");
    const ceremony = await readFile("src/features/play/WildsChildCeremony.tsx", "utf8");

    assert.match(campaign, /type: "search-point"/);
    const gameplay = await readFile("src/features/play/game-state.ts", "utf8");
    assert.match(campaign, /advanceWildsCapturePresentation\(current, uPulse\)/);
    assert.match(gameplay, /function advanceWildsCapturePresentation[^]*?rootWildsInputInKai\(\{ type: "advance-encounter"/);
    assert.doesNotMatch(campaign, /playStatePublisherRef\.current\?\.flush\(\)\.then\(/);
    assert.match(campaign, /WildsCaptureReward/);
    assert.match(campaign, /WildsInventory/);
    assert.match(campaign, /useState\(\(\) => initialState\)/);
    assert.match(campaign, /createWildzGameplayPublisher/);
    assert.match(campaign, /playStatePublisherRef\.current\?\.schedule\(\{ state, continuity, onChange: onPlayStateChangeRef\.current \}, sourceTruthChanged\)/);
    assert.doesNotMatch(campaign, /WILDS_SAVE_KEY|localStorage\.setItem\([^,]*wilds:save/);
    assert.match(reward, /role="dialog"/);
    assert.match(reward, /aria-live="assertive"/);
    assert.match(reward, /wilds-capture-capsule/);
    assert.match(reward, /wilds-capture-showcase/);
    assert.doesNotMatch(reward, /<WildsCard asset=\{asset\} compact/);
    assert.match(inventory, /type="search"/);
    assert.match(inventory, /inventoryPageSize/);
    assert.match(inventory, /wilds-inventory-page/);
    assert.match(inventory, /onPointerDown=/);
    assert.match(inventory, /onPointerCancel=/);
    assert.match(inventory, /onLostPointerCapture=/);
    assert.match(inventory, /inventorySwipePageDelta/);
    const pointerDown = inventory.slice(inventory.indexOf("onPointerDown="), inventory.indexOf("onPointerMove="));
    assert.match(pointerDown, /swipeStart\.current\s*=\s*\{\s*x:\s*event\.clientX,\s*y:\s*event\.clientY\s*\}/);
    assert.match(pointerDown, /setPointerCapture\??\.\?\(event\.pointerId\)|setPointerCapture\(event\.pointerId\)/);
    assert.ok(pointerDown.indexOf("swipeStart.current") < pointerDown.indexOf("setPointerCapture"));
    assert.match(inventory, /wilds-vault-page-dots/);
    assert.match(inventory, /downloadPreparedCardArtifact/);
    assert.match(inventory, /preparePortableCardArtifact/);
    assert.match(inventory, /Set as active deck leader/);
    assert.match(inventory, /type: "select-asset"/);
    assert.match(inventory, /type: "evolve"/);
    assert.match(card, /wilds-card-foil/);
    assert.match(card, /wildsCardArtwork/);
    assert.match(await readFile("src/features/play/wilds-card-artwork.ts", "utf8"), /renderWildsCollectibleArt/);
    assert.match(await readFile("src/features/play/wilds-collectible-art.ts", "utf8"), /fit:\s*['"]full-body['"]/);
    assert.match(cardExport, /export \{renderWildsCardSvg\} from "\.\/card-svg"/);
    assert.match(await readFile("src/features/play/card-svg.ts", "utf8"), /renderWildsCollectibleArt/);
    assert.match(growth, /What remains/);
    assert.match(growth, /Growth history/);
    assert.match(transformation, /aria-label="Living card transformation"/);
    assert.match(transformation, /aria-live="assertive"/);
    assert.match(ceremony, /Both parents remain yours/);
    assert.match(ceremony, /aria-label="Living child ceremony"/);
    assert.match(ceremony, /wilds-lineage-egg/);
    assert.match(ceremony, /wilds-hatched-card/);
    assert.match(ceremony, /phase === "revealed"/);
    assert.match(card, /wilds-card-hatched-mark/);
    assert.match(inventory, /WildsGrowthPanel/);
    assert.match(campaign, /WildsTransformation/);
    assert.match(campaign, /WildsChildCeremony/);
    assert.doesNotMatch(card, /wilds-card-creature-core/);
    assert.doesNotMatch(cardExport, /function creatureMark/);
    assert.match(css, /\.heartbound-card-art\s*>\s*svg\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%;[^}]*max-width:\s*100%;/s);
    assert.match(css, /\.wilds-command-dock\s*\{[^}]*grid-template-columns:\s*repeat\(4/s);
    assert.doesNotMatch(css, /\.mobile-play-wrap \.wilds-command-system\s*\{[^}]*position:\s*fixed/s);
    assert.match(css, /\.mobile-play-wrap \.wilds-shell\s*\{[^}]*grid-template-rows:\s*minmax\(0, 1fr\) auto;[^}]*height:\s*100%/s);
    assert.match(css, /\.mobile-play-wrap \.wilds-world\s*\{[^}]*grid-template-rows:\s*minmax\(0, 1fr\) 68px/s);
    assert.match(css, /\.wilds-command-badge/);
    assert.match(css, /\.wilds-command-sheet\s*\{[^}]*position:\s*absolute/s);
    assert.match(css, /env\(safe-area-inset-bottom\)/);
    assert.match(css, /\.wilds-inventory-page\s*\{[^}]*touch-action:\s*pan-y/s);
    assert.match(css, /\.wilds-vault-page-dots/);
    assert.match(css, /prefers-reduced-motion/);
    assert.match(css, /\.heartbound-card-art\s*\{[^}]*aspect-ratio:\s*16\s*\/\s*10;/s);
    assert.match(css, /\.wilds-capture-showcase\s*\{[^}]*isolation:\s*isolate/s);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.wilds-capture-capsule/);
  });

  it("gives capture locking, world feedback, and reward one premium proof language", async () => {
    const battle = await readFile("src/features/play/WildsBattle.tsx", "utf8");
    const reward = await readFile("src/features/play/WildsCaptureReward.tsx", "utf8");
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");

    assert.match(battle, /data-capture-phase=\{encounterPhase\}/);
    assert.match(battle, /wilds-battle-capture-progress/);
    assert.match(reward, /wilds-capture-seal-facts/);
    assert.match(reward, /asset\.manifest\.stats\.health/);
    assert.match(reward, /className="wilds-capture-action/);
    assert.match(campaign, /wilds-event-toast\$\{captureToastActive \? " is-capture" : ""\}/);
    assert.match(campaign, /Icons\.seal/);
    assert.match(css, /\.wilds-event-toast\.is-capture\s*\{[^}]*border-color:[^}]*background:/s);
    assert.match(css, /\.wilds-capture-dialog\s*\{[^}]*isolation:\s*isolate/s);
  });

  it("renders a complete living character back with exact proof controls", async () => {
    const cardBack = await readFile("src/features/play/WildsCardBack.tsx", "utf8");

    assert.match(cardBack, /aria-label="Living card back"/);
    assert.match(cardBack, /Character story/);
    assert.match(cardBack, /Personality/);
    assert.match(cardBack, /Gameplay intelligence/);
    assert.match(cardBack, /Full visual DNA/);
    assert.match(cardBack, /wilds-dna-fingerprint/);
    assert.match(cardBack, /Groth16 carrier/);
    assert.match(cardBack, /Complete offline proof/);
    assert.match(cardBack, /Copy canonical proof/);
    assert.match(cardBack, /Download canonical proof/);
    assert.match(cardBack, /portableCardPngBlob\(asset\)[\s\S]*setPngProof\(readPortableCardFromPng[\s\S]*Show image fingerprint/);
    assert.match(cardBack, /Permanent death record/);
    assert.match(cardBack, /Death recorded/);
    assert.match(cardBack, /aria-live="polite"/);
  });

  it("keeps retired creatures in the Card Vault memorial and out of the playable Slate", async () => {
    const inventory = await readFile("src/features/play/WildsInventory.tsx", "utf8");
    const drawer = await readFile("src/features/play/WildzCreatureDrawer.tsx", "utf8");
    const roster = await readFile("src/features/play/vault-companion-roster.ts", "utf8");
    const css = await readFile("app/globals.css", "utf8");
    assert.match(inventory, /is-retired/);
    assert.match(inventory, /Retired memorial/);
    assert.match(inventory, /selectedRetired/);
    assert.match(inventory, /selectedRetired \? <div className="wilds-vault-card-memorial"/);
    assert.match(inventory, /: <WildsCardScene onSaveProof=\{\(\) => saveVerifiedCard\(selected\)\} asset=\{selected\} condition=\{state\.adventureConditions\[selected\.id\]\} origin=\{origin\} qr=\{qr\} speaking=\{speakingAssetId === selected\.id\} deferBack tapToFlip flipped=\{showingBack\} onFlippedChange=\{back => setTurned\(back \? selected : null\)\} \/>/);
    assert.match(roster, /const retired = condition\.life === "dead"/);
    assert.match(roster, /if \(retired\) return \[\]/);
    assert.doesNotMatch(drawer, /is-retired|wildz-memorial-card-viewer/);
    assert.match(inventory, /swipe to view death record/);
    assert.match(css, /\.wilds-inventory-grid > button\.is-retired/);
  });

  it("resolves public cards across devices and physically flips the complete card", async () => {
    const page = await readFile("src/features/play/WildsCardPage.tsx", "utf8");
    const scene = await readFile("src/features/play/WildsCardScene.tsx", "utf8");
    const cardExport = await readFile("src/features/play/card-export.ts", "utf8");
    const cardRoute = await readFile("app/api/cards/[assetId]/route.ts", "utf8");
    const inventory = await readFile("src/features/play/WildsInventory.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");

    assert.match(page, /fetch\(`\/api\/cards\/\$\{encodeURIComponent\(assetId\)\}`/);
    assert.doesNotMatch(page, /not found locally/i);
    assert.match(scene, /WildsCardBack/);
    assert.match(scene, /wilds-card-flipper/);
    assert.match(scene, /onPointerDown/);
    assert.match(scene, /onPointerUp/);
    assert.match(scene, /Math\.abs\(deltaX\) >= 28/);
    assert.match(scene, /event\.key === "Enter" \|\| event\.key === " "/);
    assert.match(scene, /aria-hidden=\{flipped\}/);
    assert.match(scene, /aria-hidden=\{!flipped\}/);
    assert.doesNotMatch(scene, /wilds-card-flip-control/);
    assert.doesNotMatch(css, /\.wilds-card-flip-control/);
    assert.match(cardExport, /requireGloballyAvailablePublicWildsCard/);
    assert.doesNotMatch(cardExport, /BROWSER_RECEIZ_ID_SESSION_KEY|keyFile|passphrase/);
    assert.doesNotMatch(cardRoute, /keyFile|passphrase|privateKey/);
    assert.match(cardRoute, /parseSignedWildzCardPublication/);
    assert.match(cardRoute, /resolveWildzCookieActor/);
    assert.match(cardRoute, /publishPublicStore\(\{\s*\.\.\.base,\s*state:/);
    assert.match(cardRoute, /status:\s*503/);
    assert.doesNotMatch(cardRoute, /createReceizWildzPublicRepository|hasPublicationAuthority|published:\s*false/);
    assert.match(inventory, /cardSavePresentation\("saving"\)/);
    assert.match(inventory, /downloadPreparedCardArtifact/);
    assert.match(inventory, /cardSavePresentation\("success"\)/);
    const cardSvg = await readFile("src/features/play/card-svg.ts", "utf8");
    assert.match(cardSvg, /premiumQrSvg\(cardPath/);
    assert.match(cardExport, /requireGloballyAvailablePublicWildsCard/);
    assert.match(cardExport, /requireGloballyAvailablePublicWildsCard\(asset\)/);
    assert.match(cardExport, /origin: WILDZ_PRODUCT\.origin/);
    assert.match(cardSvg, /errorCorrectionLevel:\s*"L"/);
    assert.match(css, /backface-visibility:\s*hidden/);
    assert.match(css, /-webkit-backface-visibility:\s*hidden/);
    assert.match(css, /\.wilds-card-face-back\s*\{[^}]*opacity:\s*0/);
    assert.match(css, /\.wilds-card-flipper\.is-flipped\s+\.wilds-card-face-back\s*\{[^}]*opacity:\s*1/);
    assert.match(css, /\.wilds-collectible-card\s*\{[^}]*overflow:\s*hidden/);
    assert.match(css, /\.wilds-card-face-front\s*\{[^}]*transform:\s*translateZ\(0\.1px\)/);
    assert.doesNotMatch(css, /\.wilds-collectible-card\s*\{[^}]*clip-path:/);
    assert.doesNotMatch(css, /\.wilds-card-foil\s*\{[^}]*inset:\s*-35%/s);
    assert.match(campaign, /\{deckCards\.length\}\/∞/);
  });

  it("restores the complete vault inside a scrollable mobile command sheet", async () => {
    const inventory = await readFile("src/features/play/WildsInventory.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");

    assert.match(inventory, /import QRCode from "qrcode"/);
    assert.match(inventory, /requireGloballyAvailablePublicWildsCard/);
    assert.match(inventory, /QRCode\.toDataURL\(record\.sourceUrl/);
    assert.match(inventory, /<WildsCardScene onSaveProof=\{\(\) => saveVerifiedCard\(selected\)\} asset=\{selected\} condition=\{state\.adventureConditions\[selected\.id\]\} origin=\{origin\} qr=\{qr\}/);
    assert.match(inventory, />Import card or vault</);
    assert.match(inventory, /"Save verified vault"/);
    assert.match(inventory, /cardSave\.button/);
    assert.match(inventory, /aria-label="Import card or vault"/);
    assert.match(inventory, /aria-label="Save verified vault"/);
    assert.match(inventory, /aria-busy=\{vaultSaving\}/);
    assert.match(inventory, /aria-busy=\{cardSaving\}/);
    assert.match(inventory, /wilds-action-busy/);
    assert.match(inventory, /aria-label="Fuse cards"/);
    assert.match(inventory, /setVaultMessage/);
    assert.match(inventory, /type: "fuse-cards"/);
    assert.match(inventory, /WildsGrowthPanel/);
    assert.match(inventory, /type: "evolve"/);
    assert.match(inventory, /Verify \+ list on Exchange/);
    assert.doesNotMatch(inventory, /<WildsCard asset=\{selected\}/);
    assert.doesNotMatch(css, /\.wilds-command-sheet-content \.wilds-inventory > header \{ display: none; \}/);
    assert.match(css, /\.wilds-command-sheet\s*\{[^}]*grid-template-rows:\s*auto minmax\(0, 1fr\)/s);
    assert.match(css, /\.wilds-command-sheet-chrome\s*\{[^}]*border-bottom:/s);
    assert.match(css, /\.wilds-command-sheet-content\s*\{[^}]*overflow-y:\s*auto/s);
    assert.match(css, /\.wilds-command-sheet-content \.wilds-vault-actions\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*40px\)[^}]*justify-content:\s*end/s);
    assert.match(css, /\.wilds-command-sheet-content \.wilds-import-card\s*\{[^}]*width:\s*40px[^}]*min-height:\s*44px/s);
    assert.match(css, /\.wilds-command-sheet-content \.wilds-import-card::before\s*\{[^}]*inset:\s*4px/s);
    assert.doesNotMatch(css, /\.wilds-command-sheet-content \.wilds-inventory > header \.wilds-import-card\s*\{[^}]*width:\s*100%/s);
    assert.match(css, /\.wilds-command-sheet-content \.wilds-import-card span\s*\{[^}]*display:\s*none/s);
    assert.match(css, /\.wilds-inventory-detail \.wilds-card-scene\s*\{[^}]*aspect-ratio:\s*5\s*\/\s*7/s);
    assert.match(css, /\.wilds-action-feedback:active/);
    assert.match(css, /\.wilds-action-feedback\.wilds-action-busy/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
    assert.match(css, /\.mobile-play-wrap \.wilds-command-sheet\s*\{[^}]*top:\s*calc\(52px \+ env\(safe-area-inset-top\)\)[^}]*max-height:\s*none/s);
  });

  it("keeps creatures hidden until an exact terrain search reveals one", async () => {
    const battleSwitch = await readFile("src/features/play/WildsBattleSwitch.tsx", "utf8");
    const state = await readFile("src/features/play/game-state.ts", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    const environment = await readFile("src/features/play/WildsEnvironment.tsx", "utf8");
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const battle = await readFile("src/features/play/WildsBattle.tsx", "utf8");

    assert.match(state, /searchHiddenHotspots/);
    assert.match(world, /function SearchableTerrain/);
    assert.match(environment, /function EcologyInstances/);
    assert.match(environment, /<EcologyInstances/);
    assert.match(world, /<WildsExplorer/);
    assert.match(environment, /projectWildsBiome/);
    assert.doesNotMatch(campaign, /Choose your explorer|Female explorer|Male explorer/);
    assert.match(campaign, /character=\{character\}/);
    assert.match(campaign, /<WildsBattle/);
    assert.match(battle, /wilds-battle-turn/);
    assert.match(battle, /wilds-battle-intent/);
    assert.match(battle, /wilds-battle-condition/);
    assert.match(battle, /type: "focus"/);
    assert.match(battle, /aria-label="Capture weakened creature"/);
    assert.match(battle, /<WildsBattleSwitch/);
    assert.match(battleSwitch, /Switch active card/);
    assert.match(battle, /battle\.wild\.hpRatio > 0\.3/);
    assert.match(world, /function EncounterSequence/);
    assert.match(world, /const encounter = state\.encounter/);
    assert.doesNotMatch(world, /nearbyCreatureCards\(state\.player\)/);
    assert.doesNotMatch(world, /\{creatureCards\.map/);
    assert.doesNotMatch(world, /habitatNodes\.map/);
    assert.match(world, /function RustlingClue/);
    assert.match(world, /encounter\.proximity === "hot"/);
    assert.match(world, /HabitatCover cover=\{encounter\.cover/);
    assert.match(campaign, /signal-\$\{state\.encounter\.proximity\}/);
  });

  it("anchors compact battle health to both combatants above the gameplay HUD", async () => {
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    const battle = await readFile("src/features/play/WildsBattle.tsx", "utf8");
    const css = await readFile("app/globals.css", "utf8");

    assert.match(world, /function BattleWorldTelemetry/);
    assert.match(world, /fighter=\{state\.battle\.player\}/);
    assert.match(world, /fighter=\{state\.battle\.wild\}/);
    assert.match(world, /function isBattleTelemetryPhase/);
    assert.equal((world.match(/state\.battle && isBattleTelemetryPhase\(state\.encounter\.phase\)/g) ?? []).length, 2);
    assert.match(world, /zIndexRange=\{\[64, 56\]\}/);
    assert.match(world, /role="meter"/);
    assert.match(world, /aria-label=\{`\$\{fighter\.name\} health \$\{fighter\.hp\} of \$\{fighter\.maxHp\}`\}/);
    assert.match(css, /\.wilds-battle-world-stat\s*\{[^}]*width:\s*clamp\(118px,\s*18vw,\s*156px\)[^}]*pointer-events:\s*none/s);
    assert.match(css, /\.wilds-battle-world-stat-meter\s*\{[^}]*height:\s*3px[^}]*overflow:\s*hidden/s);
    assert.match(css, /\.wilds-battle-world-stat\.capture-ready/);
    assert.match(campaign, /wild-battle-active/);
    assert.match(css, /\.wilds-stage\.wild-battle-active \.wilds-world-navigator-stack[\s\S]*?visibility:\s*hidden/);
    assert.match(css, /\.wilds-stage\.wild-battle-active \.wilds-live-cluster[\s\S]*?visibility:\s*hidden/);
    assert.match(css, /\.wilds-battle\s*\{[^}]*z-index:\s*90/s);
    assert.match(css, /\.wilds-battle\s*\{[^}]*bottom:\s*var\(--wildz-combat-control-clearance\)/s);
    assert.match(css, /@media \(display-mode:\s*standalone\) and \(pointer:\s*coarse\)[\s\S]*?--wildz-combat-control-clearance:/s);
    assert.doesNotMatch(battle, /function HealthBar/);
  });

  it("renders the SDK-native live multiplayer loop inside the shared world", async () => {
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const world = await readFile("src/features/play/WildsWorldCanvas.tsx", "utf8");
    const multiplayer = await readFile("src/features/play/WildsMultiplayer.tsx", "utf8");
    const hook = await readFile("src/features/play/use-wilds-multiplayer.ts", "utf8");
    const styles = await readFile("app/globals.css", "utf8");

    assert.match(campaign, /useWildsMultiplayer/);
    assert.match(campaign, /enabled: enabled && Boolean\(activeAsset\)/);
    assert.match(campaign, /style: explorerStyle/);
    assert.match(campaign, /remotePlayers=\{multiplayer\.remotePlayers\}/);
    assert.match(campaign, /const combatSurface = projectPlayCombatSurface\(\{[\s\S]*pvp: Boolean\(multiplayer\.activeBattle\)[\s\S]*\}\)/);
    assert.match(campaign, /combatSurface === "pvp" \? " pvp-active"/);
    assert.match(world, /function RemoteExplorer/);
    assert.match(world, /onSelectPlayer/);
    assert.match(world, /zIndexRange=\{\[12, 0\]\}/);
    assert.match(world, /className="wilds-world-label"[\s\S]*?zIndexRange=\{\[10, 0\]\}/);
    assert.match(multiplayer, /Share Wildz invite/);
    assert.match(multiplayer, /shareWildzInvite/);
    assert.match(multiplayer, /Invite link copied/);
    assert.match(multiplayer, /Wildz invite shared/);
    assert.doesNotMatch(multiplayer, />PRACTICE</);
    assert.match(multiplayer, /viewBox="0 0 24 24"/);
    assert.doesNotMatch(multiplayer, /aria-label="Copy invite link"/);
    assert.match(multiplayer, /window\.setTimeout\(\(\) => setNotice\(""\), 2_800\)/);
    assert.doesNotMatch(styles, /content: "↗"/);
    assert.match(styles, /\.wilds-live-badge, \.wilds-live-share \{ min-height: 30px/);
    assert.match(styles, /\.wilds-live-share \{[\s\S]*?width: 30px/);
    assert.match(multiplayer, /onRosterOpenChange\?: \(open: boolean\) => void/);
    assert.match(campaign, /multiplayer-roster-open/);
    assert.match(styles, /\.wilds-stage\.multiplayer-roster-open\s*\{[^}]*z-index:\s*39/s);
    assert.match(styles, /\.wilds-stage\.multiplayer-roster-open \.wilds-world-label,[\s\S]*?\.wilds-stage\.multiplayer-roster-open \.wilds-remote-nameplate\s*\{[^}]*visibility:\s*hidden/s);
    assert.match(multiplayer, /Friendly battle/);
    assert.match(multiplayer, /Return to world/);
    assert.match(hook, /dismissBattle/);
    assert.match(multiplayer, /Card stake/);
    assert.match(multiplayer, /Compliance locked/);
    assert.match(hook, /\/api\/wilds\/multiplayer\/session/);
    assert.match(hook, /\/api\/wilds\/multiplayer\/snapshot/);
    assert.match(hook, /\/api\/wilds\/atlas/);
    assert.doesNotMatch(hook, /setMode\("local_practice"\)/);
    assert.match(hook, /wildsJoin/);
    assert.doesNotMatch(hook, /navigator\.clipboard/);
  });

  it("keeps animated card foil inside rounded inventory corners", async () => {
    const styles = await readFile("app/globals.css", "utf8");

    assert.match(styles, /--card-border: 8px/);
    assert.match(styles, /\.wilds-card-foil \{[\s\S]*?z-index: 0;/);
    assert.match(styles, /background-clip: padding-box/);
    assert.match(styles, /backface-visibility: hidden/);
    assert.match(styles, /\.wilds-collectible-card > :not\(\.wilds-card-foil\)/);
  });

  it("uses Next navigation for every internal standalone-card action", async () => {
    const source = await readFile("src/features/play/WildsCardPage.tsx", "utf8");

    assert.match(source, /import Link from "next\/link"/);
    assert.doesNotMatch(source, /<a\s+[^>]*href=\{?[`"]\/?/);
    assert.match(source, /<Link className="wilds-card-home" href="\/#play">/);
    assert.match(source, /<Link href=\{`\/?\?card=/);
  });

  it("keeps verified card and vault PNG recovery inside the game kernel", async () => {
    const cardExport = await readFile("src/features/play/card-export.ts", "utf8");

    assert.match(cardExport, /verifyPortableCardPng/);
    assert.match(cardExport, /verifyPortableVaultPng/);
    assert.match(cardExport, /readPortableCardFromPng/);
    assert.match(cardExport, /readPortableVaultFromPng/);
    assert.doesNotMatch(cardExport, /ProductEditorPanel|shop products/);
  });

  it("integrates a gesture-safe audio lifecycle and accessible settings", async () => {
    const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
    const statusHud = await readFile("src/features/play/WildsBalancedStatusHud.tsx", "utf8");
    const hook = await readFile("src/features/play/use-wilds-presentation.ts", "utf8");
    const controls = await readFile("src/features/play/WildsAudioSettings.tsx", "utf8");

    assert.match(campaign, /useWildsPresentation/);
    assert.match(statusHud, /<WildsAudioSettings/);
    assert.match(hook, /pointerdown/);
    assert.match(hook, /runtime\.destroy\(\)/);
    assert.match(controls, /aria-label="Wilds audio settings"/);
    assert.match(controls, /Master volume/);
    assert.match(controls, /Effects volume/);
    assert.match(controls, /Ambience volume/);
    assert.match(controls, /Music volume/);
    assert.match(controls, /Mute Wilds audio/);
    assert.match(statusHud, /wilds-left-instrument-home/);
    const worldControls = campaign.slice(campaign.indexOf("<WildzWorldControls"));
    assert.doesNotMatch(worldControls, /<WildsAudioSettings/);
  });
});

it("shares one live presence read between the Atlas and the multiplayer roster", async () => {
  const map = await readFile("src/features/play/WildsWorldMap.tsx", "utf8");
  const campaign = await readFile("src/features/play/PlayCampaign.tsx", "utf8");
  const multiplayer = await readFile("src/features/play/use-wilds-multiplayer.ts", "utf8");

  assert.doesNotMatch(map, /\/api\/wilds\/atlas/);
  assert.match(campaign, /atlasPresence=\{multiplayer\.atlasPresence\}/);
  assert.match(map, /filterWildsAtlasPresence\(\{ exactPlayers: atlasPresence\.players, playerClusters: atlasPresence\.clusters \}/);
  assert.equal(multiplayer.match(/\/api\/wilds\/atlas/g)?.length, 1);
  assert.match(multiplayer, /if \(signal\.aborted\) return;/);
  assert.match(multiplayer, /controller\.abort\(\)/);
});

it("keeps a cold audio context off Atlas gestures without consuming the next gameplay gesture", async () => {
  const hook = await readFile("src/features/play/use-wilds-presentation.ts", "utf8");
  const trigger = await readFile("src/features/play/WildzMinimap.tsx", "utf8");
  const map = await readFile("src/features/play/WildsWorldMap.tsx", "utf8");

  assert.match(trigger, /className="wildz-minimap"/);
  assert.match(map, /className=\{`wilds-world-map/);
  assert.match(hook, /event\.target\.closest\("\.wildz-minimap, \.wilds-world-map"\)\) return;/);
  const warmup = hook.slice(hook.indexOf("const prepare ="), hook.indexOf("const notePointer"));
  assert.match(warmup, /runtimeRef\.current\?\.prepare\(\)/);
  assert.doesNotMatch(warmup, /unlockAudio\(\)/);
  const gesture = hook.slice(hook.indexOf("const unlock ="), hook.indexOf('window.addEventListener("pointerdown", notePointer'));
  assert.match(gesture, /void unlockAudio\(\);/);
  assert.match(gesture, /movementKey \|\| event\.target\.closest\("[^"]*\.wildz-dpad"\)\) void unlockAudio\(true\)/);
  assert.doesNotMatch(gesture, /\bprepare\(\)|hasBeenActive/);
  assert.match(hook, /window\.addEventListener\("pointerup", unlock, true\);/);
  assert.match(hook, /window\.addEventListener\("keydown", unlock, true\);/);
});

it("Atlas Build opens on the held view and keeps detailed placement terrain bounded", async () => {
  const map = await readFile("src/features/play/WildsWorldMap.tsx", "utf8");
  const canvas = await readFile("src/features/play/WildsAtlasCanvas.tsx", "utf8");
  const build = map.slice(map.indexOf("const openBuilder"), map.indexOf("const destination", map.indexOf("const openBuilder")));
  assert.doesNotMatch(build, /focusDistrict\(currentPosition\)/);
  assert.match(map, /detailRecenter=\{Boolean\(builder\?\.active && builder\.position\)/);
  assert.match(canvas, /localDetail \? projection\.nodes\.filter/);
  assert.match(canvas, /Math\.abs\(node\.regionX - projection\.gridCenterRegion\.x\) <= 1/);
  assert.match(canvas, /Math\.abs\(node\.regionZ - projection\.gridCenterRegion\.z\) <= 1/);
});

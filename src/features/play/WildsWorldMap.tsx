"use client";
import { visibleAtlas } from "./wilds-exploration-atlas";
import { sampleWildsTerrainForMap } from "./wilds-map-terrain";
import { projectWorldPoint, worldCoordinate, type WorldPoint } from "./wilds-world-frame";

import { projectWildsCustomBuildingMap } from "./wilds-custom-building-map";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { caveName } from "./wilds-cave-chart";
import { WildsCaveAtlas } from "./WildsCaveAtlas";
import { localPlaces, placeKey, type SavedPlaces, type SavedPlace } from "./wilds-saved-places";
import { Bookmark, House, Mountain, GripHorizontal } from "lucide-react";
import { createPortal } from "react-dom";
import { Icons } from "@/components/icons";
import { WILDS_REGION_SIZE, regionForPosition, type WildsPresence } from "./multiplayer-core";
import type { WildsLiveAtlasPresence } from "./use-wilds-multiplayer";
import { landmarkApproachPoint, WILDS_FLAGSHIP_LANDMARKS, type WildsLandmarkId } from "./wilds-landmarks";
import {
  filterWildsAtlasPresence,
  prepareWildsAtlasTerrain,
  projectWildsAtlasPresence,
  type WildsAtlasLandmark,
  type WildsAtlasZoom
} from "./wilds-world-atlas";
import { wildsExplorationContainsWorld, type WildsExplorationAtlas } from "./wilds-exploration-atlas";
import type { WildsQualityProfile } from "./wilds-quality-profile";
import { WildsMapSharing } from "./WildsMapSharing";
import { atlasElevationProfile } from "./wilds-atlas-profile";
import type { atlasScaleBar } from "./wilds-atlas-camera";
import { WildsAtlasCanvas, atlasTerrainHeight } from "./WildsAtlasCanvas";
import type { WildsAtlasBuilder } from "./WildsAtlasBuilder";
import type { CreationPhysicalSnapshot } from "./creation/physical-store";
import { WildsAtlasCivicPanel, type WildsAtlasCivicMode } from "./WildsAtlasCivicPanel";
import { WildsAtlasTerritories } from "./WildsAtlasTerritories";
import { wildsCityCellAt, wildsCityCellCenter, WILDS_CITY_MAX_CELLS, type WildsCityCell, type WildsCityCommand, type WildsCityFoundingAnchor } from "./wilds-city";
import type { WildsWorldProjection } from "./wilds-world-state";
import type { WildsEcologyKnowledge } from "./wilds-ecology-history";
import type { WildsBossKnowledge } from "./wilds-raid-history";
import type { WildsTrainerProjection } from "./wilds-saga-trainers";
import { canRestoreFocus } from "./focus-recovery";
import { WildsAtlasDirectory, WildsAtlasSettlement, type WildsAtlasDirectoryTab } from "./WildsAtlasDirectory";
import type { WildsCivicProjection } from "./wilds-civic-history";
import { sameWildzPlayerCoordinate } from "@/lib/receiz/wildz-player-coordinate";
import { describeWildsPoint } from "./wilds-world-geography";
import { wildsTrailDirection } from "./wilds-journey-discovery";

import { projectWildsRemoteRoamingMarkers } from "./wilds-roaming-presence";
import { useWildsCrewMap } from "./use-wilds-crew-map";
import type { WildsCrewMapSource } from "./wilds-crew-map";

const zoomLevels: readonly WildsAtlasZoom[] = ["world", "region", "landmark"];
type AtlasPosition = { x: number; z: number };
type AtlasDestination = AtlasPosition & { label: string };
type AtlasSelection = { label: string; position: AtlasPosition; markHere?: boolean; landmark?: WildsAtlasLandmark };

function PlaceEditor({ position, name, markHere, saved, onSave }: {
  position: WorldPoint;
  name: string;
  markHere?: boolean;
  saved?: SavedPlace | null;
  onSave: (place: SavedPlace, remove?: boolean) => void;
}) {
  return <details className="wilds-place-editor" open={markHere && !saved}>
    <summary>
      {saved?.home ? <House size={16}/> : <Bookmark size={16} fill={saved ? "currentColor" : "none"}/>}
      {saved ? saved.home ? "Home · Edit" : "Saved · Edit" : "Save for later"}
    </summary>
    <form key={(saved?.label ?? "") + (saved?.home ? "/home" : "")} onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const label = String(data.get("label") ?? "").trim() || name.slice(0,48);
      const editor = event.currentTarget.closest("details");
      if (editor) editor.open = false;
      onSave({position, label, ...(data.has("home") ? {home:true} : {})});
    }}>
      <input aria-label="Place name" name="label" type="text" placeholder={name} maxLength={48} defaultValue={saved?.label}/>
      <label><input name="home" type="checkbox" defaultChecked={saved?.home}/> My home</label>
      <button type="submit">Save</button>
      {saved && <button type="button" onClick={() => onSave(saved,true)}>Remove</button>}
    </form>
  </details>;
}

function AtlasProfile({ atlas, from, to }: { atlas: WildsExplorationAtlas; from: WorldPoint; to: AtlasPosition }) {
  const { x, z, origin } = from;
  const profile = useMemo(() => atlasElevationProfile(atlas, { x, z, origin }, to), [atlas, x, z, origin, to]);
  if (!profile) return null;
  if (!profile.runs.length) return <p>Explore this stretch to reveal its elevation.</p>;
  const { low, high, runs, complete } = profile;
  return <figure className="wilds-atlas-profile">
    <figcaption>Direct line <span>{complete ? "Elevation" : "Gaps unexplored"}</span></figcaption>
    <svg viewBox="0 0 280 64" preserveAspectRatio="none" role="img" aria-label={`Charted terrain from ${low.toFixed(1)} to ${high.toFixed(1)} meters`}>
      {runs.map(run => {
        const points = run.map(({ offset, elevation }) =>
          `${(offset * 280).toFixed(1)},${(32 - (elevation - (low + high) / 2) * 54 / Math.max(2, high - low)).toFixed(1)}`);
        return <g key={run[0]!.offset}>
          <polygon fill="#79e3b926" points={`${run[0]!.offset * 280},64 ${points.join(" ")} ${run[run.length - 1]!.offset * 280},64`} />
          <polyline fill="none" stroke="#93ecc8" strokeWidth="2" points={points.join(" ")} />
        </g>;
      })}
    </svg>
    <div><span>You</span><span>{low.toFixed(1)} – {high.toFixed(1)} m</span><span>Pin</span></div>
  </figure>;
}

function AtlasCoordinates({point}:{point:WorldPoint}) {
  const [copied,setCopied] = useState(false);
  useEffect(()=>{
    if (!copied) return;
    const timer = window.setTimeout(()=>setCopied(false),1400);
    return ()=>window.clearTimeout(timer);
  },[copied]);
  const text = `X ${worldCoordinate(point,"x")} · Z ${worldCoordinate(point,"z")}`;
  return <button type="button" className="wilds-atlas-copy" aria-label={copied ? "Coordinates copied" : "Copy exact coordinates. "+text}
    onClick={async event=>{
      const button = event.currentTarget;
      const exact = `X ${worldCoordinate(point,"x",true)} · Z ${worldCoordinate(point,"z",true)}`;
      try {
        await navigator.clipboard.writeText(exact);
        setCopied(true);
      } catch {
        const selection = window.getSelection();
        selection?.selectAllChildren(button);
      }
    }}>{copied ? "Coordinates copied" : "You · "+text}</button>;
}

function WildsWorldMapView({
  open,
  trackedDestination,
  onClearDestination,
  onTrackDestination,
  crewMapSource,
  atlasPresence,
  currentPosition,
  explorationAtlas: heldAtlas, currentCave, savedPlaces, onSavePlace,
  onImportMap,
  remotePlayers,
  missionProgress,
  worldMastery,
  discoveredLandmarkIds,
  qualityProfile,
  reducedMotion,
  livingWorld,
  pageVisible=true, sceneryClearance, kaiUPulse,
  ecologyKnowledge,
  bossKnowledge,
  trainers,
  civic,
  builder,
  creationPhysical,
  viewerOwnerId,
  onCivicCommand,
  onRefreshWorld,
  onClose,
  canSwim,
  teleportMode,
  teleportCompanion,
  onRift
}: {
  open: boolean;
  trackedDestination?: AtlasDestination | null;
  onClearDestination?: () => void;
  onTrackDestination: (destination: AtlasDestination) => void;
  crewMapSource?: WildsCrewMapSource;
  atlasPresence: WildsLiveAtlasPresence | null;
  currentPosition: WorldPoint;
  currentCave?:string|null;
  savedPlaces?: SavedPlaces;
  onSavePlace?: (place: SavedPlace, remove?: boolean) => void;
  explorationAtlas: WildsExplorationAtlas;
  onImportMap: (atlas: WildsExplorationAtlas) => void;
  remotePlayers: WildsPresence[];
  missionProgress: number;
  worldMastery: number;
  discoveredLandmarkIds: readonly WildsLandmarkId[];
  qualityProfile: WildsQualityProfile;
  reducedMotion: boolean;
  livingWorld?: WildsWorldProjection | null;
  pageVisible?: boolean;
  sceneryClearance?: readonly import("./wilds-build-scenery").WildsBuildSceneryFootprint[];
  kaiUPulse?: number;
  ecologyKnowledge?: Record<string, WildsEcologyKnowledge>;
  bossKnowledge?: Record<string, WildsBossKnowledge>;
  trainers: readonly WildsTrainerProjection[];
  civic: WildsCivicProjection;
  builder?: WildsAtlasBuilder;
  creationPhysical?: Pick<CreationPhysicalSnapshot, "instances" | "projections">;
  viewerOwnerId?: string;
  onCivicCommand?: (command: WildsCityCommand) => Promise<WildsWorldProjection>;
  onRefreshWorld?: () => void | Promise<unknown>;
  onClose: () => void;
  canSwim?:boolean;
  teleportMode?: boolean;
  teleportCompanion?: string;
  onRift: (destination: { x: number; z: number }) => void | Promise<void>;
}) {
  const { x: playerX, z: playerZ } = currentPosition;
  const locationName = useMemo(() => describeWildsPoint({ x: playerX, z: playerZ }), [playerX, playerZ]);
  const [chart,setChart]=useState<string|null|undefined>();
  const selectedCave=chart===undefined && !teleportMode ? currentCave : chart;
  const underground=!!(selectedCave && heldAtlas.caves?.[selectedCave]);
  const surfaceActive = open && pageVisible && !underground;
  const ownCrewMarkers = useWildsCrewMap(crewMapSource, surfaceActive);
  const remoteCrewMarkers = useMemo(() => projectWildsRemoteRoamingMarkers(remotePlayers, "self"), [remotePlayers]);
  const crewMarkers = [...ownCrewMarkers, ...remoteCrewMarkers];
  const [zoom, setZoom] = useState<WildsAtlasZoom>("world");
  const [mapFocus, setMapFocus] = useState<AtlasPosition | null>(null);
  const [detailCenter, setDetailCenter] = useState<AtlasPosition | null>(null);
  const [selection, setSelection] = useState<AtlasSelection | null>(null);
  const [directory, setDirectory] = useState<WildsAtlasDirectoryTab | null>(null);
  const [civicMode, setCivicMode] = useState<WildsAtlasCivicMode | null>(null);
  const [selectedCityId, setSelectedCityId] = useState<string>();
  const [foundingAnchor, setFoundingAnchor] = useState<WildsCityFoundingAnchor>();
  const [draftCells, setDraftCells] = useState<WildsCityCell[]>([]);
  const [layers, setLayers] = useState<"explore" | "territories">("explore");
  const [riftBusy, setRiftBusy] = useState(false);
  const [riftError, setRiftError] = useState("");
  const riftInFlight = useRef(false);
  const [northRequest, setNorthRequest] = useState(0);
  const [recenterRequest, setRecenterRequest] = useState(0);
  const [fitRequest, setFitRequest] = useState(0);
  // Readiness only changes the dialog marker. Rebuilding the entire map to
  // acknowledge its first draw costs another render before the first paint.
  const dialog = useRef<HTMLDivElement>(null);
  const atlasReady = useRef(false);
  const markReady = useCallback(() => {
    if (!dialog.current) return;
    atlasReady.current = true;
    dialog.current.classList.add("is-ready");
    dialog.current.removeAttribute("aria-busy");
  }, []);
  const preparing = !open && !atlasReady.current && pageVisible && !underground;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const northNeedle = useRef<HTMLSpanElement>(null);
  const scaleBar = useRef<HTMLSpanElement>(null);
  const updateInstruments = useCallback((north: number, scale: ReturnType<typeof atlasScaleBar>) => {
    const rotation = `rotate(${north.toFixed(3)}rad)`;
    if (northNeedle.current && northNeedle.current.style.transform !== rotation) northNeedle.current.style.transform = rotation;
    const bar = scaleBar.current;
    if (!bar || !scale) return;
    if (bar.textContent !== scale.label) bar.textContent = scale.label;
    const width = `${scale.pixels}px`;
    if (bar.style.getPropertyValue("--scale-width") !== width) bar.style.setProperty("--scale-width", width);
  }, []);
  const inspectorRef = useRef<HTMLElement>(null);
  const buildBoxOffset = useRef({ x: 0, y: 0 });
  const buildBoxDrag = useRef<{ pointer: number; x: number; y: number; minX: number; maxX: number; minY: number; maxY: number } | null>(null);
  const startBuildBoxDrag = (event: PointerEvent<HTMLElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    const panel = inspectorRef.current, stage = panel?.parentElement;
    if (!panel || !stage) return;
    const box = panel.getBoundingClientRect(), bounds = stage.getBoundingClientRect();
    const { x, y } = buildBoxOffset.current;
    buildBoxDrag.current = {
      pointer: event.pointerId, x: event.clientX - x, y: event.clientY - y,
      minX: x + bounds.left - box.left + 8, maxX: x + bounds.right - box.right - 8,
      minY: y + bounds.top - box.top + 8, maxY: y + bounds.bottom - box.bottom - 8
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveBuildBox = (event: PointerEvent<HTMLElement>) => {
    const drag = buildBoxDrag.current;
    if (!drag || drag.pointer !== event.pointerId || !inspectorRef.current) return;
    const x = Math.max(drag.minX, Math.min(drag.maxX, event.clientX - drag.x));
    const y = Math.max(drag.minY, Math.min(drag.maxY, event.clientY - drag.y));
    buildBoxOffset.current = { x, y };
    inspectorRef.current.style.translate = `${x}px ${y}px`;
  };
  const resetBuildBox = () => {
    buildBoxDrag.current = null;
    buildBoxOffset.current = { x: 0, y: 0 };
    inspectorRef.current?.style.removeProperty("translate");
  };
  useEffect(() => {
    window.addEventListener("resize", resetBuildBox);
    return () => window.removeEventListener("resize", resetBuildBox);
  }, []);

  const indexButton = useRef<HTMLButtonElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const refreshWorldRef = useRef(onRefreshWorld);
  refreshWorldRef.current = onRefreshWorld;
  const atlasOrigin = useRef((() => {
    const region = regionForPosition(currentPosition);
    return { x: region.x + 0.5, z: region.z + 0.5 };
  })());
  const explorationAtlas = useMemo(() => visibleAtlas(heldAtlas,currentPosition.origin),[heldAtlas,currentPosition.origin]);
  const customProjects = livingWorld?.constructionProjects;
  const customComponents = livingWorld?.constructionComponents;
  const customCreations = livingWorld?.creations;
  const customBuildings = useMemo(() => customProjects && customComponents ? projectWildsCustomBuildingMap({ constructionProjects: customProjects, constructionComponents: customComponents, creations: customCreations },currentPosition.origin) : [], [customProjects, customComponents, customCreations,currentPosition.origin]);
  // Only the region changes static terrain. Exact movement still updates presence and the player beacon.
  const region = regionForPosition(zoom === "world" ? currentPosition : detailCenter ?? currentPosition);
  const projectLayers = useMemo(() => prepareWildsAtlasTerrain({
    center: { x: region.x * WILDS_REGION_SIZE, z: region.z * WILDS_REGION_SIZE },
    atlasOrigin: atlasOrigin.current,
    zoom,
    missionProgress,
    worldMastery,
    explorationAtlas
  }), [region.x, region.z, zoom, missionProgress, worldMastery, explorationAtlas]);
  const staticProjection = useMemo(() => projectLayers({
    discoveredLandmarkIds,
    selfId: "self",
    viewerOwnerId,
    players: [],
    dynamicSites: Object.values(livingWorld?.sites ?? {}),
    ecologySites: Object.values(livingWorld?.ecologySites ?? {}),
    ecologyKnowledge,
    bosses: Object.values(livingWorld?.bosses ?? {}),
    bossKnowledge,
    trainers,
    customBuildings,
    constructionSites: Object.values(livingWorld?.constructionSites ?? {}),
    structures: Object.values(livingWorld?.structures ?? {})
  }), [customBuildings, bossKnowledge, projectLayers, discoveredLandmarkIds, ecologyKnowledge, livingWorld?.bosses, livingWorld?.constructionSites, livingWorld?.ecologySites, livingWorld?.sites, livingWorld?.structures, trainers, viewerOwnerId]);
  const cities = useMemo(() => Object.values(livingWorld?.cities ?? {})
    .filter(city => wildsExplorationContainsWorld(explorationAtlas, city.anchor.position) || (viewerOwnerId && (
      city.founderId === viewerOwnerId || sameWildzPlayerCoordinate(city.founderId, viewerOwnerId)
    )))
    .sort((left, right) => left.name.localeCompare(right.name)), [explorationAtlas, livingWorld?.cities, viewerOwnerId]);
  const selectedCity = cities.find(city => city.id === selectedCityId);
  const serverPresence = useMemo(() => atlasPresence
      ? filterWildsAtlasPresence({ exactPlayers: atlasPresence.players, playerClusters: atlasPresence.clusters }, staticProjection.territory ?? staticProjection.nodes)
      : null, [atlasPresence, staticProjection]);
  const projection = useMemo(() => {
    const presence = serverPresence ?? projectWildsAtlasPresence({
          center: currentPosition,
          players: remotePlayers,
          selfId: "self",
          explorationAtlas,
          visibleRegions: staticProjection.territory ? undefined : staticProjection.nodes
      });
    return {
      ...staticProjection,
      exactPlayers: presence.exactPlayers,
      playerClusters: presence.playerClusters
    };
  }, [serverPresence, currentPosition, explorationAtlas, remotePlayers, staticProjection]);

  const dismissInspector = () => {
    setSelection(null);
    setDirectory(null);
    setCivicMode(null);
    setRiftError("");
  };

  useEffect(() => {
    if (!open) {
      dismissInspector();
      setChart(undefined);
      return;
    }
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => headingRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !riftInFlight.current) closeRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      if (canRestoreFocus(previousFocus.current)) previousFocus.current.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const refresh = () => { void refreshWorldRef.current?.(); };
    refresh();
    const timer = window.setInterval(refresh, 20_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [open]);

  const inspectPoint = (label: string, {x, z}: AtlasPosition, markHere = false) => {
    if (riftInFlight.current || !wildsExplorationContainsWorld(explorationAtlas, {x, z})) return;
    setDirectory(null);
    setCivicMode(null);
    setSelection({ label, position: {x, z}, markHere });
    setRiftError("");
  };
  const canInspect = (position: AtlasPosition) => wildsExplorationContainsWorld(explorationAtlas, position);
  const togglePlot = (cell: WildsCityCell) => {
    const first = foundingAnchor && wildsCityCellAt(foundingAnchor.position);
    if (!first || !canInspect(wildsCityCellCenter(cell)) || Math.max(Math.abs(cell.x - first.x), Math.abs(cell.z - first.z)) > 1) return;
    setDraftCells(current => {
      const contains = current.some(item => item.x === cell.x && item.z === cell.z);
      if (contains) return cell.x === first.x && cell.z === first.z ? current : current.filter(item => item.x !== cell.x || item.z !== cell.z);
      return current.length < WILDS_CITY_MAX_CELLS ? [...current, cell] : current;
    });
  };
  const directTeleport = teleportMode && teleportCompanion && !builder?.active && !directory && !civicMode && layers==="explore";
  const inspectTerrain = (position: AtlasPosition) => {
    if (riftInFlight.current || !wildsExplorationContainsWorld(explorationAtlas, position)) return;
    if (builder?.active) {
      builder.onChooseSite(position);
      if (!builder.position) focusDistrict(position);
      return;
    }
    if (civicMode === "found" && foundingAnchor) {
      const cell = wildsCityCellAt(position);
      if (cell) togglePlot(cell);
      return;
    }
    inspectPoint(describeWildsPoint(position), position);
    if (directTeleport) void travel(position);
  };
  const inspectLandmark = (landmarkId: string) => {
    if (riftInFlight.current || builder?.active || civicMode === "found") return;
    const landmark = WILDS_FLAGSHIP_LANDMARKS.find(candidate => candidate.id === landmarkId);
    if (!landmark || !wildsExplorationContainsWorld(explorationAtlas, landmark.position)) return;
    setDirectory(null);
    setCivicMode(null);
    if (directTeleport) void travel(landmarkApproachPoint(landmark));
    setSelection({ label: landmark.name, position: landmark.position,
      landmark: { ...landmark, discovered: discoveredLandmarkIds.includes(landmark.id) } });
    setRiftError("");
  };
  const focusPosition = (position: AtlasPosition) => {
    setMapFocus(position);
    setRecenterRequest(value => value + 1);
  };
  const focusDistrict = (position: AtlasPosition) => {
    setDetailCenter(position);
    setZoom("landmark");
    focusPosition(position);
  };
  const chooseCivicMode = (mode: WildsAtlasCivicMode) => {
    setSelection(null);
    setDirectory(null);
    setCivicMode(mode);
    setLayers("territories");
  };
  const inspectCity = (cityId: string) => {
    if (builder?.active || riftInFlight.current) return;
    setSelectedCityId(cityId);
    chooseCivicMode("city");
    const city = cities.find(item => item.id === cityId);
    if (city && canInspect(city.anchor.position)) focusDistrict(city.anchor.position);
  };
  const openBuilder = builder && (() => {
    const position = selection?.position ?? (civicMode === "city" ? selectedCity?.anchor.position : undefined) ?? builder.position;
    dismissInspector();
    builder.onOpen();
    if (position && canInspect(position)) {
      builder.onChooseSite(position);
      focusDistrict(position);
    }
  });
  const destination = useMemo(() => selection && (selection.landmark ? landmarkApproachPoint(selection.landmark) : selection.position), [selection]);
  const ground = useMemo(() => destination && wildsExplorationContainsWorld(explorationAtlas, destination)
    ? sampleWildsTerrainForMap(destination.x, destination.z, currentPosition.origin) : null, [destination, explorationAtlas,currentPosition.origin]);
  const places = useMemo(() => surfaceActive ? localPlaces(savedPlaces,viewerOwnerId,currentPosition.origin)
    .filter(({position:{x,z}})=>wildsExplorationContainsWorld(explorationAtlas,{x,z})) : [],
    [savedPlaces,viewerOwnerId,currentPosition.origin,explorationAtlas,surfaceActive]);
  const bookmark = destination && places.find(row=>row.position.x===destination.x && row.position.z===destination.z);
  const isTracked = Boolean(destination && trackedDestination?.x === destination.x && trackedDestination.z === destination.z);
  const confirmRift = () => { if (destination) void travel(destination); };
  const travel = async (destination:AtlasPosition) => {
    if (!open || !teleportCompanion || !canInspect(destination) || riftInFlight.current) return;
    riftInFlight.current = true;
    setRiftBusy(true);
    setRiftError("");
    try {
      await onRift(destination);
    } catch (error) {
      setRiftError(error instanceof Error && !error.message.startsWith("wilds_") ? error.message : "The light faded. Try again.");
    } finally {
      riftInFlight.current = false;
      setRiftBusy(false);
    }
  };
  const panelOpen = Boolean(selection || directory || civicMode || builder?.active);
  const showingDirectory = directory !== null;

  useEffect(() => {
    if (open && panelOpen) inspectorRef.current?.querySelector("h3")?.focus({ preventScroll: true });
  }, [open, panelOpen, selection, showingDirectory, civicMode, builder?.active]);
  useEffect(() => { if (!open || !builder?.active) resetBuildBox(); }, [open, builder?.active]);

  if (typeof document === "undefined") return null;

  return createPortal((
    <div
      ref={dialog}
      aria-busy={surfaceActive && !atlasReady.current || undefined}
      aria-labelledby="wilds-world-map-title"
      aria-modal="true"
      aria-hidden={!open}
      className={`wilds-world-map${open ? " is-open" : " is-dormant"}${atlasReady.current ? " is-ready" : ""}`}
      inert={!open ? true : undefined}
      role="dialog"
    >
      <header className="wilds-world-map-header">
        <div>
          <span className="eyebrow">{directTeleport ? "Teleport with "+teleportCompanion : underground ? "Underground atlas" : "Living world atlas"}</span>
          <h2 id="wilds-world-map-title" ref={headingRef} tabIndex={-1}>{directTeleport ? "Tap a place to teleport" : underground && selectedCave ? caveName(selectedCave) : locationName}</h2>
        </div>
        {heldAtlas.caves && !builder?.active && !teleportMode && <button className="wilds-world-map-close" type="button" aria-label={underground?"Show surface":"Explore cave maps"} aria-pressed={underground} onClick={()=>setChart(underground?null:currentCave??Object.keys(heldAtlas.caves!)[0])}><Mountain size={19}/></button>}
        <span style={underground?{display:"none"}:undefined} ref={scaleBar} className="wilds-atlas-scale" title="Distance at map center" />
        <button aria-label="Close world map" className="wilds-world-map-close" disabled={riftBusy} onClick={onClose} type="button">
          <Icons.close aria-hidden="true" size={20} />
        </button>
      </header>

      {open && underground && selectedCave && <WildsCaveAtlas atlas={heldAtlas} selected={selectedCave} player={currentCave===selectedCave?currentPosition:undefined}
        select={setChart} burrows={livingWorld?.burrows} showSurface={door=>{
          setChart(null);
          const landing=door && projectWorldPoint(door,currentPosition.origin);
          if(landing && canInspect(landing)){
            focusDistrict(landing);
            inspectPoint(caveName(selectedCave),landing);
          }
        }} onImport={a=>{onImportMap(a);if(a.caves)setChart(Object.keys(a.caves)[0]);}}/>}
      {/* A cave chart needs no second WebGL context. Keep an already visited
          surface warm for the same bounded lifetime as the map. */}
      {(surfaceActive || preparing || atlasReady.current) && <div className="wilds-world-map-body" inert={underground || undefined} style={underground?{visibility:"hidden"}:undefined}>
        <div className="wilds-atlas-stage">
          {riftBusy && <div className="wilds-prism-focus" aria-hidden="true"/>}
          <WildsAtlasCanvas
            active={surfaceActive}
            preparing={preparing}
            discoveries={layers==="explore" && !builder?.active && !teleportMode ? heldAtlas : undefined}
            onOpenCave={setChart}
            savedPlaces={layers==="explore" && !builder?.active ? places : undefined}
            onPlace={({label,position:{x,z}})=>{inspectPoint(label,{x,z});if(directTeleport)void travel({x,z});}}
            sceneryClearance={sceneryClearance}
            harvestedSources={livingWorld?.harvestedSources}
            kaiUPulse={kaiUPulse}
            crewMarkers={crewMarkers}
            currentPosition={currentPosition}
            onSelectTerrain={inspectTerrain}
            onSelectLandmark={inspectLandmark}
            buildingPreview={builder?.active ? builder.preview : null}
            onDropBuild={builder?.active && builder.position ? builder.onDropSite : undefined}
            creationPhysical={creationPhysical}
            renderMapLayer={layers === "territories" ? rebased => <WildsAtlasTerritories
              projection={rebased} cities={cities} draft={civicMode === "found" ? draftCells : []}
              selectedId={civicMode === "city" ? selectedCityId : undefined} height={atlasTerrainHeight} onCity={inspectCity} /> : undefined}
            projection={projection}
            qualityProfile={qualityProfile}
            recenterPosition={mapFocus ?? currentPosition}
            detailRecenter={Boolean(builder?.active && builder.position) || civicMode === "found" || civicMode === "city"}
            recenterRequest={recenterRequest}
            northRequest={northRequest}
            onInstruments={updateInstruments}
            fitRequest={fitRequest}
            reducedMotion={reducedMotion}
            onReady={atlasReady.current ? undefined : markReady}
            selectedDrop={builder?.active ? builder.position : destination ?? trackedDestination ?? null}
            selectedId={selection?.landmark?.id ?? null}
          />
          <div className="wilds-atlas-controls">
          <div aria-label="Atlas zoom level" className="wilds-atlas-zoom" role="group">
            {zoomLevels.map((level) => (
              <button aria-pressed={zoom === level} key={level} onClick={() => {
                setZoom(level);
                const center = selection?.position ?? currentPosition;
                setDetailCenter(selection ? center : null);
                if (level !== "world") focusPosition(center);
              }} type="button">
                {level}
              </button>
            ))}
          </div>
          <div className="wilds-atlas-world-tools" role="group" aria-label="Living atlas tools">
            <button type="button" aria-pressed={layers === "explore" && !builder?.active && directory !== "activity"} disabled={riftBusy} onClick={() => {
              builder?.onClose();
              dismissInspector();
              setLayers("explore");
            }}>Explore</button>
            <button type="button" aria-pressed={layers === "territories" && !builder?.active} disabled={riftBusy} onClick={() => {
              builder?.onClose();
              chooseCivicMode("territories");
            }}>Territories</button>
            <button type="button" aria-pressed={directory === "activity"} disabled={riftBusy} onClick={() => {
              builder?.onClose();
              dismissInspector();
              setDirectory("activity");
            }}>Changes</button>
            {openBuilder ? <button type="button" aria-pressed={builder?.active} disabled={riftBusy} onClick={openBuilder}>Build mode</button> : null}
          </div>
          <div aria-label="Atlas navigation" className="wilds-atlas-navigation" role="group">
            <button aria-label="Orient map north up" title="North up" onClick={() => setNorthRequest(value => value + 1)} type="button"><span aria-hidden="true" className="wilds-atlas-needle" ref={northNeedle} />N</button>
            <button
              aria-label="Center map on your current location"
              onClick={() => { setDetailCenter(null); focusPosition(currentPosition); }}
              type="button"
            >
              <Icons.home aria-hidden="true" size={16} />
              You
            </button>
            <button
              aria-label="Fit all discovered territory"
              onClick={() => {
                setZoom("world");
                setFitRequest((value) => value + 1);
              }}
              type="button"
            >
              <Icons.map aria-hidden="true" size={16} />
              Fit
            </button>
            {!underground && <WildsMapSharing active={open} atlas={heldAtlas} onImport={atlas => {
              onImportMap(atlas);
              if(atlas.caves){setChart(Object.keys(atlas.caves)[0]);return;}
              setZoom("world");
              setFitRequest(value => value + 1);
            }} />}
          </div>
          </div>
          {trackedDestination ? <div className="wilds-atlas-destination"><Icons.map size={16} aria-hidden="true" /><button className="wilds-atlas-destination-focus" type="button" aria-label="Center map on tracked destination" onClick={() => { setDetailCenter(trackedDestination); focusPosition(trackedDestination); }}><strong>{trackedDestination.label}</strong><small>{wildsTrailDirection(currentPosition, trackedDestination)} · X {worldCoordinate({...trackedDestination,origin:currentPosition.origin},"x")} · Z {worldCoordinate({...trackedDestination,origin:currentPosition.origin},"z")}</small></button><button type="button" aria-label="Clear tracked destination" onClick={onClearDestination}><Icons.close size={16} /></button></div> : null}
          <div className="wilds-atlas-current" aria-label={`Current position X ${worldCoordinate(currentPosition,"x")}, Z ${worldCoordinate(currentPosition,"z")}`}>
            <Icons.home aria-hidden="true" size={15} />
            <AtlasCoordinates point={currentPosition} />
            <i aria-hidden="true" />
            <span>{projection.exactPlayers.length + projection.playerClusters.reduce((sum, cluster) => sum + cluster.count, 0)} live</span>
          </div>
          <details className="wilds-atlas-intelligence" aria-label="Live world">
            <summary>Live world · {crewMarkers.length} roaming</summary>
            <span>Creature expeditions · {crewMarkers.length}</span>
            {crewMarkers.length > 0 ? <ul aria-label="Roaming creatures" style={{ maxHeight: 150, overflowY: "auto", paddingLeft: 16, fontSize: 12 }}>
              {crewMarkers.map(marker => <li key={`${marker.ownerId ?? "self"}:${marker.assetId}`} style={{ color: marker.returning ? "#ffdc87" : marker.remote ? "#65e4ff" : "#d0bfff", marginBottom: 5 }}>
                <strong>{marker.name}</strong>{marker.ownerHandle ? ` · ${marker.ownerHandle}` : ""} · {marker.status}<br />
                X {worldCoordinate({...marker.position,origin:currentPosition.origin},"x")} · Z {worldCoordinate({...marker.position,origin:currentPosition.origin},"z")}
              </li>)}
            </ul> : null}
            <strong>{projection.worldAdditions.length} builds · {projection.dynamicSites.length} discoveries</strong>
            <p>Explore real paths. Discover living events. Let every choice become remembered experience.</p>
            <div className="wilds-atlas-mission-meter" role="progressbar" aria-label="Mission progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={missionProgress}>
              <i style={{ width: `${Math.max(0, Math.min(100, missionProgress))}%` }} />
            </div>
            <dl>
              <div><dt>Mission</dt><dd>{missionProgress}%</dd></div>
              <div><dt>Mastery</dt><dd>{worldMastery}%</dd></div>
              <div><dt>Known</dt><dd>{discoveredLandmarkIds.length}</dd></div>
            </dl>
          </details>
          <button type="button" className="wilds-atlas-index" ref={indexButton} aria-controls="wilds-atlas-inspector" aria-expanded={panelOpen} disabled={riftBusy} onClick={() => {
            if (panelOpen) { builder?.onClose(); dismissInspector(); }
            else setDirectory("places");
          }}><Icons.map aria-hidden="true" size={17} /> Explore atlas</button>
          <aside className={`wilds-atlas-inspector${builder?.active ? " is-atlas-build-box" : ""}`} id="wilds-atlas-inspector" ref={inspectorRef} aria-label={builder?.active ? "Build mode" : "Atlas details"} hidden={!panelOpen}>
            {panelOpen ? <>
              <div className="wilds-atlas-inspector-bar">
                {builder?.active ? <h3 tabIndex={-1} className="wilds-atlas-build-grip"
                  onPointerDown={startBuildBoxDrag} onPointerMove={moveBuildBox}
                  onLostPointerCapture={() => { buildBoxDrag.current = null; }}><GripHorizontal size={16} aria-hidden="true" /> Build mode</h3>
                  : <button type="button" onClick={() => { dismissInspector(); setDirectory("places"); }} disabled={riftBusy}>Atlas index</button>}
                <button type="button" aria-label="Close atlas details" disabled={riftBusy} onClick={() => { builder?.onClose(); dismissInspector(); indexButton.current?.focus(); }}><Icons.close aria-hidden="true" size={16} /></button>
              </div>
              {directory ? <WildsAtlasDirectory places={places}
                onMarkHere={onSavePlace && !currentCave ? ()=>inspectPoint(locationName,currentPosition,true) : undefined}
                tab={directory} onTabChange={setDirectory}
                landmarks={WILDS_FLAGSHIP_LANDMARKS.filter(landmark => wildsExplorationContainsWorld(explorationAtlas, landmark.position))}
                projection={projection} crewMarkers={crewMarkers.filter(marker => wildsExplorationContainsWorld(explorationAtlas, marker.position))}
                communities={livingWorld?.communities} cities={cities} onLandmark={inspectLandmark} onCity={inspectCity} canInspect={canInspect}
                onPoint={(label, {x,z}) => { inspectPoint(label, {x,z}); setDetailCenter({x,z}); focusPosition({x,z}); }} /> : null}
              {civicMode ? <WildsAtlasCivicPanel mode={civicMode} world={livingWorld} cities={cities} selectedCity={selectedCity}
                viewer={viewerOwnerId} anchor={foundingAnchor} draft={draftCells} onBuild={openBuilder} submit={onCivicCommand} canInspect={canInspect} onTogglePlot={togglePlot}
                buildings={selectedCity ? projection.worldAdditions.filter(build => {
                  const plot = wildsCityCellAt(build.position);
                  return selectedCity.cells.some(cell => cell.x === plot.x && cell.z === plot.z);
                }) : []} onFocusBuilding={focusDistrict} onTrackCity={city => onTrackDestination({ label: city.name, ...city.anchor.position })}
                presenceCount={selectedCity ? [currentPosition, ...projection.exactPlayers].filter(position => {
                  const cell = wildsCityCellAt(position);
                  return cell && selectedCity.cells.some(plot => plot.x === cell.x && plot.z === cell.z);
                }).length : 0}
                onMode={chooseCivicMode} onCity={inspectCity} onAnchor={anchor => {
                  setFoundingAnchor(anchor);
                  const first = wildsCityCellAt(anchor.position);
                  setDraftCells(first ? [first] : []);
                  focusDistrict(anchor.position);
                }} onClearDraft={() => {
                  const first = foundingAnchor && wildsCityCellAt(foundingAnchor.position);
                  setDraftCells(first ? [first] : []);
                }} /> : null}
              {selection && destination ? <>
                <div className="wilds-atlas-inspector-scroll" key={selection.landmark?.id ?? "point"}>
                  <p className="wilds-atlas-inspector-kicker">{selection.landmark?.kind === "settlement" ? "Settlement" : selection.landmark ? "Landmark" : "Charted location"}</p>
                  <h3 tabIndex={-1}>{bookmark?.label ?? selection.label}</h3>
                  {onSavePlace && ground && <PlaceEditor
                    key={placeKey({...destination, origin: currentPosition.origin})}
                    position={currentPosition.origin ? {...destination, origin: currentPosition.origin} : destination}
                    name={selection.label} markHere={selection.markHere} saved={bookmark} onSave={onSavePlace} />}
                  <p>{selection.landmark?.subtitle}</p>
                  <p className="wilds-atlas-inspector-coordinates">X {worldCoordinate({...selection.position,origin:currentPosition.origin},"x")} · Z {worldCoordinate({...selection.position,origin:currentPosition.origin},"z")} · {wildsTrailDirection(currentPosition, {...destination,origin:currentPosition.origin})}</p>
                  {ground ? <dl className="wilds-atlas-ground" aria-label="Destination terrain">
                    <div><dt>Surface</dt><dd>{ground.surface.replace("-", " ")}</dd></div>
                    <div><dt>Elevation</dt><dd>{ground.elevation.toFixed(1)} m</dd></div>
                    <div><dt>Incline</dt><dd>{Math.round(Math.atan(ground.slope) * 180 / Math.PI)}°</dd></div>
                  </dl> : null}
                  <AtlasProfile atlas={explorationAtlas} from={currentPosition} to={destination} />
                  {selection.landmark ? <p>{selection.landmark.discovered ? "Discovered" : "Charted · visit to discover"}{selection.landmark.cardRequired ? " · Companion card required to enter" : ""}</p> : null}
                  {selection.landmark?.access.requirements.length ? <div className="wilds-atlas-entry"><h4>Entrance requirements</h4><ul>{selection.landmark.access.requirements.map(rule => <li key={rule.kind}>{rule.label}</li>)}</ul></div> : null}
                  {selection.landmark?.kind === "settlement" ? <WildsAtlasSettlement civic={civic} onFocus={focusDistrict} /> : null}
                </div>
                <div className="wilds-atlas-inspector-actions">
                  {riftError ? <p className="wilds-atlas-rift-error" role="alert">{riftError}</p> : null}
                  <button type="button" className="wilds-atlas-walk" disabled={riftBusy} onClick={() => {
                    if (isTracked) return onClearDestination?.();
                    onTrackDestination({ ...destination, label: bookmark?.label ?? selection.label });
                    onClose();
                  }}>{isTracked ? "Clear tracking" : "Place pin"}</button>
                  {teleportCompanion && ground && (!canSwim && ground.surface==="deep-water"
                    ? !riftError && <small>Deep water requires a swimmer who can teleport.</small>
                    : <button type="button" className="wilds-atlas-teleport"
                    disabled={riftBusy} onClick={confirmRift} aria-label={"Teleport with "+teleportCompanion}>
                    {riftBusy ? "Folding light…" : "Teleport"}
                  </button>)}
                </div>
              </> : null}
            </> : null}
            {builder ? <div className="wilds-atlas-inspector-scroll wilds-atlas-build-body" hidden={!builder.active}>{builder.panel}</div> : null}
          </aside>
        </div>

      </div>}
    </div>
  ), document.body);
}

// Keep the prepared atlas for quick reopening, but do no projection/scene work
// for gameplay snapshots while hidden. Opening always receives the latest props.
export const WildsWorldMap = memo(WildsWorldMapView, (previous, next) => !previous.open && !next.open);

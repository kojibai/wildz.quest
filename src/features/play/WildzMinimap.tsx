"use client";
import {drawCaveChart} from "./wilds-cave-chart";
import {projectWorldPoint,worldCoordinate,type WorldPoint} from "./wilds-world-frame";

import { useEffect, useMemo, useRef } from "react";
import { WILDS_MAJOR_ROUTES } from "./wilds-world-geography";
import { createMapGround } from "./wilds-map-ground";
import { WILDS_FLAGSHIP_LANDMARKS } from "./wilds-landmarks";

import { projectWildsCrewMinimapPoint, type WildsCrewMapMarker, type WildsCrewMapSource } from "./wilds-crew-map";
import { useWildsCrewMap } from "./use-wilds-crew-map";

function compactAxis(value:string) {
  return value.length <= 8 ? value : value.slice(0,3)+"…"+value.slice(-4);
}

const VIEW_RADIUS = 22;
const MAP_SIZE = 180;
const EMPTY_CREW_MARKERS: readonly WildsCrewMapMarker[] = [];

function drawCoordinates(context: CanvasRenderingContext2D, east: string, south: string) {
  const rowX = `X ${compactAxis(east)}`, rowZ = `Z ${compactAxis(south)}`;
  const split = rowX.length + rowZ.length > 9;
  context.save();
  context.fillStyle = "rgba(18,31,27,.72)";
  context.beginPath();
  context.roundRect(28, split ? 117 : 133, 124, split ? 40 : 24, 12);
  context.fill();
  context.fillStyle = "#fff";
  context.font = "800 16px system-ui,sans-serif";
  context.textAlign = "center";
  if (split) context.fillText(rowX, 90, 135, 114);
  context.fillText(split ? rowZ : `${rowX} · ${rowZ}`, 90, 151, 106);
  context.restore();
}

function mapPoint(worldX: number, worldZ: number, playerX: number, playerZ: number, size: number) {
  return {
    x: size / 2 + (worldX - playerX) / VIEW_RADIUS * size / 2,
    y: size / 2 + (worldZ - playerZ) / VIEW_RADIUS * size / 2
  };
}

export type InteriorMap = {
  chart?: readonly import("./wilds-exploration-atlas").WildsExplorationRow[];
  physical: import("./wilds-discovery-sites").WildsDiscoveryPhysicalNeighborhood;
  spaceId: string;
  lit: boolean;
};

export function WildzMinimap({ interior, destination, disabled = false, x, z, origin, heading = 0, onOpen, crewMapSource, remoteCrewMarkers = EMPTY_CREW_MARKERS }: WorldPoint & { interior?: InteriorMap; destination?:WorldPoint|null; remoteCrewMarkers?: readonly WildsCrewMapMarker[]; crewMapSource?: WildsCrewMapSource; disabled?: boolean; x: number; z: number; heading?: number; onOpen: () => void }) {
  const ownCrewMarkers = useWildsCrewMap(crewMapSource, !disabled && !interior);
  const chart = interior?.chart, physical = interior?.physical, spaceId = interior?.spaceId, lit = interior?.lit;
  const plan = useMemo(() => physical && spaceId ? {
    floors:physical.surfaces.filter(s=>s.spaceId===spaceId && s.kind==="interior-floor"),
    exit: physical.portals.find(p => p.toSpaceId === spaceId)
  } : null,[physical,spaceId]);
  const crewMarkers = useMemo(() => [...ownCrewMarkers, ...remoteCrewMarkers], [ownCrewMarkers, remoteCrewMarkers]);
  // Only an origin rebase changes a landmark's local coordinates. Keep
  // projecting the current player, crew and destination at every step.
  const landmarks = useMemo(() => WILDS_FLAGSHIP_LANDMARKS.flatMap(landmark => {
    const local = projectWorldPoint(landmark.position, origin);
    return local ? [{x:local.x, z:local.z, accent:landmark.accent}] : [];
  }), [origin]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const label = useRef<{paint: CanvasRenderingContext2D; east: string; south: string} | null | undefined>(undefined);
  const terrain = useRef<{canvas:HTMLCanvasElement; context:CanvasRenderingContext2D | null; image:ImageData; grid:ReturnType<typeof createMapGround>} | null>(null);
  const roundedX = Math.round(x), roundedZ = Math.round(z);
  const [east,south] = useMemo(() => {
    const point = {x:roundedX,z:roundedZ,origin};
    return [worldCoordinate(point,"x"),worldCoordinate(point,"z")];
  },[roundedX,roundedZ,origin]);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const size = MAP_SIZE;
    context.clearRect(0, 0, size, size);
    if (plan) {
      context.fillStyle = "#0c191b";
      context.fillRect(0,0,size,size);
      const scale = size / (2 * VIEW_RADIUS);
      if (chart?.length) drawCaveChart(context,chart,size,{x,z},VIEW_RADIUS*2,plan.floors);
      const shade = context.createRadialGradient(90,90,lit ? 55 : 10,90,90,lit ? 99 : 37);
      shade.addColorStop(0,"#07141400");
      shade.addColorStop(1,"#071414");
      context.fillStyle = shade;
      context.fillRect(0,0,size,size);
      for (const door of [plan.exit?.position,plan.exit?.returnPassage?.position]) {
        if (!door || door!==plan.exit?.position && !chart?.some(r=>Math.abs(r.z-door.z)<2 && r.ranges.some(v=>v.minX<=door.x+2 && v.maxX>=door.x-2))) continue;
        const dx=door.x-x, dz=door.z-z;
        const s=Math.min(scale,76/Math.max(.01,Math.hypot(dx,dz)));
        context.beginPath();
        context.arc(90+dx*s,90+dz*s,8,0,Math.PI*2);
        context.fillStyle="#122221";
        context.fill();
        context.lineWidth=4;
        context.strokeStyle="#ffdc83";
        context.stroke();
      }
      return;
    }
    if (!terrain.current) {
      const grid=createMapGround(VIEW_RADIUS);
      const layer=document.createElement("canvas");
      layer.width=layer.height=grid.side;
      // ImageData shares the grid buffer. The next strip update is already
      // reflected in the same object when we cross a metre boundary.
      terrain.current={grid,canvas:layer,context:layer.getContext("2d"),image:new ImageData(grid.pixels,grid.side)};
    }
    const {grid,canvas:layer}=terrain.current;
    if(grid.update(x,z,origin)) {
      terrain.current.context?.putImageData(terrain.current.image,0,0);
    }
    context.drawImage(layer,2.5+x-Math.floor(x),2.5+z-Math.floor(z),2*VIEW_RADIUS,2*VIEW_RADIUS,0,0,size,size);
    context.save();
    if(!origin && Math.abs(x)<210 && Math.abs(z)<200){
      context.strokeStyle="#ead498b0";
      context.lineWidth=2.4;
      for(const route of WILDS_MAJOR_ROUTES){
        context.beginPath();
        route.points.forEach((point,i)=>{
          const here=mapPoint(point.x, point.z, x, z, size);
          if(i===0)context.moveTo(here.x,here.y);else context.lineTo(here.x,here.y);
        });
        context.stroke();
      }
    }
    for (const landmark of landmarks) {
      const projected = mapPoint(landmark.x, landmark.z, x, z, size);
      if (projected.x < -8 || projected.x > size + 8 || projected.y < -8 || projected.y > size + 8) continue;
      context.fillStyle = landmark.accent;
      context.beginPath(); context.arc(projected.x, projected.y, 4, 0, Math.PI * 2); context.fill();
      context.strokeStyle = "rgba(255,255,255,.84)"; context.lineWidth = 1.5; context.stroke();
    }
    for (const marker of crewMarkers) {
      const point = projectWildsCrewMinimapPoint(marker.position, { x, z }, size, VIEW_RADIUS);
      context.fillStyle = marker.returning ? "#ffdc87" : marker.remote ? "#65e4ff" : "#ad8bff";
      context.strokeStyle = "#251c39";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(point.x, point.y - 5);
      context.lineTo(point.x + 5, point.y);
      context.lineTo(point.x, point.y + 5);
      context.lineTo(point.x - 5, point.y);
      context.closePath();
      context.fill(); context.stroke();
      if (point.distant) { context.fillStyle = "#251c39"; context.fillRect(point.x - 1, point.y - 1, 2, 2); }
    }
    if (destination) {
      const dx=destination.x-x,dz=destination.z-z;
      const scale=(size/2)/Math.max(VIEW_RADIUS,Math.hypot(dx,dz)*1.23);
      context.translate(size/2,size/2);
      context.strokeStyle="#e7fff6";context.lineWidth=3;
      context.setLineDash([4,6]);
      context.beginPath(); context.moveTo(0,0); context.lineTo(dx*scale,dz*scale); context.stroke();
      context.setLineDash([]);
      context.translate(dx*scale,dz*scale);
      context.rotate(Math.PI/4);
      context.fillStyle="#193e39";context.strokeStyle="#ffdc74";context.lineWidth=5;
      context.fillRect(-8,-8,16,16);context.strokeRect(-8,-8,16,16);
    }
    context.restore();
    // Text on the attached canvas can synchronously restyle the entire HUD.
    // Keep one detached label at native resolution. Only the readout rounds
    // to metres. Terrain, routes and markers still move on every update.
    if (!destination) {
      if (label.current === undefined) {
        const layer = document.createElement("canvas");
        layer.width = layer.height = MAP_SIZE;
        const paint = layer.getContext("2d");
        const cached = paint ? { paint, east: "", south: "" } : null;
        label.current = cached;
        if (cached) layer.addEventListener("contextrestored", () => { cached.east = ""; });
      }
      const readout = label.current;
      if (!readout) drawCoordinates(context, east, south);
      else {
        if (readout.east !== east || readout.south !== south) {
          readout.paint.clearRect(0, 0, size, size);
          drawCoordinates(readout.paint, east, south);
          readout.east = east;
          readout.south = south;
        }
        context.drawImage(readout.paint.canvas, 0, 0);
      }
    }
  }, [x, z, origin, crewMarkers, destination, plan, lit, chart, east, south, landmarks]);
  return <button className="wildz-minimap" aria-label={`Open world map. Current position X ${east}, Z ${south}. ${crewMarkers.length} roaming creatures${crewMarkers.length ? ": " + crewMarkers.map(marker => `${marker.name}${marker.ownerHandle ? ` from ${marker.ownerHandle}` : ""}, ${marker.status}`).join("; ") : ""}` } disabled={disabled} onClick={onOpen} type="button">
    <canvas ref={canvasRef} width={MAP_SIZE} height={MAP_SIZE} />
    <span aria-hidden="true" className="wildz-minimap-heading" style={{ transform: `translate(-50%, -50%) rotate(${heading}rad)` }}>▲</span>
  </button>;
}

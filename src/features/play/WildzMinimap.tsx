"use client";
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

function mapPoint(worldX: number, worldZ: number, playerX: number, playerZ: number, size: number) {
  return {
    x: size / 2 + (worldX - playerX) / VIEW_RADIUS * size / 2,
    y: size / 2 + (worldZ - playerZ) / VIEW_RADIUS * size / 2
  };
}

export function WildzMinimap({ destination, disabled = false, x, z, origin, heading = 0, onOpen, crewMapSource, remoteCrewMarkers = EMPTY_CREW_MARKERS }: WorldPoint & { destination?:WorldPoint|null; remoteCrewMarkers?: readonly WildsCrewMapMarker[]; crewMapSource?: WildsCrewMapSource; disabled?: boolean; x: number; z: number; heading?: number; onOpen: () => void }) {
  const ownCrewMarkers = useWildsCrewMap(crewMapSource, !disabled);
  const crewMarkers = useMemo(() => [...ownCrewMarkers, ...remoteCrewMarkers], [ownCrewMarkers, remoteCrewMarkers]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrain = useRef<{canvas:HTMLCanvasElement; grid:ReturnType<typeof createMapGround>} | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const size = MAP_SIZE;
    context.clearRect(0, 0, size, size);
    if (!terrain.current) {
      const grid=createMapGround(VIEW_RADIUS);
      const layer=document.createElement("canvas");
      layer.width=layer.height=grid.side;
      terrain.current={grid,canvas:layer};
    }
    const {grid,canvas:layer}=terrain.current;
    if(grid.update(x,z,origin)) {
      layer.getContext("2d")?.putImageData(new ImageData(grid.pixels,grid.side),0,0);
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
    for (const landmark of WILDS_FLAGSHIP_LANDMARKS) {
      const local = projectWorldPoint(landmark.position,origin);
      if(!local)continue;
      const projected = mapPoint(local.x, local.z, x, z, size);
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
  }, [x, z, origin, crewMarkers, destination]);
  const roundedX = Math.round(x), roundedZ = Math.round(z);
  const [east,south] = useMemo(() => {
    const point = {x:roundedX,z:roundedZ,origin};
    return [worldCoordinate(point,"x"),worldCoordinate(point,"z")];
  },[roundedX,roundedZ,origin]);
  return <button className="wildz-minimap" aria-label={`Open world map. Current position X ${east}, Z ${south}. ${crewMarkers.length} roaming creatures${crewMarkers.length ? ": " + crewMarkers.map(marker => `${marker.name}${marker.ownerHandle ? ` from ${marker.ownerHandle}` : ""}, ${marker.status}`).join("; ") : ""}` } disabled={disabled} onClick={onOpen} type="button">
    <canvas ref={canvasRef} width={MAP_SIZE} height={MAP_SIZE} />
    <span aria-hidden="true" className="wildz-minimap-heading" style={{ transform: `translate(-50%, -50%) rotate(${heading}rad)` }}>▲</span>
    {!destination && <b>X {compactAxis(east)} · Z {compactAxis(south)}</b>}
  </button>;
}

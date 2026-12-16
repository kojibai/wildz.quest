"use client";
import {worldCoordinate,type WorldPoint} from "./wilds-world-frame";

import { useEffect, useMemo, useRef } from "react";
import { WILDS_MAJOR_ROUTES } from "./wilds-world-geography";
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

export function WildzMinimap({ disabled = false, x, z, origin, heading = 0, onOpen, crewMapSource, remoteCrewMarkers = EMPTY_CREW_MARKERS }: WorldPoint & { remoteCrewMarkers?: readonly WildsCrewMapMarker[]; crewMapSource?: WildsCrewMapSource; disabled?: boolean; x: number; z: number; heading?: number; onOpen: () => void }) {
  const ownCrewMarkers = useWildsCrewMap(crewMapSource, !disabled);
  const crewMarkers = useMemo(() => [...ownCrewMarkers, ...remoteCrewMarkers], [ownCrewMarkers, remoteCrewMarkers]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const size = MAP_SIZE;
    context.clearRect(0, 0, size, size);
    const ground = context.createRadialGradient(size * .48, size * .42, 8, size / 2, size / 2, size * .7);
    ground.addColorStop(0, "#8bb66b");
    ground.addColorStop(1, "#557d48");
    context.fillStyle = ground;
    context.fillRect(0, 0, size, size);
    context.save();
    context.beginPath();
    context.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    context.clip();
    context.lineCap = "round";
    for (const route of WILDS_MAJOR_ROUTES) {
      context.strokeStyle = "#9c8656";
      context.lineWidth = route.id === "golden-spine" ? 11 : 8;
      context.beginPath();
      route.points.forEach((point, index) => {
        const projected = mapPoint(point.x, point.z, x, z, size);
        if (index === 0) context.moveTo(projected.x, projected.y);
        else context.lineTo(projected.x, projected.y);
      });
      context.stroke();
      context.strokeStyle = "#dbc58d";
      context.lineWidth -= 4;
      context.stroke();
    }
    for (let tileZ = Math.floor((z - VIEW_RADIUS) / 12); tileZ <= Math.ceil((z + VIEW_RADIUS) / 12); tileZ += 1) {
      for (let tileX = Math.floor((x - VIEW_RADIUS) / 12); tileX <= Math.ceil((x + VIEW_RADIUS) / 12); tileX += 1) {
        const seed = Math.sin((tileX * 73856093 ^ tileZ * 19349663) * .00001) * 43758.5453;
        const unit = seed - Math.floor(seed);
        const projected = mapPoint(tileX * 12 + 2 + unit * 8, tileZ * 12 + 2 + ((unit * 7) % 1) * 8, x, z, size);
        context.fillStyle = unit > .7 ? "#2f6540" : "#437b49";
        context.beginPath();
        context.arc(projected.x, projected.y, 4 + unit * 5, 0, Math.PI * 2);
        context.fill();
      }
    }
    for (const landmark of WILDS_FLAGSHIP_LANDMARKS) {
      const projected = mapPoint(landmark.position.x, landmark.position.z, x, z, size);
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
    context.restore();
  }, [x, z, crewMarkers]);
  const roundedX = Math.round(x), roundedZ = Math.round(z);
  const [east,south] = useMemo(() => {
    const point = {x:roundedX,z:roundedZ,origin};
    return [worldCoordinate(point,"x"),worldCoordinate(point,"z")];
  },[roundedX,roundedZ,origin]);
  return <button className="wildz-minimap" aria-label={`Open world map. Current position X ${east}, Z ${south}. ${crewMarkers.length} roaming creatures${crewMarkers.length ? ": " + crewMarkers.map(marker => `${marker.name}${marker.ownerHandle ? ` from ${marker.ownerHandle}` : ""}, ${marker.status}`).join("; ") : ""}` } disabled={disabled} onClick={onOpen} type="button">
    <canvas ref={canvasRef} width={MAP_SIZE} height={MAP_SIZE} />
    <span aria-hidden="true" className="wildz-minimap-heading" style={{ transform: `translate(-50%, -50%) rotate(${heading}rad)` }}>▲</span>
    <b>X {compactAxis(east)} · Z {compactAxis(south)}</b>
  </button>;
}

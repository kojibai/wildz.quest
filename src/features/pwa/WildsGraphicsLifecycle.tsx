"use client";
import {useLayoutEffect} from "react";
import {useThree} from "@react-three/fiber";
import {recordWildzBrowserLifecycle} from "./pwa-lifecycle";

/** Graphics failures are recorded at the event, never sampled in the game loop. */
export function WildsGraphicsLifecycle({surface, onLossChange}: {
 surface: "world" | "atlas";
 onLossChange: (lost: boolean) => void;
}) {
 const gl=useThree(state=>state.gl);
 useLayoutEffect(()=>{
  const canvas=gl.domElement;
  // Three rebuilds its renderer on this same canvas. Stop frame work while
  // the driver is unavailable and let the owner decide when to resume.
  const lost=(event: Event)=>{
   event.preventDefault();
   onLossChange(true);
   recordWildzBrowserLifecycle({event:"graphics-context-lost",surface,geometries:gl.info.memory.geometries,textures:gl.info.memory.textures});
  };
  const restored=()=>{
   onLossChange(false);
   recordWildzBrowserLifecycle({event:"graphics-context-restored",surface});
  };
  canvas.addEventListener("webglcontextlost",lost);
  canvas.addEventListener("webglcontextrestored",restored);
  return()=>{canvas.removeEventListener("webglcontextlost",lost);canvas.removeEventListener("webglcontextrestored",restored);};
 },[gl,surface,onLossChange]);
 return null;
}

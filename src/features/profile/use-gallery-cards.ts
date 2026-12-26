import {useEffect,useMemo,useState} from "react";
import type {PublicWildzProfile} from "./public-profile";

// Presentation only. Keep the full signed gallery for publication, battle
// history, offline recovery and the exact card reader.
export function useGalleryCards(profile: PublicWildzProfile, active: boolean) {
  const {username,vault} = profile;
  const [view,setView] = useState<{owner:string;placed:Map<string,string>}>();
  useEffect(()=>{
    if (!active || !vault.length) return;
    const controller = new AbortController();
    let pending = false;
    const read = async () => {
      if (pending || document.visibilityState === "hidden" || navigator.onLine === false) return;
      pending = true;
      try {
        const response = await fetch("/api/wilds/market/collection?gallery="+encodeURIComponent(username),
          {signal:controller.signal,cache:"no-store",credentials:"omit"});
        if (!response.ok) return;
        const result = await response.json();
        if (controller.signal.aborted || result?.owner !== username || !Array.isArray(result.placed)) return;
        const placed = new Map<string,string>(result.placed);
        setView(previous=>previous?.owner === username && previous.placed.size === placed.size &&
          [...placed].every(([id,digest])=>previous.placed.get(id) === digest) ? previous :
          placed.size ? {owner:username,placed} : undefined);
      } catch { /* A missed update leaves the previous verified display intact. */ }
      finally { pending = false; }
    };
    void read();
    window.addEventListener("online",read);
    window.addEventListener("focus",read);
    document.addEventListener("visibilitychange",read);
    return ()=>{
      controller.abort();
      window.removeEventListener("online",read);
      window.removeEventListener("focus",read);
      document.removeEventListener("visibilitychange",read);
    };
  },[active,username,vault]);
  return useMemo(()=>active && view?.owner === username
    ? vault.filter(card=>view.placed.get(card.id)!==card.proofDigest) : vault,[active,username,vault,view]);
}
